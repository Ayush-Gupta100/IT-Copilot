"""HTTP client for the internal AI engine: pooling, timeouts, bounded retries
for idempotent/safe operations, correlation IDs, structured errors.

Never exposed to the public internet; frontend never talks to this service.
Retries always carry the same X-Correlation-ID / Idempotency-Key so the
engine can deduplicate. Streaming is never retried mid-stream.
"""
import json
import logging
import time

import httpx

from app.integrations.ai_engine.exceptions import AIClientError, AIServiceUnreachable, AITimeout
from app.integrations.ai_engine.schemas import (
    AIActionExecutionRequest, AIActionExecutionResponse, AIChatRequest,
    AIChatResponse, AIDocumentIngestResponse, AIHealthResponse,
)

logger = logging.getLogger(__name__)


class AIServiceClient:
    def __init__(self, base_url, api_key="", timeout=60.0, stream_timeout=300.0,
                 max_retries=2, transport=None, verify=True):
        self.base_url = base_url.rstrip("/")
        self.max_retries = max_retries
        self.transport = transport
        limits = httpx.Limits(max_connections=20, max_keepalive_connections=10)
        self._client = httpx.Client(base_url=self.base_url, timeout=timeout, limits=limits,
                                    transport=transport, verify=verify,
                                    headers=self._headers(api_key, None))
        self._stream_client = httpx.Client(base_url=self.base_url, timeout=stream_timeout, limits=limits,
                                           transport=transport, verify=verify,
                                           headers=self._headers(api_key, None))
        self._api_key = api_key
        self._timeout = timeout

    @staticmethod
    def _headers(api_key, correlation_id):
        h = {"Accept": "application/json"}
        if api_key:
            h["X-AI-Service-Key"] = api_key
        if correlation_id:
            h["X-Correlation-ID"] = correlation_id
            h["Idempotency-Key"] = correlation_id
        return h

    def _request_with_retry(self, method, path, correlation_id=None, **kwargs):
        headers = {**self._headers(self._api_key, correlation_id), **kwargs.pop("headers", {})}
        last_exc = None
        for attempt in range(self.max_retries + 1):
            try:
                resp = self._client.request(method, path, headers=headers, **kwargs)
                if resp.status_code >= 500 and attempt < self.max_retries:
                    time.sleep(0.2 * (attempt + 1))
                    continue
                return resp
            except httpx.TimeoutException as exc:
                last_exc = AITimeout(f"AI service timed out ({path})")
            except httpx.ConnectError as exc:
                last_exc = AIServiceUnreachable(f"AI service unreachable ({path})")
            except httpx.HTTPError as exc:
                last_exc = AIClientError(f"AI service request failed ({path}): {exc}")
            if attempt < self.max_retries:
                time.sleep(0.2 * (attempt + 1))
            else:
                raise last_exc
        raise last_exc  # pragma: no cover

    @staticmethod
    def _parse(resp, model_cls, path):
        if resp.status_code >= 400:
            logger.warning("ai_engine_error path=%s status=%s", path, resp.status_code)
            raise AIClientError(f"AI service returned {resp.status_code} for {path}",
                                status_code=resp.status_code,
                                retryable=resp.status_code >= 500)
        try:
            return model_cls.model_validate(resp.json())
        except Exception as exc:
            raise AIClientError(f"Invalid response from AI service for {path}: {exc}")

    def health(self, timeout=None) -> AIHealthResponse:
        try:
            resp = self._request_with_retry("GET", "/health", timeout=timeout or 5.0)
            return self._parse(resp, AIHealthResponse, "/health")
        except AIClientError:
            raise

    def chat(self, req: AIChatRequest) -> AIChatResponse:
        resp = self._request_with_retry("POST", "/v1/chat", correlation_id=req.correlation_id,
                                        json=req.model_dump())
        return self._parse(resp, AIChatResponse, "/v1/chat")

    def stream_chat(self, req: AIChatRequest):
        """Yield events: {"type": "token"|"done"|"error", ...}. No retry mid-stream."""
        headers = self._headers(self._api_key, req.correlation_id)
        try:
            with self._stream_client.stream("POST", "/v1/chat/stream", json=req.model_dump(), headers=headers) as resp:
                if resp.status_code >= 400:
                    yield {"type": "error", "status": resp.status_code}
                    return
                for line in resp.iter_lines():
                    if not line or not line.startswith("data:"):
                        continue
                    payload = line[len("data:"):].strip()
                    if payload == "[DONE]":
                        yield {"type": "done"}
                        continue
                    try:
                        yield json.loads(payload)
                    except json.JSONDecodeError:
                        continue
        except httpx.TimeoutException:
            yield {"type": "error", "error": "timeout"}
        except httpx.HTTPError:
            yield {"type": "error", "error": "unreachable"}

    def ingest_document(self, document_id: str, filename: str, file_bytes: bytes,
                        metadata: dict, correlation_id: str) -> AIDocumentIngestResponse:
        files = {"file": (filename, file_bytes)}
        data = {"document_id": document_id, "metadata": json.dumps(metadata)}
        resp = self._request_with_retry("POST", "/v1/documents/ingest", correlation_id=correlation_id,
                                        files=files, data=data)
        return self._parse(resp, AIDocumentIngestResponse, "/v1/documents/ingest")

    def document_status(self, ai_document_id: str) -> dict:
        resp = self._request_with_retry("GET", f"/v1/documents/{ai_document_id}/status")
        if resp.status_code >= 400:
            raise AIClientError(f"AI service returned {resp.status_code} for document status",
                                status_code=resp.status_code)
        return resp.json()

    def delete_document(self, ai_document_id: str) -> None:
        self._request_with_retry("DELETE", f"/v1/documents/{ai_document_id}")

    def execute_action(self, req: AIActionExecutionRequest) -> AIActionExecutionResponse:
        resp = self._request_with_retry("POST", "/v1/actions/execute", correlation_id=req.correlation_id,
                                        json=req.model_dump())
        return self._parse(resp, AIActionExecutionResponse, "/v1/actions/execute")

    def close(self):
        self._client.close()
        self._stream_client.close()


def get_ai_client(app=None) -> AIServiceClient:
    """Cached per-app client (connection pooling lives for app lifetime)."""
    from flask import current_app

    app = app or current_app
    if "ai_client" not in app.extensions:
        cfg = app.config
        app.extensions["ai_client"] = AIServiceClient(
            base_url=cfg["AI_SERVICE_URL"], api_key=cfg.get("AI_SERVICE_API_KEY", ""),
            timeout=cfg["AI_TIMEOUT_SECONDS"], stream_timeout=cfg["AI_STREAM_TIMEOUT_SECONDS"],
            max_retries=cfg.get("AI_MAX_RETRIES", 2),
            transport=cfg.get("AI_TRANSPORT"))  # injectable in tests (httpx.MockTransport)
    return app.extensions["ai_client"]
