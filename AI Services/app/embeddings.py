"""Embedding factory. Default "hash" backend: deterministic, offline, no model
download (great for tests/demo; BM25 carries keyword quality). For production
semantic quality set EMBEDDING_PROVIDER=openai|openrouter|ollama + a model/key.
"""
import hashlib
import math
import re

from llama_index.core.embeddings import BaseEmbedding

from app.config import Settings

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


def get_embedding(settings: Settings) -> BaseEmbedding:
    provider = settings.embedding_provider.lower()
    if provider == "hash":
        return HashEmbedding()
    if provider in ("openai", "openrouter"):
        from llama_index.embeddings.openai import OpenAIEmbedding

        kwargs = dict(model=settings.embedding_model,
                      api_key=settings.key_for(provider) or "sk-unused",
                      additional_kwargs={})
        base = settings.embedding_base_url or (
            "https://openrouter.ai/api/v1" if provider == "openrouter" else "https://api.openai.com/v1")
        return OpenAIEmbedding(api_base=base, **kwargs)
    if provider == "ollama":
        from llama_index.embeddings.ollama import OllamaEmbedding

        return OllamaEmbedding(model_name=settings.embedding_model)
    raise ValueError(f"Unknown EMBEDDING_PROVIDER={settings.embedding_provider!r} (use hash|openai|openrouter|ollama)")
