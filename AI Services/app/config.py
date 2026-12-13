"""Configuration. LLM and embedding providers are independent and env-driven."""
import os

from pydantic import ConfigDict
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    model_config = ConfigDict(env_file=".env", extra="ignore")

    ai_service_api_key: str = ""
    port: int = 8001

    # Chat LLM (OpenAI-compatible). Primary + one fallback, tried in order.
    llm_provider: str = "openrouter"          # openrouter|huggingface|openai|ollama|mock
    llm_model: str = "openrouter/free"
    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_api_key: str = ""                     # generic key for the primary provider
    llm_fallback_provider: str = "huggingface"
    hf_model: str = "meta-llama/Llama-3.1-8B-Instruct"
    hf_base_url: str = "https://router.huggingface.co/v1"
    openrouter_api_key: str = ""
    huggingface_api_key: str = ""
    openai_api_key: str = ""

    # Embeddings, independent of the chat model. "hash" works fully offline.
    embedding_provider: str = "hash"          # hash|openai|openrouter|ollama
    embedding_model: str = "text-embedding-3-small"
    embedding_base_url: str = ""

    chunk_size: int = 800
    chunk_overlap: int = 120
    top_k: int = 6
    vector_top_k: int = 12
    bm25_top_k: int = 12
    rerank_top_n: int = 4
    max_query_chars: int = 8000

    chroma_dir: str = "./data/chroma"
    # Vector storage: "" (default) = Chroma on local disk (ephemeral on Render
    # free plan). "postgres" = pgvector table in Postgres (survives restarts).
    vector_store: str = ""                    # ""|chroma|postgres
    vector_dsn: str = ""                      # pgvector DSN; falls back to checkpoint_dsn
    checkpoint_dsn: str = ""                  # Postgres checkpointer when set, else memory
    redis_url: str = ""                       # optional, not required to run

    def key_for(self, provider: str) -> str:
        env = {
            "openrouter": self.openrouter_api_key or os.getenv("OPENROUTER_API_KEY", ""),
            "huggingface": self.huggingface_api_key or os.getenv("HUGGINGFACE_API_KEY", "") or os.getenv("HF_TOKEN", ""),
            "openai": self.openai_api_key or os.getenv("OPENAI_API_KEY", ""),
        }
        return env.get(provider, "") or (self.llm_api_key if provider == self.llm_provider else "")

    def provider_target(self, provider: str) -> tuple[str, str, str]:
        """(base_url, model, api_key) for an OpenAI-compatible chat provider."""
        if provider == "openrouter":
            return self.llm_base_url, self.llm_model, self.key_for("openrouter")
        if provider == "huggingface":
            return self.hf_base_url, self.hf_model, self.key_for("huggingface")
        if provider == "openai":
            return "https://api.openai.com/v1", self.llm_model, self.key_for("openai")
        if provider == "ollama":
            return os.getenv("OLLAMA_BASE_URL", "http://localhost:11434/v1"), self.llm_model, ""
        return self.llm_base_url, self.llm_model, self.key_for(provider)
