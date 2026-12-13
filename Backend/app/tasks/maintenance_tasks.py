"""Scheduled maintenance: approval expiry + expired token cleanup (idempotent)."""
import logging
from datetime import datetime, timezone

from celery import shared_task
from sqlalchemy import delete, select

logger = logging.getLogger(__name__)


@shared_task(name="app.tasks.maintenance_tasks.expire_stale_approvals")
def expire_stale_approvals():
    from app.extensions import db
    from app.models.approval import Approval
    from app.models.base import ApprovalStatus

    now = datetime.now(timezone.utc)
    rows = db.session.scalars(select(Approval).where(
        Approval.status == ApprovalStatus.PENDING,
        Approval.expires_at.is_not(None), Approval.expires_at < now)).all()
    for row in rows:
        row.status = ApprovalStatus.EXPIRED
    db.session.commit()
    return {"expired": len(rows)}


@shared_task(name="app.tasks.maintenance_tasks.cleanup_expired_tokens")
def cleanup_expired_tokens():
    from app.extensions import db
    from app.models.user import RefreshToken, TokenBlocklist

    now = datetime.now(timezone.utc)
    r1 = db.session.execute(delete(RefreshToken).where(RefreshToken.expires_at < now))
    r2 = db.session.execute(delete(TokenBlocklist).where(TokenBlocklist.expires_at < now))
    db.session.commit()
    return {"refresh_deleted": r1.rowcount or 0, "blocklist_deleted": r2.rowcount or 0}
