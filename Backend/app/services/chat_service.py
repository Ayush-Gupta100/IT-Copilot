"""Chat service: ownership validation, persistence, AI delegation, SSE streaming.

Transaction discipline: the user message is committed BEFORE calling the AI
engine and the assistant message is persisted in a fresh transaction after
generation completes. No DB transaction stays open during LLM waits.
"""
import json
import logging

from flask import g

from app.core.exceptions import AIServiceError, ForbiddenError, NotFoundError
from app.core.permissions import ensure_permission, has_permission, has_role
from app.extensions import db
from app.integrations.ai_engine.exceptions import AIClientError
from app.integrations.ai_engine.schemas import AIChatRequest, HistoryItem
from app.models.base import ConversationStatus, MessageRole, UserRole
from app.models.chat import Conversation, Feedback, Message
from app.repositories import chat_repo
from app.services import approval_service, audit_service, document_service

logger = logging.getLogger(__name__)


def create_conversation(actor, data, ip=None):
    ensure_permission(actor, "chat:create")
    conv = Conversation(user_id=actor.id, title=(data.title or "New conversation").strip() or "New conversation",
                        status=ConversationStatus.ACTIVE)
    db.session.add(conv)
    db.session.flush()
    audit_service.record(actor.id, "CONVERSATION_CREATED", "conversation", conv.id, {}, ip)
    db.session.commit()
    db.session.refresh(conv)
    return conv


def get_conversation(actor, conversation_id, for_message=False):
    conv = chat_repo.get(conversation_id)
    if conv is None:
        raise NotFoundError("Conversation not found")
    if conv.user_id == actor.id:
        return conv
    if not for_message and has_role(actor, UserRole.ADMIN):
        return conv
    raise NotFoundError("Conversation not found")  # hide others' conversations


def list_conversations(actor, page, per_page):
    return chat_repo.list_for_user(actor.id, page, per_page, all_users=has_role(actor, UserRole.ADMIN))


def delete_conversation(actor, conversation_id, ip=None):
    conv = get_conversation(actor, conversation_id, for_message=True)
    ensure_permission(actor, "chat:delete_own")
    db.session.delete(conv)
    audit_service.record(actor.id, "CONVERSATION_DELETED", "conversation", conversation_id, {}, ip)
    db.session.commit()
    return True


def list_messages(actor, conversation_id, page, per_page):
    conv = get_conversation(actor, conversation_id)
    return chat_repo.messages(conv.id, page, per_page)


def _persist_message(conversation, role, content, user_id=None, metadata=None):
    msg = Message(conversation_id=conversation.id, role=role, content=content,
                  user_id=user_id, message_metadata=metadata or {})
    db.session.add(msg)
    conversation.updated_at = _now()
    db.session.commit()
    db.session.refresh(msg)
    return msg


def _now():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc)


def _persist_with_retry(conversation, role, content, user_id=None, metadata=None):
    """Persist a message, retrying once after rollback.

    The finally-block persist after a long stream can hit a pooled connection
    that Neon closed while idle; rollback discards it and the retry uses a
    fresh connection instead of losing the assistant reply.
    """
    try:
        return _persist_message(conversation, role, content, user_id=user_id, metadata=metadata)
    except Exception:
        db.session.rollback()
        return _persist_message(conversation, role, content, user_id=user_id, metadata=metadata)


def _build_ai_request(actor, conversation, query, correlation_id):
    history = chat_repo.history(conversation.id, limit=20)
    return AIChatRequest(
        user_id=str(actor.id),
        role=actor.role.value if isinstance(actor.role, UserRole) else str(actor.role),
        department=actor.department,
        conversation_id=str(conversation.id),
        query=query,
        history=[HistoryItem(role=m.role.value, content=m.content) for m in history],
        authorized_document_scopes=document_service.authorized_scopes(actor),
        correlation_id=correlation_id)


def _maybe_create_approval(actor, conversation, suggested, correlation_id, ip=None):
    if not suggested or not getattr(suggested, "action", None):
        return None
    try:
        return approval_service.create_internal(
            requester_id=actor.id, action=suggested.action,
            arguments=suggested.arguments or {}, risk_level=suggested.risk_level or "MEDIUM",
            conversation_id=conversation.id, ip=ip, correlation_id=correlation_id)
    except Exception:
        logger.exception("failed to create approval for suggested action")
        return None


def send_message(actor, conversation_id, content, correlation_id, ip=None):
    ensure_permission(actor, "chat:create")
    conv = get_conversation(actor, conversation_id, for_message=True)
    user_msg = _persist_message(conv, MessageRole.USER, content, user_id=actor.id,
                                metadata={"correlation_id": correlation_id})
    # Transaction committed above — safe to wait on the AI engine now.
    ai_req = _build_ai_request(actor, conv, content, correlation_id)
    db.session.commit()  # release connection during the AI wait (idle-in-transaction timeout)
    try:
        from app.integrations.ai_engine.client import get_ai_client
        ai_resp = get_ai_client().chat(ai_req)
    except AIClientError as exc:
        audit_service.record(actor.id, "CHAT_AI_FAILED", "conversation", conv.id,
                             {"correlation_id": correlation_id, "error_type": type(exc).__name__}, ip, commit=True)
        raise AIServiceError("AI service is unavailable or returned an error. Your message was saved.")
    assistant_msg = _persist_with_retry(
        conv, MessageRole.ASSISTANT, ai_resp.content or "",
        metadata={"correlation_id": correlation_id,
                  "citations": ai_resp.citations or [], "model": ai_resp.model})
    approval = _maybe_create_approval(actor, conv, ai_resp.suggested_action, correlation_id, ip)
    audit_service.record(actor.id, "CHAT_COMPLETED", "conversation", conv.id,
                         {"correlation_id": correlation_id,
                          "approval_created": bool(approval)}, ip, commit=True)
    db.session.refresh(conv)
    return user_msg, assistant_msg, approval


def stream_message(actor, conversation_id, query, correlation_id, ip=None):
    """SSE generator. Persists user msg first; accumulates tokens; persists the
    completed (or partial, on client disconnect) assistant message at the end."""
    ensure_permission(actor, "chat:create")
    conv = get_conversation(actor, conversation_id, for_message=True)
    user_msg = _persist_message(conv, MessageRole.USER, query, user_id=actor.id,
                                metadata={"correlation_id": correlation_id, "stream": True})
    yield _sse({"type": "user_message", "id": str(user_msg.id), "correlation_id": correlation_id})
    ai_req = _build_ai_request(actor, conv, query, correlation_id)
    db.session.commit()  # end the history-read transaction before the long AI wait;
    # an idle-in-transaction connection gets killed by Neon mid-stream
    chunks, done, errored, cancelled = [], False, False, False
    suggested = None
    citations = []
    model = None
    error_detail = None
    try:
        from app.integrations.ai_engine.client import get_ai_client
        for event in get_ai_client().stream_chat(ai_req):
            etype = event.get("type")
            if etype in ("token", "delta", "content"):
                text = event.get("content") or event.get("text") or event.get("delta") or ""
                if text:
                    chunks.append(text)
                yield _sse(event)
            elif etype == "done":
                done = True
                suggested = event.get("suggested_action")
                citations = event.get("citations") or []
                model = event.get("model")
                yield _sse(event)
                break
            elif etype == "error":
                errored = True
                detail = event.get("error") or event.get("status")
                error_detail = str(detail) if detail else None
                yield _sse({"type": "error", "message": _stream_error_message(error_detail)})
                break
            else:
                yield _sse(event)
    except GeneratorExit:
        cancelled = True
        raise
    finally:
        content = "".join(chunks)
        if content or done or cancelled or errored:
            try:
                if errored and not content:
                    content = ("The AI service took too long to respond, so this reply was "
                               "interrupted. Please try again.")
                meta = {"correlation_id": correlation_id, "stream": True, "cancelled": cancelled,
                        "complete": done, "error": errored, "citations": citations, "model": model}
                msg = _persist_with_retry(conv, MessageRole.ASSISTANT, content, metadata=meta)
                if suggested and isinstance(suggested, dict):
                    from types import SimpleNamespace
                    _maybe_create_approval(actor, conv, SimpleNamespace(
                        action=suggested.get("action"), arguments=suggested.get("arguments") or {},
                        risk_level=suggested.get("risk_level", "MEDIUM")), correlation_id, ip)
                audit_service.record(actor.id, "CHAT_STREAM_COMPLETED", "conversation", conv.id,
                                     {"correlation_id": correlation_id, "cancelled": cancelled,
                                      "complete": done, "error": errored,
                                      "error_detail": error_detail}, ip, commit=True)
            except Exception:
                logger.exception("failed to persist streamed assistant message")
                db.session.rollback()


def _stream_error_message(detail):
    if detail == "timeout":
        return "The AI service took too long to respond (timeout). Please try again."
    if detail:
        return f"AI service error during streaming ({detail}). Please try again."
    return "AI service error during streaming. Please try again."


def _sse(event: dict) -> bytes:
    return f"data: {json.dumps(event)}\n\n".encode()


def create_feedback(actor, conversation_id, message_id, data, ip=None):
    conv = get_conversation(actor, conversation_id, for_message=True)
    msg = db.session.get(Message, message_id)
    if msg is None or msg.conversation_id != conv.id:
        raise NotFoundError("Message not found in this conversation")
    existing = chat_repo.feedback_for(message_id, actor.id)
    if existing:
        existing.rating = data.rating
        existing.comment = data.comment
        feedback = existing
    else:
        feedback = Feedback(message_id=message_id, user_id=actor.id, rating=data.rating, comment=data.comment)
        db.session.add(feedback)
    audit_service.record(actor.id, "FEEDBACK_CREATED", "message", message_id, {"rating": data.rating}, ip)
    db.session.commit()
    db.session.refresh(feedback)
    return feedback
