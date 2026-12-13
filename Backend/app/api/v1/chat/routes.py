"""Chat routes: conversations, messages, SSE streaming, feedback."""
from flask import Blueprint, Response, g, jsonify, request, stream_with_context
from flask_jwt_extended import jwt_required

from app.core.exceptions import ValidationError
from app.core.security import get_client_ip, load_current_user
from app.schemas import (
    ChatMessageResponse, ConversationCreateRequest, ConversationOut,
    FeedbackCreateRequest, FeedbackOut, MessageCreateRequest, MessageOut,
)
from app.services import chat_service
from app.utils import page_envelope, parse_body, parse_pagination

bp = Blueprint("chat", __name__, url_prefix="/api/v1/chat")


def _dump(schema, obj):
    return schema.model_validate(obj).model_dump(mode="json", by_alias=True)


@bp.post("/conversations")
@jwt_required()
def create_conversation():
    actor = load_current_user()
    data = parse_body(ConversationCreateRequest)
    conv = chat_service.create_conversation(actor, data, ip=get_client_ip())
    return jsonify(_dump(ConversationOut, conv)), 201


@bp.get("/conversations")
@jwt_required()
def list_conversations():
    actor = load_current_user()
    params = parse_pagination()
    items, total = chat_service.list_conversations(actor, params.page, params.per_page)
    return jsonify(page_envelope([_dump(ConversationOut, c) for c in items], total, params))


@bp.get("/conversations/<uuid:conversation_id>")
@jwt_required()
def get_conversation(conversation_id):
    actor = load_current_user()
    conv = chat_service.get_conversation(actor, conversation_id)
    return jsonify(_dump(ConversationOut, conv))


@bp.delete("/conversations/<uuid:conversation_id>")
@jwt_required()
def delete_conversation(conversation_id):
    actor = load_current_user()
    chat_service.delete_conversation(actor, conversation_id, ip=get_client_ip())
    return jsonify({"deleted": True, "correlation_id": getattr(g, "correlation_id", None)})


@bp.post("/conversations/<uuid:conversation_id>/messages")
@jwt_required()
def send_message(conversation_id):
    actor = load_current_user()
    data = parse_body(MessageCreateRequest)
    user_msg, assistant_msg, approval = chat_service.send_message(
        actor, conversation_id, data.content, getattr(g, "correlation_id", None), ip=get_client_ip())
    payload = ChatMessageResponse(
        user_message=MessageOut.model_validate(user_msg),
        assistant_message=MessageOut.model_validate(assistant_msg) if assistant_msg else None,
        approval_id=approval.id if approval else None,
        correlation_id=getattr(g, "correlation_id", None))
    return jsonify(payload.model_dump(mode="json", by_alias=True)), 201


@bp.get("/conversations/<uuid:conversation_id>/messages")
@jwt_required()
def list_messages(conversation_id):
    actor = load_current_user()
    params = parse_pagination()
    items, total = chat_service.list_messages(actor, conversation_id, params.page, params.per_page)
    return jsonify(page_envelope([_dump(MessageOut, m) for m in items], total, params))


@bp.get("/conversations/<uuid:conversation_id>/stream")
@jwt_required()
def stream_message(conversation_id):
    """SSE stream. Use fetch() with Authorization header (EventSource cannot
    set headers); the GET carries the prompt as ?query= per API contract."""
    actor = load_current_user()
    query = (request.args.get("query") or "").strip()
    if not query:
        raise ValidationError("Query parameter 'query' is required for streaming")
    gen = stream_with_context(chat_service.stream_message(
        actor, conversation_id, query, getattr(g, "correlation_id", None), ip=get_client_ip()))
    return Response(gen, mimetype="text/event-stream", headers={
        "Cache-Control": "no-cache", "X-Accel-Buffering": "no",
        "Connection": "keep-alive", "X-Correlation-ID": getattr(g, "correlation_id", "")})


@bp.post("/conversations/<uuid:conversation_id>/messages/<uuid:message_id>/feedback")
@jwt_required()
def create_feedback(conversation_id, message_id):
    actor = load_current_user()
    data = parse_body(FeedbackCreateRequest)
    fb = chat_service.create_feedback(actor, conversation_id, message_id, data, ip=get_client_ip())
    return jsonify(_dump(FeedbackOut, fb)), 201
