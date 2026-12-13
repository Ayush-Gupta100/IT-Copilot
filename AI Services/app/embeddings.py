"""Embedding factory. Production uses a hosted model only (no local download):
set EMBEDDING_PROVIDER=openrouter (verified, key reused from the chat LLM
settings) or huggingface, plus EMBEDDING_MODEL. Requests go to the provider's
OpenAI-compatible /embeddings endpoint via httpx (already a prod dependency);
the previous llama_index.embeddings.* packages are not in requirements.txt,
so importing them crashed startup. "hash" remains only as the explicit
offline/dev choice and as a no-key fallback so a missing embedding key can
never take the service down (BM25 retrieval still works). Switching provider
or model changes vector dimension/space: the Chroma index must be wiped and
all documents re-ingested, otherwise old vectors are incompatible.
"""
import hashlib
import logging
import math
import re
import time

import httpx
from llama_index.core.embeddings import BaseEmbedding

from app.config import Settings

logger = logging.getLogger(__name__)

_TOKEN = re.compile(r"[a-z0-9]+")


class HashEmbedding(BaseEmbedding):
    dim: int = 384

    def _vector(self, text: str) -> list[float]:
        vec = [0.0] * self.dim
        tokens = _TOKEN.findall(text.lower())
        for tok in tokens + [f"{a}_{b}" for a, b in zip(tokens, tokens[1:])]:
            digest = int(hashlib.sha256(tok.encode()).hexdigest()[:8], 16)
            vec[digest % self.dim] += 1.0 if digest % 3 else -0.5
            vec[(digest >> 8) % self.dim] += 0.5
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm for v in vec]

    def _get_text_embedding(self, text: str) -> list[float]:
        return self._vector(text)

    def _get_query_embedding(self, query: str) -> list[float]:
        return self._vector(query)

    async def _aget_text_embedding(self, text: str) -> list[float]:
        return self._vector(text)

    async def _aget_query_embedding(self, query: str) -> list[float]:
        return self._vector(query)

    async def _aget_text_embedding_batch(self, texts: list[str], show_progress: bool = False) -> list[list[float]]:
        return [self._vector(t) for t in texts]


class RemoteEmbedding(BaseEmbedding):
    provider_name: str = ""
    api_base: str = ""
    api_key: str = ""
    embedding_model: str = ""
    timeout: float = 30.0

    def _embed(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        url = f"{self.api_base.rstrip('/')}/embeddings"
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                resp = httpx.post(url, headers=headers, timeout=self.timeout,
                                  json={"model": self.embedding_model, "input": texts})
            except httpx.HTTPError as exc:
                last_exc = exc
                if attempt < 2:
                    time.sleep(0.5 * (2 ** attempt))
                    continue
                raise RuntimeError(
                    f"embedding provider={self.provider_name} unreachable: {type(exc).__name__}") from exc
            if resp.status_code == 429 or resp.status_code >= 500:
                last_exc = RuntimeError(f"status={resp.status_code}")
                if attempt < 2:
                    time.sleep(0.5 * (2 ** attempt))
                    continue
            if resp.status_code >= 400:
                raise RuntimeError(
                    f"embedding provider={self.provider_name} model={self.embedding_model} "
                    f"status={resp.status_code}: {resp.text[:200]}")
            data = sorted(resp.json().get("data") or [], key=lambda d: d.get("index", 0))
            vectors = [d["embedding"] for d in data]
            if len(vectors) != len(texts):
                raise RuntimeError(
                    f"embedding provider={self.provider_name} returned {len(vectors)} "
                    f"vectors for {len(texts)} inputs")
            return vectors
        raise RuntimeError(f"embedding provider={self.provider_name} failed: {last_exc}")

    def _get_text_embedding(self, text: str) -> list[float]:
        return self._embed([text])[0]

    def _get_query_embedding(self, query: str) -> list[float]:
        return self._embed([query])[0]

    def _get_text_embedding_batch(self, texts: list[str], show_progress: bool = False) -> list[list[float]]:
        return self._embed(texts)

    async def _aget_text_embedding(self, text: str) -> list[float]:
        return self._get_text_embedding(text)

    async def _aget_query_embedding(self, query: str) -> list[float]:
        return self._get_query_embedding(query)

    async def _aget_text_embedding_batch(self, texts: list[str], show_progress: bool = False) -> list[list[float]]:
        return self._embed(texts)


def _remote_target(provider: str, settings: Settings) -> tuple[str, str]:
    model = (settings.embedding_model or "").strip()
    if provider == "openrouter":
        base = settings.embedding_base_url or "https://openrouter.ai/api/v1"
        if not model:
            model = "openai/text-embedding-3-small"
        elif "/" not in model:
            model = f"openai/{model}"
        return base, model
    if provider == "huggingface":
        base = settings.embedding_base_url or settings.hf_base_url
        if not model or model == "text-embedding-3-small":
            model = "sentence-transformers/all-MiniLM-L6-v2"
        return base, model
    base = settings.embedding_base_url or "https://api.openai.com/v1"
    return base, model or "text-embedding-3-small"


def get_embedding(settings: Settings) -> BaseEmbedding:
    provider = settings.embedding_provider.lower()
    if provider == "hash":
        return HashEmbedding()
    if provider in ("openai", "openrouter", "huggingface"):
        key = settings.key_for(provider)
        if not key:
            logger.warning("embedding provider=%s has no API key; falling back to hash embeddings", provider)
            return HashEmbedding()
        base, model = _remote_target(provider, settings)
        return RemoteEmbedding(provider_name=provider, api_base=base, api_key=key, embedding_model=model)
    raise ValueError(
        f"Unknown EMBEDDING_PROVIDER={settings.embedding_provider!r} "
        "(use hash|openai|openrouter|huggingface; hosted models only, no local/Ollama)")
