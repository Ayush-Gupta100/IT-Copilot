"""Admin analytics / audit / agent metrics (ADMIN only, enforced here)."""
from sqlalchemy import func, select

from app.core.permissions import ensure_permission
from app.extensions import db
from app.models.approval import ActionLog, Approval
from app.models.chat import Conversation, Message
from app.models.document import Document
from app.models.ticket import Ticket
from app.models.user import User
from app.repositories import audit_repo


def _group_counts(model, column):
    rows = db.session.execute(select(column, func.count()).group_by(column)).all()
    return {str(k.value if hasattr(k, "value") else k): v for k, v in rows}


def analytics(actor):
    ensure_permission(actor, "admin:analytics")
    return {
        "users_by_role": _group_counts(User, User.role),
        "active_users": db.session.scalar(select(func.count()).select_from(User).where(User.is_active.is_(True))),
        "conversations_total": db.session.scalar(select(func.count()).select_from(Conversation)),
        "messages_total": db.session.scalar(select(func.count()).select_from(Message)),
        "tickets_by_status": _group_counts(Ticket, Ticket.status),
        "tickets_by_priority": _group_counts(Ticket, Ticket.priority),
        "documents_by_status": _group_counts(Document, Document.processing_status),
        "approvals_by_status": _group_counts(Approval, Approval.status),
        "pending_approvals": db.session.scalar(
            select(func.count()).select_from(Approval).where(Approval.status == "PENDING")),
    }


def audit_logs(actor, page, per_page, actor_id=None, event_type=None):
    ensure_permission(actor, "admin:audit")
    return audit_repo.list(page, per_page, actor_id=actor_id, event_type=event_type)


def agent_metrics(actor):
    ensure_permission(actor, "admin:metrics")
    metrics = {
        "actions_by_status": _group_counts(ActionLog, ActionLog.action_status),
        "actions_by_type": _group_counts(ActionLog, ActionLog.action_type),
        "approvals_by_status": _group_counts(Approval, Approval.status),
        "approvals_by_risk": _group_counts(Approval, Approval.risk_level),
    }
    # Best-effort AI health: report DOWN rather than failing the endpoint.
    try:
        from app.integrations.ai_engine.client import get_ai_client
        health = get_ai_client().health()
        metrics["ai_engine"] = {"status": health.status, "version": health.version}
    except Exception:
        metrics["ai_engine"] = {"status": "unreachable"}
    return metrics
