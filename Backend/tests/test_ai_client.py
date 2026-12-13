"""AI engine client contract: headers, retries, error mapping, streaming parse."""
import json

import httpx
import pytest

from app.integrations.ai_engine.client import AIServiceClient
from app.integrations.ai_engine.exceptions import AIClientError
from app.integrations.ai_engine.schemas import AIChatRequest
from tests.conftest import default_ai_handler


def _client(handler, max_retries=2):
    return AIServiceClient("http://ai-engine.test:8001", timeout=5, max_retries=max_retries,
                           transport=httpx.MockTransport(handler))


def _req():
    return AIChatRequest(user_id="u1", role="EMPLOYEE", department="IT", conversation_id="c1",
                         query="help", authorized_document_scopes=["d1"], correlation_id="corr-123")


def test_chat_sends_correlation_and_idempotency_headers():
    seen = {}

    def handler(request):
        seen.update(request.headers)
        return httpx.Response(200, json={"content": "ok"})

    resp = _client(handler).chat(_req())
    assert resp.content == "ok"
    assert seen.get("x-correlation-id") == "corr-123"
    assert seen.get("idempotency-key") == "corr-123"


def test_retry_on_5xx_then_success():
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] == 1:
            return httpx.Response(500, json={"detail": "flaky"})
        return httpx.Response(200, json={"content": "recovered"})

    assert _client(handler).chat(_req()).content == "recovered"
    assert calls["n"] == 2


def test_persistent_5xx_raises_client_error():
    def handler(request):
        return httpx.Response(503, json={"detail": "down"})

    with pytest.raises(AIClientError):
        _client(handler, max_retries=1).chat(_req())


def test_unreachable_raises_client_error():
    def handler(request):
        raise httpx.ConnectError("refused", request=request)

    with pytest.raises(AIClientError):
        _client(handler, max_retries=0).chat(_req())


def test_stream_parses_token_and_done_events():
    client = _client(default_ai_handler)
    events = list(client.stream_chat(_req()))
    types = [e.get("type") for e in events]
    assert types == ["token", "token", "done"]
    assert "".join(e.get("content", "") for e in events) == "Hello world"


def test_health():
    assert _client(default_ai_handler).health().status == "ok"
