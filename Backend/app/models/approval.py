"""Human approval workflow + action execution logs.

Approvals reference an immutable payload (hash-verified before execution).
The AI engine can only *request* an approval here; it can never approve.
"""
import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import JSONBType, TSAMixin, ApprovalRisk, ApprovalStatus, enum_col, uuid_pk


class Approval(TSAMixin, db.Model):
    __tablename__ = "approvals"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True,
                                               comment="Requester (who asked for the action)")
    requested_action: Mapped[str] = mapped_column(String(120), nullable=False)
    action_arguments: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    payload_hash: Mapped[str] = mapped_column(String(64), nullable=False,
                                              comment="SHA-256 of canonical payload; re-verified before execution")
    risk_level: Mapped[ApprovalRisk] = enum_col(ApprovalRisk, default=ApprovalRisk.MEDIUM, nullable=False)
    status: Mapped[ApprovalStatus] = enum_col(ApprovalStatus, default=ApprovalStatus.PENDING, nullable=False, index=True)
    approved_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    ticket_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("tickets.id", ondelete="SET NULL"), nullable=True, index=True)
    conversation_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("conversations.id", ondelete="SET NULL"), nullable=True)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    decision_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    requester = relationship("User", foreign_keys=[user_id])
    approver = relationship("User", foreign_keys=[approved_by])

    __table_args__ = (Index("ix_approvals_user_status", "user_id", "status"),)


class ActionLog(TSAMixin, db.Model):
    __tablename__ = "action_logs"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    action_type: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    action_status: Mapped[str] = mapped_column(String(32), nullable=False)  # SUCCEEDED | FAILED | DENIED
    input_metadata: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    output_metadata: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    approval_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("approvals.id", ondelete="SET NULL"), nullable=True)
