"""Approval workflow service.

Rules (enforced here, server-side, regardless of client/AI input):
- AI engine can only *create a PENDING request*; it can never approve.
- Approver must hold approvals:approve, must not be the requester.
- Payload is hash-frozen at creation and re-verified before execution.
- Permissions of approver AND requester are revalidated at decision time.
- Claim is an atomic conditional UPDATE: duplicate/concurrent decisions lose.
- Expired PENDING approvals transition to EXPIRED and cannot be decided.
"""
import hashlib
import json
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from flask import current_app
from sqlalchemy import update

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError, AIServiceError, ValidationError
from app.core.permissions import ensure_permission
from app.extensions import db
from app.integrations.ai_engine.exceptions import AIClientError
from app.integrations.ai_engine.schemas import AIActionExecutionRequest
from app.models.approval import ActionLog, Approval
from app.models.base import ApprovalRisk, ApprovalStatus, TicketPriority, TicketStatus
from app.models.ticket import Ticket
from app.models.user import User
from app.repositories import approval_repo
from app.services import audit_service

logger = logging.getLogger(__name__)


def payload_hash(user_id, action, arguments, risk_level) -> str:
    canonical = json.dumps({"user_id": str(user_id), "action": action, "arguments": arguments,
                            "risk_level": risk_level}, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode()).hexdigest()


def create_internal(requester_id, action, arguments, risk_level="MEDIUM",
                    ticket_id=None, conversation_id=None, ip=None, correlation_id=None):
    """Create a PENDING approval for an action. Called by backend flows
    (chat suggested actions, ticket escalations) — never by public routes."""
    try:
        risk = ApprovalRisk(str(risk_level).upper())
    except ValueError:
        risk = ApprovalRisk.MEDIUM
    ttl = int(current_app.config.get("APPROVAL_TTL_HOURS", 24))
    approval = Approval(
        user_id=requester_id, requested_action=action, action_arguments=dict(arguments or {}),
        payload_hash=payload_hash(requester_id, action, arguments or {}, risk.value),
        risk_level=risk, status=ApprovalStatus.PENDING, ticket_id=ticket_id,
        conversation_id=conversation_id,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=ttl))
    db.session.add(approval)
    db.session.flush()
    audit_service.record(requester_id, "APPROVAL_REQUESTED", "approval", approval.id,
                         {"action": action, "risk_level": risk.value, "correlation_id": correlation_id}, ip)
    db.session.commit()
    db.session.refresh(approval)
    return approval


def get_or_404(approval_id):
    approval = approval_repo.get(approval_id)
    if approval is None:
        raise NotFoundError("Approval not found")
    return approval


def _authorize_read(actor, approval):
    if approval.user_id == actor.id or approval.approved_by == actor.id:
        return
    ensure_permission(actor, "approvals:read_all")


def list_approvals(actor, page, per_page, status=None):
    all_users = _can_read_all(actor)
    normalized_status = None
    if status:
        status_value = status.value if isinstance(status, ApprovalStatus) else str(status)
        try:
            normalized_status = ApprovalStatus(status_value.upper())
        except ValueError:
            raise ValidationError(f"Invalid approval status: {status}")
    return approval_repo.list(user_id=actor.id, all_users=all_users, page=page, per_page=per_page, status=normalized_status)


def _can_read_all(actor):
    from app.core.permissions import has_permission
    return has_permission(actor, "approvals:read_all")


def get_approval(actor, approval_id):
    approval = get_or_404(approval_id)
    _authorize_read(actor, approval)
    return approval


def _expire_if_stale(approval):
    if approval.status == ApprovalStatus.PENDING and approval.expires_at is not None:
        exp = approval.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            approval.status = ApprovalStatus.EXPIRED
            db.session.commit()
            raise ConflictError("Approval has expired")


def _verify_integrity(approval):
    expected = payload_hash(approval.user_id, approval.requested_action,
                            approval.action_arguments or {}, approval.risk_level.value
                            if isinstance(approval.risk_level, ApprovalRisk) else str(approval.risk_level))
    if expected != approval.payload_hash:
        raise ConflictError("Approval payload integrity check failed; refusing to act")


def _pre_decision_checks(actor, approval, ip):
    ensure_permission(actor, "approvals:approve")
    if approval.user_id == actor.id:
        raise ForbiddenError("You cannot approve your own request", details={"reason": "self_approval_forbidden"})
    _expire_if_stale(approval)
    if approval.status != ApprovalStatus.PENDING:
        raise ConflictError(f"Approval is not pending (status={approval.status.value})")
    _verify_integrity(approval)
    requester = db.session.get(User, approval.user_id)
    if requester is None or not requester.is_active:
        raise ForbiddenError("Original requester is no longer active; revalidation failed")


def _claim(approval, actor, new_status, reason):
    """Atomic conditional transition — exactly one decider wins."""
    result = db.session.execute(
        update(Approval).where(Approval.id == approval.id, Approval.status == ApprovalStatus.PENDING)
        .values(status=new_status, approved_by=actor.id,
                decided_at=datetime.now(timezone.utc), decision_reason=reason))
    db.session.commit()
    if result.rowcount != 1:
        raise ConflictError("Approval was already decided by another actor")
    db.session.refresh(approval)
    return approval


def _create_escalation_ticket(approval):
    arguments = approval.action_arguments or {}
    title = str(arguments.get("title") or "Chat escalation").strip()[:255] or "Chat escalation"
    description = str(
        arguments.get("description")
        or arguments.get("title")
        or f"Ticket created from approved chat escalation {approval.id}."
    ).strip()[:8000]
    try:
        priority = TicketPriority(str(arguments.get("priority") or "MEDIUM").upper())
    except ValueError:
        priority = TicketPriority.MEDIUM
    ticket = Ticket(
        ticket_number=f"TKT-{datetime.now(timezone.utc).year}-{secrets.token_hex(4).upper()}",
        title=title,
        description=description,
        priority=priority,
        status=TicketStatus.OPEN,
        created_by=approval.user_id,
    )
    db.session.add(ticket)
    db.session.flush()
    return ticket


def reject(actor, approval_id, reason=None, ip=None):
    approval = get_or_404(approval_id)
    _pre_decision_checks(actor, approval, ip)
    approval = _claim(approval, actor, ApprovalStatus.REJECTED, reason)
    audit_service.record(actor.id, "APPROVAL_REJECTED", "approval", approval.id,
                         {"requested_by": str(approval.user_id)}, ip, commit=True)
    return approval


def approve_and_execute(actor, approval_id, ip=None, correlation_id=None):
    approval = get_or_404(approval_id)
    _pre_decision_checks(actor, approval, ip)
    # Claim as APPROVED first (prevents duplicate execution), then execute.
    approval = _claim(approval, actor, ApprovalStatus.APPROVED, None)
    audit_service.record(actor.id, "APPROVAL_APPROVED", "approval", approval.id,
                         {"action": approval.requested_action}, ip, commit=True)
    # Revalidate permissions immediately before execution (defense in depth).
    ensure_permission(actor, "approvals:approve")
    _verify_integrity(approval)
    action_log = ActionLog(user_id=approval.user_id, action_type=approval.requested_action,
                           action_status="PENDING", approval_id=approval.id,
                           input_metadata={"arguments_keys": sorted((approval.action_arguments or {}).keys())})
    db.session.add(action_log)
    db.session.commit()
    try:
        from app.integrations.ai_engine.client import get_ai_client
        ai = get_ai_client()
        result = ai.execute_action(AIActionExecutionRequest(
            action=approval.requested_action, arguments=approval.action_arguments or {},
            requester_user_id=str(approval.user_id), approver_user_id=str(actor.id),
            approval_id=str(approval.id), correlation_id=correlation_id or f"approval-{approval.id}"))
    except AIClientError as exc:
        approval.status = ApprovalStatus.FAILED
        action_log.action_status = "FAILED"
        action_log.output_metadata = {"error": "ai_service_error"}
        db.session.commit()
        audit_service.record(actor.id, "APPROVAL_EXECUTION_FAILED", "approval", approval.id,
                             {"error_type": type(exc).__name__}, ip, commit=True)
        raise AIServiceError("Approved action execution failed at the AI service")
    if not result.success:
        approval.status = ApprovalStatus.FAILED
        action_log.action_status = "FAILED"
        action_log.output_metadata = {"detail": result.detail or "execution_rejected"}
        db.session.commit()
        raise AIServiceError(result.detail or "Approved action execution was rejected by the AI service")
    approval.status = ApprovalStatus.EXECUTED
    created_ticket = None
    if approval.requested_action == "create_ticket":
        created_ticket = _create_escalation_ticket(approval)
        approval.ticket_id = created_ticket.id
    action_log.action_status = "SUCCEEDED"
    action_log.output_metadata = {"detail": result.detail}
    if created_ticket is not None:
        action_log.output_metadata["ticket_id"] = str(created_ticket.id)
        action_log.output_metadata["ticket_number"] = created_ticket.ticket_number
    db.session.commit()
    db.session.refresh(approval)
    if created_ticket is not None:
        audit_service.record(actor.id, "TICKET_CREATED", "ticket", created_ticket.id,
                             {"approval_id": str(approval.id), "ticket_number": created_ticket.ticket_number}, ip, commit=True)
    audit_service.record(actor.id, "APPROVAL_EXECUTED", "approval", approval.id,
                         {"action": approval.requested_action}, ip, commit=True)
    if approval.conversation_id is not None:
        # Close the chat loop: answer the requester's original question in
        # the same conversation (previously execution only created the
        # ticket silently, so the question was never answered), and confirm
        # what was executed.
        from app.models.base import MessageRole
        from app.models.chat import Conversation, Message

        if created_ticket is not None:
            content = (f"Approved — support ticket {created_ticket.ticket_number} "
                       f"has been created and the IT team will pick it up.")
            meta = {"approval_id": str(approval.id), "ticket_number": created_ticket.ticket_number}
        else:
            content = f"Approved — your request ({approval.requested_action}) has been executed."
            meta = {"approval_id": str(approval.id)}

        try:
            from app.services import chat_service

            requester = db.session.get(User, approval.user_id)
            conversation = db.session.get(Conversation, approval.conversation_id)
            trigger = (Message.query
                       .filter(Message.conversation_id == approval.conversation_id,
                               Message.role == MessageRole.USER,
                               Message.created_at <= approval.created_at)
                       .order_by(Message.created_at.desc()).first())
            if trigger is None:
                trigger = (Message.query
                           .filter(Message.conversation_id == approval.conversation_id,
                                   Message.role == MessageRole.USER)
                           .order_by(Message.created_at.desc()).first())
            if requester is not None and conversation is not None and trigger is not None:
                ai_req = chat_service._build_ai_request(
                    requester, conversation, trigger.content,
                    correlation_id=f"approval-answer-{approval.id}")
                ai_req.answer_only = True
                from app.integrations.ai_engine.client import get_ai_client

                answer = get_ai_client().chat(ai_req)
                if answer.content:
                    content = answer.content
                    meta["citations"] = answer.citations or []
                    meta["model"] = answer.model
                    if created_ticket is not None:
                        content += (f"\n\n---\n🎫 Support ticket {created_ticket.ticket_number} "
                                    f"has been created from your request and the IT team will pick it up.")
        except Exception:
            logger.warning("post-approval answer generation failed for approval %s; "
                           "falling back to confirmation message", approval.id, exc_info=True)

        db.session.add(Message(conversation_id=approval.conversation_id, role=MessageRole.ASSISTANT,
                               content=content, message_metadata=meta))
        db.session.commit()
    return approval


def expire_stale():
    now = datetime.now(timezone.utc)
    rows = db.session.query(Approval).filter(
        Approval.status == ApprovalStatus.PENDING, Approval.expires_at.is_not(None),
        Approval.expires_at < now).all()
    for row in rows:
        row.status = ApprovalStatus.EXPIRED
    db.session.commit()
    return len(rows)
