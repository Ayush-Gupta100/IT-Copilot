"""Pydantic request/response schemas (v2)."""
import re
import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.base import (
    ApprovalRisk, ApprovalStatus, ConversationStatus, DocumentClassification,
    DocumentProcessingStatus, MessageRole, PermissionLevel, TicketPriority,
    TicketStatus, UserRole,
)

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class OrmModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PageParams(BaseModel):
    page: int = Field(default=1, ge=1)
    per_page: int = Field(default=20, ge=1, le=100)


# ---- Auth / Users ----
class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(min_length=1, max_length=255)
    department: Optional[str] = Field(default=None, max_length=120)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("Invalid email address")
        return v

    @field_validator("password")
    @classmethod
    def _pw(cls, v):
        if not (any(c.isalpha() for c in v) and any(c.isdigit() for c in v)):
            raise ValueError("Password must contain letters and digits")
        return v


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return v.strip().lower()


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=1)


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = None


class UserOut(OrmModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: UserRole
    department: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    department: Optional[str] = Field(default=None, max_length=120)
    is_active: Optional[bool] = None


class RoleUpdateRequest(BaseModel):
    role: UserRole


# ---- Chat ----
class ConversationCreateRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)


class ConversationOut(OrmModel):
    id: uuid.UUID
    user_id: uuid.UUID
    title: str
    status: ConversationStatus
    created_at: datetime
    updated_at: datetime


class MessageCreateRequest(BaseModel):
    content: str = Field(min_length=1, max_length=8000)


class MessageOut(OrmModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: MessageRole
    content: str
    created_at: datetime
    metadata_: dict[str, Any] = Field(default_factory=dict, serialization_alias="metadata", validation_alias="message_metadata")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class ChatMessageResponse(BaseModel):
    user_message: MessageOut
    assistant_message: Optional[MessageOut] = None
    approval_id: Optional[uuid.UUID] = None
    correlation_id: Optional[str] = None


class FeedbackCreateRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=2000)


class FeedbackOut(OrmModel):
    id: uuid.UUID
    message_id: uuid.UUID
    user_id: uuid.UUID
    rating: int
    comment: Optional[str] = None
    created_at: datetime


# ---- Documents ----
class DocumentPermissionIn(BaseModel):
    role: str = Field(min_length=1, max_length=32)
    permission: PermissionLevel = PermissionLevel.READ


class DocumentOut(OrmModel):
    id: uuid.UUID
    filename: str
    storage_path: str
    uploaded_by: uuid.UUID
    department: Optional[str] = None
    classification: DocumentClassification
    processing_status: DocumentProcessingStatus
    ai_document_id: Optional[str] = None
    created_at: datetime


class DocumentStatusOut(OrmModel):
    id: uuid.UUID
    processing_status: DocumentProcessingStatus
    ai_document_id: Optional[str] = None


# ---- Tickets ----
class TicketCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1, max_length=8000)
    priority: TicketPriority = TicketPriority.MEDIUM


class TicketUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=255)
    description: Optional[str] = Field(default=None, max_length=8000)
    priority: Optional[TicketPriority] = None
    status: Optional[TicketStatus] = None


class TicketAssignRequest(BaseModel):
    assigned_to: uuid.UUID


class TicketResolveRequest(BaseModel):
    resolution_note: Optional[str] = Field(default=None, max_length=4000)


class TicketOut(OrmModel):
    id: uuid.UUID
    ticket_number: str
    title: str
    description: str
    priority: TicketPriority
    status: TicketStatus
    created_by: uuid.UUID
    assigned_to: Optional[uuid.UUID] = None
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None


# ---- Approvals ----
class ApprovalRequestCreateInternal(BaseModel):
    """Internal builder for AI-suggested actions (never accepted from public clients)."""
    requested_action: str
    action_arguments: dict[str, Any] = Field(default_factory=dict)
    risk_level: ApprovalRisk = ApprovalRisk.MEDIUM


class ApprovalDecisionRequest(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=2000)


class ApprovalOut(OrmModel):
    id: uuid.UUID
    user_id: uuid.UUID
    requested_action: str
    action_arguments: dict[str, Any] = Field(default_factory=dict)
    risk_level: ApprovalRisk
    status: ApprovalStatus
    approved_by: Optional[uuid.UUID] = None
    ticket_id: Optional[uuid.UUID] = None
    conversation_id: Optional[uuid.UUID] = None
    payload_hash: str
    expires_at: Optional[datetime] = None
    decided_at: Optional[datetime] = None
    decision_reason: Optional[str] = None
    created_at: datetime


# ---- Admin ----
class AuditLogOut(OrmModel):
    id: uuid.UUID
    actor_id: Optional[uuid.UUID] = None
    event_type: str
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    ip_address: Optional[str] = None
    created_at: datetime
    metadata_: dict[str, Any] = Field(default_factory=dict, serialization_alias="metadata", validation_alias="audit_metadata")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)
