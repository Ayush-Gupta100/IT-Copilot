"""Knowledge layer: ingestion (PDF/DOCX/TXT/MD) -> LlamaIndex chunking ->
vector index (Chroma local disk by default, or pgvector in Postgres when
VECTOR_STORE=postgres) + BM25 -> RRF fusion -> permission filter -> citations.

Security invariant: the caller (Flask backend) supplies the trusted
`authorized_document_scopes`; chunks outside them never enter results/context.
"""
import hashlib
import io
import json
import logging
import os
import re
import threading
import uuid

from rank_bm25 import BM25Okapi

from app.config import Settings
from app.embeddings import get_embedding

try:
    from langsmith import traceable
except Exception:

    def traceable(_fn=None, *dargs, **dkwargs):
        if _fn is not None and callable(_fn):
            return _fn

        def decorator(fn):
            return fn

        return decorator


logger = logging.getLogger(__name__)
_WS = re.compile(r"\s+")
_TOKEN = re.compile(r"[a-z0-9]+")


def _scalar(value) -> str:
    if isinstance(value, (list, tuple)):
        return ",".join(str(v) for v in value)
    return str(value)


def _extract(filename: str, data: bytes) -> list[tuple[str, dict]]:
    """Return [(text, extra_metadata)] per page/section."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        from pypdf import PdfReader

        pages = []
        for i, page in enumerate(PdfReader(io.BytesIO(data)).pages, start=1):
            pages.append((page.extract_text() or "", {"page_number": i}))
        return pages
    if lower.endswith(".docx"):
        import docx

        doc = docx.Document(io.BytesIO(data))
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        for table in doc.tables:
            for row in table.rows:
                text += "\n" + " | ".join(c.text for c in row.cells)
        return [(text, {})]
    if lower.endswith((".txt", ".md", "")):
        return [(data.decode("utf-8", errors="replace"), {})]
    raise ValueError(f"Unsupported file type: {filename}")


class KnowledgeBase:
    _PG_TABLE = "it_copilot_chunks"

    def __init__(self, settings: Settings):
        self.settings = settings
        self.lock = threading.Lock()
        self.embed_model = get_embedding(settings)
        # Opt-in Postgres/pgvector storage; default (unset) keeps Chroma.
        self._pg_dsn = (settings.vector_dsn or settings.checkpoint_dsn
                        if settings.vector_store.lower() == "postgres" else "")
        self._pg_ready = False
        self._chroma = None
        self._collection = None
        self._store = None
        self._index = None
        if not self._pg_dsn:
            import chromadb
            from llama_index.core import StorageContext, VectorStoreIndex
            from llama_index.vector_stores.chroma import ChromaVectorStore

            os.makedirs(settings.chroma_dir, exist_ok=True)
            self._chroma = chromadb.PersistentClient(path=settings.chroma_dir)
            self._collection = self._chroma.get_or_create_collection(
                "itcopilot_docs", metadata={"hnsw:space": "cosine"})
            self._store = ChromaVectorStore(chroma_collection=self._collection)
            ctx = StorageContext.from_defaults(vector_store=self._store)
            self._index = VectorStoreIndex.from_vector_store(self._store, storage_context=ctx,
                                                             embed_model=self.embed_model)
        self._status_path = os.path.join(os.path.dirname(settings.chroma_dir.rstrip("/")) or ".", "status.json")
        self._status: dict = {}
        if os.path.exists(self._status_path):
            try:
                self._status = json.load(open(self._status_path, encoding="utf-8"))
            except Exception:
                self._status = {}
        self._bm25_chunks: list[dict] = []
        self._bm25 = None
        self._reload_bm25()

    # -- persistence helpers -------------------------------------------------
    def _save_status(self):
        try:
            with open(self._status_path, "w", encoding="utf-8") as fh:
                json.dump(self._status, fh)
        except OSError:
            logger.warning("could not persist ingestion status")

    # -- Postgres/pgvector storage (only when VECTOR_STORE=postgres) ----------
    def _pg_connect(self):
        import psycopg  # already a prod dependency (LangGraph checkpointer)

        return psycopg.connect(self._pg_dsn)

    def _pg_ensure_table(self):
        if self._pg_ready:
            return
        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                try:
                    cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
                except Exception:
                    logger.warning("pgvector CREATE EXTENSION failed (continuing; may pre-exist)")
                cur.execute(f"""CREATE TABLE IF NOT EXISTS {self._PG_TABLE} (
                    chunk_id TEXT PRIMARY KEY,
                    document_id TEXT NOT NULL,
                    content TEXT NOT NULL,
                    metadata JSONB NOT NULL DEFAULT '{{}}'::jsonb,
                    embedding vector NOT NULL)""")
            conn.commit()
        self._pg_ready = True

    def _pg_embed(self, texts: list[str]) -> list[list[float]]:
        try:
            return self.embed_model.get_text_embedding_batch(texts)
        except Exception:
            return [self.embed_model.get_text_embedding(t) for t in texts]

    def _pg_insert_nodes(self, nodes):
        self._pg_ensure_table()
        vectors = self._pg_embed([n.get_content() for n in nodes])
        rows = [(n.node_id, str(n.metadata.get("document_id", "")), n.get_content(),
                 json.dumps(n.metadata), json.dumps(v)) for n, v in zip(nodes, vectors)]
        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    f"INSERT INTO {self._PG_TABLE} (chunk_id, document_id, content, metadata, embedding) "
                    "VALUES (%s, %s, %s, %s::jsonb, %s::vector) "
                    "ON CONFLICT (chunk_id) DO UPDATE SET document_id=EXCLUDED.document_id, "
                    "content=EXCLUDED.content, metadata=EXCLUDED.metadata, embedding=EXCLUDED.embedding",
                    rows)
            conn.commit()

    def _pg_fetch_chunks(self) -> list[dict]:
        self._pg_ensure_table()
        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                cur.execute(f"SELECT chunk_id, content, metadata FROM {self._PG_TABLE}")
                rows = cur.fetchall()
        return [{"id": cid, "text": text or "", "metadata": meta or {}} for cid, text, meta in rows]

    def _pg_delete(self, document_id: str):
        self._pg_ensure_table()
        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                cur.execute(f"DELETE FROM {self._PG_TABLE} WHERE document_id = %s", (document_id,))
            conn.commit()

    def _pg_vector_query(self, query: str, top_k: int) -> list[tuple]:
        self._pg_ensure_table()
        vec = json.dumps(self._pg_embed([query])[0])
        with self._pg_connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"SELECT chunk_id, content, metadata, 1 - (embedding <=> %s::vector) AS score "
                    f"FROM {self._PG_TABLE} ORDER BY embedding <=> %s::vector LIMIT %s",
                    (vec, vec, top_k))
                rows = cur.fetchall()
        return [(cid, text, meta or {}, float(score or 0.0)) for cid, text, meta, score in rows]

    def _reload_bm25(self):
        if self._pg_dsn:
            try:
                self._bm25_chunks = self._pg_fetch_chunks()
            except Exception:
                logger.exception("postgres chunk load failed; BM25 empty")
                self._bm25_chunks = []
            corpus = [_TOKEN.findall(c["text"].lower()) for c in self._bm25_chunks]
            self._bm25 = BM25Okapi(corpus) if corpus and any(corpus) else None
            return
        got = self._collection.get(include=["documents", "metadatas"]) if self._collection.count() else \
            {"documents": [], "metadatas": [], "ids": []}

        def clean_meta(meta: dict) -> dict:
            # LlamaIndex/Chroma overwrites recognised keys (document_id/doc_id)
            # in flat metadata; the node's own metadata survives in _node_content.
            raw = (meta or {}).get("_node_content")
            if raw:
                try:
                    inner = json.loads(raw).get("metadata") or {}
                    if inner.get("document_id"):
                        return {**meta, **inner}
                except Exception:
                    pass
            return meta or {}

        self._bm25_chunks = [
            {"id": cid, "text": text or "", "metadata": clean_meta(meta)}
            for cid, text, meta in zip(got["ids"], got["documents"], got["metadatas"])]
        corpus = [_TOKEN.findall(c["text"].lower()) for c in self._bm25_chunks]
        self._bm25 = BM25Okapi(corpus) if corpus and any(corpus) else None

    def all_document_ids(self) -> list[str]:
        return sorted({c["metadata"].get("document_id") for c in self._bm25_chunks if c["metadata"].get("document_id")})

    def document_ids_in_scope(self, scopes: list[str]) -> list[str]:
        allowed = set(scopes or [])
        return [d for d in self.all_document_ids() if d in allowed]

    # -- ingestion ------------------------------------------------------------
    def ingest(self, document_id: str | None, filename: str, data: bytes, metadata: dict | None = None) -> dict:
        from llama_index.core import Document
        from llama_index.core.node_parser import SentenceSplitter
        from llama_index.core.schema import TextNode

        metadata = metadata or {}
        doc_id = document_id or str(uuid.uuid4())
        digest = hashlib.sha256(data).hexdigest()
        with self.lock:
            existing = self._status.get(doc_id)
            if existing and existing.get("hash") == digest and existing.get("status") == "READY":
                return {"ai_document_id": doc_id, "status": "READY", "chunks": existing.get("chunks", 0)}
            try:
                sections = _extract(filename, data)
            except Exception as exc:
                self._status[doc_id] = {"document_id": doc_id, "status": "FAILED", "error": type(exc).__name__}
                self._save_status()
                raise ValueError(f"Could not extract text from {filename}: {exc}") from exc
            base_meta = {
                "document_id": doc_id, "filename": filename,
                "department": _scalar(metadata.get("department") or ""),
                "classification": _scalar(metadata.get("classification") or "INTERNAL"),
                "allowed_roles": _scalar(metadata.get("allowed_roles") or metadata.get("permission_roles") or ""),
                "version": _scalar(metadata.get("version") or "1"),
                "uploaded_by": _scalar(metadata.get("uploaded_by") or ""),
                "source": filename,
            }
            splitter = SentenceSplitter(chunk_size=self.settings.chunk_size, chunk_overlap=self.settings.chunk_overlap)
            nodes, idx = [], 0
            for text, extra in sections:
                clean = _WS.sub(" ", text).strip()
                if not clean:
                    continue
                src = Document(text=clean, metadata={**base_meta, **{k: _scalar(v) for k, v in extra.items()}})
                for chunk in splitter.split_text(clean):
                    meta = dict(src.metadata)
                    meta["chunk_id"] = f"{doc_id}:{idx}"
                    nodes.append(TextNode(text=chunk, metadata=meta, id_=meta["chunk_id"]))
                    idx += 1
            self._delete_chunks(doc_id)  # re-indexing replaces old chunks (duplicate-safe)
            if nodes:
                if self._pg_dsn:
                    self._pg_insert_nodes(nodes)
                else:
                    self._index.insert_nodes(nodes)
            self._reload_bm25()
            status = {"document_id": doc_id, "status": "READY" if nodes else "FAILED",
                      "hash": digest, "chunks": len(nodes), "filename": filename}
            self._status[doc_id] = status
            self._save_status()
            logger.info("ingested document_id=%s chunks=%d", doc_id, len(nodes))
            return {"ai_document_id": doc_id, "status": status["status"], "chunks": len(nodes)}

    def _delete_chunks(self, document_id: str):
        if self._pg_dsn:
            try:
                self._pg_delete(document_id)
            except Exception:
                logger.warning("postgres delete failed for document_id=%s", document_id)
            return
        # Flat Chroma metadata is unreliable for document_id (see _reload_bm25),
        # so delete by the chunk ids we know belong to this document.
        ids = [c["id"] for c in self._bm25_chunks if c["metadata"].get("document_id") == document_id]
        try:
            if ids:
                self._collection.delete(ids=ids)
            else:
                self._collection.delete(where={"document_id": document_id})
        except Exception:
            logger.warning("chroma delete failed for document_id=%s", document_id)

    def delete(self, ai_document_id: str) -> bool:
        with self.lock:
            self._delete_chunks(ai_document_id)
            self._status.pop(ai_document_id, None)
            self._save_status()
            self._reload_bm25()
        return True

    def status(self, ai_document_id: str) -> dict:
        st = self._status.get(ai_document_id)
        if st:
            return {"ai_document_id": ai_document_id, "status": st.get("status", "READY"),
                    "chunks": st.get("chunks", 0), "document_id": ai_document_id}
        # Indexed before status file existed (e.g. preloaded Chroma dir):
        if ai_document_id in self.all_document_ids():
            chunks = sum(1 for c in self._bm25_chunks if c["metadata"].get("document_id") == ai_document_id)
            return {"ai_document_id": ai_document_id, "status": "READY", "chunks": chunks,
                    "document_id": ai_document_id}
        return {"ai_document_id": ai_document_id, "status": "NOT_FOUND", "document_id": ai_document_id}

    # -- retrieval ------------------------------------------------------------
    def _permitted(self, meta: dict, scopes: set, role: str) -> bool:
        if meta.get("document_id") not in scopes:
            return False
        if str(meta.get("classification", "")).upper() == "RESTRICTED" and role.upper() != "ADMIN":
            return False
        return True

    @traceable(run_type="retriever", name="kb_retrieve")
    def retrieve(self, query: str, authorized_scopes: list[str], role: str = "EMPLOYEE",
                 department: str | None = None, top_n: int | None = None) -> list[dict]:
        """Hybrid vector+BM25 retrieval with RRF fusion. Permission filter is
        applied to BOTH retrievers; unauthorized chunks never surface."""
        s = self.settings
        top_n = top_n or s.rerank_top_n
        scopes = set(authorized_scopes or [])
        fused: dict[str, dict] = {}

        def add(ranked_ids: list[str], texts: dict, metas: dict, scores: dict):
            for rank, cid in enumerate(ranked_ids):
                entry = fused.setdefault(cid, {"chunk_id": cid, "text": texts[cid],
                                               "metadata": metas[cid], "rrf": 0.0, "scores": {}})
                entry["rrf"] += 1.0 / (60 + rank + 1)

        # Vector (Chroma by default, pgvector when VECTOR_STORE=postgres),
        # then permission-filtered exactly like the BM25 branch below.
        try:
            top_k = max(s.vector_top_k, top_n * 2)
            if self._pg_dsn:
                raw = self._pg_vector_query(query, top_k)
            else:
                retriever = self._index.as_retriever(similarity_top_k=top_k)
                raw = [(h.node.node_id, h.node.get_content(), h.node.metadata or {},
                        float(h.score or 0.0)) for h in retriever.retrieve(query)]
            texts, metas, ids, sc = {}, {}, [], {}
            for cid, text, meta, score in raw:
                if self._permitted(meta, scopes, role):
                    ids.append(cid); texts[cid] = text; metas[cid] = meta; sc[cid] = score
            add(ids, texts, metas, sc)
            for cid in ids:
                fused[cid]["scores"]["vector"] = sc[cid]
        except Exception:
            logger.exception("vector retrieval failed; BM25 only")

        # BM25 keyword search over in-scope chunks only.
        if self._bm25 is not None and self._bm25_chunks:
            q = _TOKEN.findall(query.lower())
            if q:
                bm_scores = self._bm25.get_scores(q)
                order = sorted(range(len(bm_scores)), key=lambda i: bm_scores[i], reverse=True)
                ids, texts, metas = [], {}, {}
                for i in order:
                    chunk = self._bm25_chunks[i]
                    if not self._permitted(chunk["metadata"], scopes, role):
                        continue
                    cid = chunk["id"]; ids.append(cid); texts[cid] = chunk["text"]; metas[cid] = chunk["metadata"]
                    fused.setdefault(cid, {"chunk_id": cid, "text": chunk["text"], "metadata": chunk["metadata"],
                                           "rrf": 0.0, "scores": {}})["scores"]["bm25"] = float(bm_scores[i])
                    if len(ids) >= max(s.bm25_top_k, top_n * 2):
                        break
                add(ids, texts, metas, {})

        ranked = sorted(fused.values(), key=lambda e: e["rrf"], reverse=True)[:top_n]
        max_rrf = ranked[0]["rrf"] if ranked else 1.0
        out = []
        for e in ranked:
            meta = e["metadata"]
            page = meta.get("page_number")
            out.append({
                "text": e["text"], "chunk_id": meta.get("chunk_id") or e["chunk_id"],
                "document_id": meta.get("document_id", ""), "filename": meta.get("filename", "document"),
                "page": int(page) if str(page).isdigit() else page,
                "relevance_score": round(e["rrf"] / max_rrf, 4) if max_rrf else 0.0,
                "scores": e["scores"],
            })
        return out
