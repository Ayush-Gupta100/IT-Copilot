# IT-Copilot AI Service (Agentic RAG)

Internal FastAPI service for the Flask backend. **Backend and Frontend were not
modified** — this service implements the exact contract in
`Backend/app/integrations/ai_engine/{client,schemas}.py`:

| Backend call | Endpoint here |
|---|---|
| `GET /health` | `GET /health` |
| `POST /v1/chat` | `POST /v1/chat` |
| `POST /v1/chat/stream` (SSE `data:` token/done) | `POST /v1/chat/stream` |
| `POST /v1/documents/ingest` (multipart) | same |
| `GET/DELETE /v1/documents/{id}` | same |
| `POST /v1/actions/execute` | same |

Spec endpoints are also exposed: `/internal/v1/agent/run|resume|cancel`,
`/internal/v1/ingestion/process`, `/internal/v1/ingestion/{id}/status`,
`/internal/v1/health`, `/internal/v1/evaluation/run`.

How approval works with the existing Backend (important): the chat response's
`suggested_action` makes Flask create its durable PENDING `Approval`. When an
admin approves, Flask calls `/v1/actions/execute`; this service revalidates
(allowlist, requester ≠ approver, idempotency by `approval_id`) and runs the
mock tool. The LangGraph graph additionally supports `interrupt()`/resume
(`/internal/v1/agent/resume`) with a memory checkpointer by default, or
Postgres when `CHECKPOINT_DSN` is set.

## Run (new Python 3.12 env already created: `.venv`)

```bash
source .venv/bin/activate
cp .env.example .env        # set keys (see below)
uvicorn app.main:app --host 127.0.0.1 --port 8001
# or: python -m uvicorn app.main:app --port 8001
```

Backend side (no code change, just env): in `Backend/.env` set
`AI_SERVICE_URL=http://localhost:8001` and the **same** `AI_SERVICE_API_KEY`
as here. The header sent is `X-AI-Service-Key`.

## LLM / embeddings (env only, no code changes)

- Chat: OpenRouter first (`LLM_PROVIDER=openrouter`, `LLM_MODEL=openrouter/free`,
  `OPENROUTER_API_KEY=...`), fallback Hugging Face free router
  (`LLM_FALLBACK_PROVIDER=huggingface`, `HF_MODEL=...`, `HUGGINGFACE_API_KEY=...`).
  Also `openai` / `ollama` (local `http://localhost:11434/v1`, model e.g. `qwen3`).
  With no keys at all, answers fall back to grounded extracts from retrieved chunks.
- Embeddings are independent: `EMBEDDING_PROVIDER=hash` (offline dev default —
  deterministic, no downloads; BM25 carries keyword quality) or
  `openai|openrouter|ollama` with `EMBEDDING_MODEL`.

## Architecture (simple on purpose)

- **Knowledge:** LlamaIndex `SentenceSplitter` + `Document/TextNode` →
  ChromaDB (persistent, cosine) + in-memory BM25 (`rank-bm25`) → RRF fusion →
  citations. Ingestion supports PDF/DOCX/TXT/MD, preserves
  document_id/chunk_id/filename/page/department/classification/version,
  dedupes by content hash, re-index replaces chunks, delete removes chunks.
- **Permissions:** only documents in the Backend-supplied
  `authorized_document_scopes` are retrievable (both retrievers);
  `RESTRICTED` additionally requires role `ADMIN`. Unauthorized chunks never
  reach the LLM context.
- **Agent:** LangGraph conditional routing — KNOWLEDGE/TROUBLESHOOTING → RAG →
  grounded answer; PASSWORD_RESET/ACCESS_REQUEST/TICKET_CREATION → tool →
  approval interrupt → execution; DEVICE_CHECK/TICKET_STATUS → read-only tool
  executed directly; no-hit/escalation → suggests `create_ticket`;
  prompt-injection/oversized input → blocked. `confidence_score` is returned
  as `null` (no calibrated model — scores are not invented).
- **Tools (mock, Pydantic-validated, allowlisted):** `password_reset`,
  `create_ticket`, `access_request` (approval-required) and
  `device_health_check`, `ticket_status` (direct). No shell, no real changes.
- **Streams:** `/v1/chat/stream` emits `{"type":"token",...}` then
  `{"type":"done","suggested_action":...}` + `[DONE]`, matching the Backend client.
- **Evaluation:** `POST /internal/v1/evaluation/run` reports local hit-rate /
  context-precision proxy / latency on synthetic cases in `app/evaluation.py`;
  Ragas (faithfulness, answer relevancy) runs via `evaluate_with_ragas()` when
  `requirements-eval.txt` and an LLM key are installed.
- **Samples:** `samples/*.txt` — ingest them via the documents endpoint to try it.

## Tests

```bash
.venv/bin/python -m pytest -q
```

Offline/deterministic (mock LLM + hash embeddings, temp Chroma dir): auth,
ingestion (TXT/DOCX), citations, scope permission filtering, low-confidence
ticket suggestion, password-reset approval + graph resume, device/ticket
tools, prompt-injection blocking, SSE streaming, idempotent/guarded action
execution, deletion.

## Docker

```bash
docker build -t itcopilot-ai .
docker run -p 8001:8001 --env-file .env -v "$PWD/data:/srv/ai_service/data" itcopilot-ai
```
