"""Chat: persistence, AI delegation contract, suggested-action approvals, SSE, errors."""
import json
import uuid

import httpx

from app.extensions import db
from app.models.audit import AuditLog
from app.models.chat import Message
from tests.conftest import default_ai_handler


def _conversation(client, headers):
    return client.post("/api/v1/chat/conversations", json={"title": "Help"}, headers=headers).json


def test_send_message_persists_and_returns_ai_answer(client, employee, mock_ai):
    captured, _ = mock_ai
    conv = _conversation(client, employee["headers"])
    r = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages",
                    json={"content": "Reset my VPN"}, headers=employee["headers"])
    assert r.status_code == 201
    assert r.json["assistant_message"]["content"] == "Mock AI answer."
    assert r.json["approval_id"] is None
    # AI request carried backend-derived identity (never client-supplied)
    ai_req = [q for q in captured if q.url.path == "/v1/chat"][0]
    payload = json.loads(ai_req.content)
    assert payload["user_id"] == str(employee["id"])
    assert payload["role"] == "EMPLOYEE"
    assert payload["department"] == "IT"
    assert payload["conversation_id"] == conv["id"]
    assert payload["query"] == "Reset my VPN"
    assert "authorized_document_scopes" in payload
    assert ai_req.headers.get("x-correlation-id")
    # Both messages persisted
    msgs = client.get(f"/api/v1/chat/conversations/{conv['id']}/messages", headers=employee["headers"]).json
    assert msgs["total"] == 2


def test_suggested_action_creates_pending_approval(client, employee, mock_ai):
    _, set_handler = mock_ai

    def handler(request):
        if request.url.path == "/v1/chat":
            return httpx.Response(200, json={
                "content": "I can reset your password.",
                "suggested_action": {"action": "password_reset", "arguments": {"target": "self"},
                                     "risk_level": "HIGH"}})
        return default_ai_handler(request)

    set_handler(handler)
    conv = _conversation(client, employee["headers"])
    r = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages",
                    json={"content": "reset password"}, headers=employee["headers"])
    assert r.status_code == 201
    assert r.json["approval_id"]
    approval = client.get(f"/api/v1/approvals/{r.json['approval_id']}", headers=employee["headers"])
    assert approval.status_code == 200
    assert approval.json["status"] == "PENDING"
    assert approval.json["requested_action"] == "password_reset"


def test_ai_outage_returns_502_but_keeps_user_message(client, employee, app, mock_ai):
    _, set_handler = mock_ai
    set_handler(lambda req: httpx.Response(503, json={"detail": "down"}))
    conv = _conversation(client, employee["headers"])
    r = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages",
                    json={"content": "hello?"}, headers=employee["headers"])
    assert r.status_code == 502
    assert r.json["error"]["code"] == "ai_service_error"
    with app.app_context():
        count = db.session.query(Message).filter_by(conversation_id=uuid.UUID(conv["id"])).count()
        assert count == 1  # only the user message


def test_stream_sse_persists_completed_message(client, employee, app, mock_ai):
    _, set_handler = mock_ai

    def handler(request):
        if request.url.path == "/v1/chat/stream":
            body = ('data: {"type": "token", "content": "Hello "}\n\n'
                    'data: {"type": "token", "content": "world"}\n\n'
                    'data: {"type": "done", "model": "mock", "citations": [{"document_id": "d1", "filename": "vpn.pdf", "relevance_score": 0.9}]}\n\n')
            return httpx.Response(200, content=body.encode(), headers={"Content-Type": "text/event-stream"})
        return default_ai_handler(request)

    set_handler(handler)
    conv = _conversation(client, employee["headers"])
    r = client.get(f"/api/v1/chat/conversations/{conv['id']}/stream?query=Hi",
                   headers=employee["headers"], buffered=False)
    assert r.status_code == 200
    assert r.mimetype == "text/event-stream"
    body = b"".join(r.response).decode()
    assert "Hello world" not in body  # tokens stream separately
    assert '"token"' in body and '"done"' in body
    with app.app_context():
        msgs = db.session.query(Message).filter_by(conversation_id=uuid.UUID(conv["id"])).all()
        contents = sorted(m.content for m in msgs)
        assert contents == ["Hello world", "Hi"]
        assistant = next(m for m in msgs if m.content == "Hello world")
        assert assistant.message_metadata["citations"] == [
            {"document_id": "d1", "filename": "vpn.pdf", "relevance_score": 0.9}
        ]
        assert assistant.message_metadata["model"] == "mock"


def test_stream_ai_timeout_persists_error_message_and_audit(client, employee, app, mock_ai):
    _, set_handler = mock_ai

    def handler(request):
        if request.url.path == "/v1/chat/stream":
            body = 'data: {"type": "error", "error": "timeout"}\n\n'
            return httpx.Response(200, content=body.encode(), headers={"Content-Type": "text/event-stream"})
        return default_ai_handler(request)

    set_handler(handler)
    conv = _conversation(client, employee["headers"])
    r = client.get(f"/api/v1/chat/conversations/{conv['id']}/stream?query=Hi",
                   headers=employee["headers"], buffered=False)
    assert r.status_code == 200
    body = b"".join(r.response).decode()
    assert "took too long" in body  # client-visible error, not a dropped stream
    with app.app_context():
        msgs = db.session.query(Message).filter_by(conversation_id=uuid.UUID(conv["id"])).all()
        contents = [m.content for m in msgs]
        assert "Hi" in contents
        assistant = [m for m in msgs if "took too long" in m.content]
        assert assistant and assistant[0].message_metadata["error"] is True
        audit = (db.session.query(AuditLog)
                 .filter_by(event_type="CHAT_STREAM_COMPLETED").order_by(AuditLog.created_at.desc()).first())
        assert audit is not None
        assert audit.audit_metadata["error"] is True
        assert audit.audit_metadata["error_detail"] == "timeout"


def test_stream_assistant_persist_retries_once_after_connection_failure(client, employee, app, mock_ai, monkeypatch):
    """A dead pooled connection at finally-persist time (Neon idle timeout)
    must not lose the assistant reply: rollback + retry once."""
    _, set_handler = mock_ai

    def handler(request):
        if request.url.path == "/v1/chat/stream":
            body = ('data: {"type": "token", "content": "Hello "}\n\n'
                    'data: {"type": "token", "content": "world"}\n\n'
                    'data: {"type": "done", "model": "mock", "citations": []}\n\n')
            return httpx.Response(200, content=body.encode(), headers={"Content-Type": "text/event-stream"})
        return default_ai_handler(request)

    set_handler(handler)

    import app.services.chat_service as chat_service
    from app.models.chat import MessageRole

    original_persist = chat_service._persist_message
    attempts = {"assistant": 0}

    def flaky_persist(conversation, role, content, user_id=None, metadata=None):
        if role == MessageRole.ASSISTANT:
            attempts["assistant"] += 1
            if attempts["assistant"] == 1:
                raise Exception("terminating connection due to idle-in-transaction timeout")
        return original_persist(conversation, role, content, user_id=user_id, metadata=metadata)

    monkeypatch.setattr(chat_service, "_persist_message", flaky_persist)
    conv = _conversation(client, employee["headers"])
    r = client.get(f"/api/v1/chat/conversations/{conv['id']}/stream?query=Hi",
                   headers=employee["headers"], buffered=False)
    assert r.status_code == 200
    b"".join(r.response)
    assert attempts["assistant"] == 2  # failed once, retried once
    with app.app_context():
        msgs = db.session.query(Message).filter_by(conversation_id=uuid.UUID(conv["id"])).all()
        assert sorted(m.content for m in msgs) == ["Hello world", "Hi"]


def test_stream_requires_query(client, employee, mock_ai):
    conv = _conversation(client, employee["headers"])
    assert client.get(f"/api/v1/chat/conversations/{conv['id']}/stream",
                      headers=employee["headers"]).status_code == 422


def test_feedback_create_and_update(client, employee, mock_ai):
    conv = _conversation(client, employee["headers"])
    sent = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages",
                       json={"content": "q"}, headers=employee["headers"]).json
    mid = sent["assistant_message"]["id"]
    r = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages/{mid}/feedback",
                    json={"rating": 4, "comment": "good"}, headers=employee["headers"])
    assert r.status_code == 201 and r.json["rating"] == 4
    r2 = client.post(f"/api/v1/chat/conversations/{conv['id']}/messages/{mid}/feedback",
                     json={"rating": 5}, headers=employee["headers"])
    assert r2.status_code == 201 and r2.json["rating"] == 5
    assert r2.json["id"] == r.json["id"]  # upsert, not duplicate
