"""LLM provider factory: OpenAI-compatible chat completions via httpx.

Order: primary provider -> fallback provider (Hugging Face free models by
default) -> None. Callers fall back to a grounded extractive answer built
only from retrieved chunks, so the service works with zero API keys.
"""
import json
import logging
import time

import httpx

from app.config import Settings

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


class LLMClient:
    def __init__(self, settings: Settings, timeout: float = 30.0, budget_seconds: float = 75.0):
        self.settings = settings
        self.timeout = timeout
        self.budget_seconds = budget_seconds
        self.last_model: str | None = None
        self.calls = 0
        self.failures = 0

    @property
    def providers(self) -> list[str]:
        s = self.settings
        if s.llm_provider == "mock":
            return ["mock"]
        out = [s.llm_provider]
        if s.llm_fallback_provider and s.llm_fallback_provider != s.llm_provider:
            out.append(s.llm_fallback_provider)
        return out

    @traceable(run_type="llm", name="llm_complete")
    def complete(self, messages: list[dict], temperature: float = 0.2) -> str | None:
        # Hard total budget across providers: free-tier endpoints often queue
        # for minutes, and per-read timeouts don't bound a slow-dribbling
        # response. After the budget, callers use the extractive fallback.
        deadline = time.time() + self.budget_seconds
        started = time.time()
        for index, provider in enumerate(self.providers):
            if time.time() >= deadline and provider != "mock":
                logger.warning("llm budget exhausted before provider=%s", provider)
                break
            # Non-last providers get at most ~30s: free-tier queues would
            # otherwise burn the whole budget before the fallback is tried.
            # The last provider gets everything that remains.
            is_last = index == len(self.providers) - 1
            attempt_deadline = deadline if is_last else min(deadline, started + 30.0)
            try:
                text = self._try(provider, messages, temperature, attempt_deadline)
            except Exception as exc:  # provider down/rate-limited: try next
                logger.warning("llm provider=%s failed (%s)", provider, type(exc).__name__)
                self.failures += 1
                continue
            if text:
                return text
        return None

    def _try(self, provider: str, messages: list[dict], temperature: float, deadline: float) -> str | None:
        if provider == "mock":
            self.last_model = "mock"
            self.calls += 1
            return None  # deterministic tests use the extractive fallback path
        base, model, key = self.settings.provider_target(provider)
        headers = {"Content-Type": "application/json"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        if provider == "openrouter":
            headers.setdefault("HTTP-Referer", "http://localhost:8001")
            headers.setdefault("X-Title", "IT-Copilot AI Service")
        start = time.time()
        remaining = max(1.0, deadline - start)
        timeout = httpx.Timeout(connect=10.0, read=min(self.timeout, remaining),
                                write=10.0, pool=10.0)
        with httpx.stream("POST", f"{base.rstrip('/')}/chat/completions", headers=headers,
                          timeout=timeout,
                          json={"model": model, "messages": messages, "temperature": temperature}) as resp:
            if resp.status_code >= 400:
                logger.warning("llm provider=%s status=%s", provider, resp.status_code)
                self.failures += 1
                return None
            chunks = []
            # iter_bytes (not iter_raw): httpx transparently decodes gzip here;
            # iter_raw would hand us compressed bytes that fail JSON parsing.
            for chunk in resp.iter_bytes():
                if time.time() > deadline:
                    raise TimeoutError(f"llm provider={provider} exceeded {self.budget_seconds}s budget")
                chunks.append(chunk)
        self.calls += 1
        self.last_model = f"{provider}:{model}"
        logger.info("llm provider=%s model=%s latency_ms=%d", provider, model, int((time.time() - start) * 1000))
        return ((json.loads(b"".join(chunks))["choices"][0]["message"]["content"] or "").strip() or None)

    @property
    def model_name(self) -> str:
        return self.last_model or f"{self.settings.llm_provider}:{self.settings.llm_model}"
