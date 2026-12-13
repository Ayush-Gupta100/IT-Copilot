"""Shared model helpers: UUID PKs, UTC timestamps, JSONB-on-Postgres."""
import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, String, func
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Mapped, mapped_column

from app.extensions import db

JSONBType = JSON().with_variant(postgresql.JSONB, "postgresql")


def new_uuid() -> uuid.UUID:
    return uuid.uuid4()


class TSAMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=lambda: datetime.now(timezone.utc),
        nullable=False)


def uuid_pk():
    return mapped_column(primary_key=True, default=new_uuid)


class UserRole(str, enum.Enum):
    EMPLOYEE = "EMPLOYEE"
    IT_ENGINEER = "IT_ENGINEER"
    ADMIN = "ADMIN"


class ConversationStatus(str, enum.Enum):
    ACTIVE = "ACTIVE"
    ARCHIVED = "ARCHIVED"


class MessageRole(str, enum.Enum):
    USER = "USER"
    ASSISTANT = "ASSISTANT"
    SYSTEM = "SYSTEM"


class DocumentProcessingStatus(str, enum.Enum):
    PENDING = "PENDING"
    SCANNING = "SCANNING"
    UPLOADED_TO_AI = "UPLOADED_TO_AI"
    PROCESSING = "PROCESSING"
    READY = "READY"
    FAILED = "FAILED"
    REJECTED = "REJECTED"


class DocumentClassification(str, enum.Enum):
    PUBLIC = "PUBLIC"
    INTERNAL = "INTERNAL"
    CONFIDENTIAL = "CONFIDENTIAL"
    RESTRICTED = "RESTRICTED"


class PermissionLevel(str, enum.Enum):
    READ = "READ"
    WRITE = "WRITE"


class TicketPriority(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


class TicketStatus(str, enum.Enum):
    OPEN = "OPEN"
    ASSIGNED = "ASSIGNED"
    IN_PROGRESS = "IN_PROGRESS"
    PENDING_APPROVAL = "PENDING_APPROVAL"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class ApprovalStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    EXECUTED = "EXECUTED"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


class ApprovalRisk(str, enum.Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    CRITICAL = "CRITICAL"


def enum_col(enum_cls, **kw):
    return mapped_column(db.Enum(enum_cls, native_enum=False, validate_strings=True, length=32), **kw)


def str_col(length=255, **kw) -> Mapped[str]:
    return mapped_column(String(length), **kw)
