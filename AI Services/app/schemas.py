"""Schemas. Chat/action/document shapes match Backend/app/integrations/ai_engine/schemas.py
(field-for-field, extras ignored by the Backend's pydantic models)."""
from typing import Any, Optional

from pydantic import BaseModel, Field


class HistoryItem(BaseModel):
    role: str
    content: str


class SuggestedAction(BaseModel):
    action: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    risk_level: str = "MEDIUM"


class ChatRequest(BaseModel):
    user_id: str
    role: str
    department: Optional[str] = None
    conversation_id: Optional[str] = None
    query: str
    history: list[HistoryItem] = Field(default_factory=list)
    authorized_document_scopes: list[str] = Field(default_factory=list)
    correlation_id: str = ""
    answer_only: bool = False  # backend post-approval re-ask: answer, never escalate/interrupt


class ChatResponse(BaseModel):
    content: str = ""
    suggested_action: Optional[SuggestedAction] = None
    citations: list[dict[str, Any]] = Field(default_factory=list)
    model: Optional[str] = None
    # Extra fields (ignored by Backend, useful for the spec's internal API):
    intent: Optional[str] = None
    agent_status: str = "COMPLETED"
    requires_approval: bool = False
    confidence_score: Optional[float] = None  # uncalibrated scores are never invented


class ActionExecuteRequest(BaseModel):
    action: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    requester_user_id: str
    approver_user_id: str
    approval_id: str
    correlation_id: str = ""


class ActionExecuteResponse(BaseModel):
    success: bool
    detail: Optional[str] = None
    result: dict[str, Any] = Field(default_factory=dict)


class IngestResponse(BaseModel):
    ai_document_id: str
    status: str = "READY"


class AgentRunRequest(BaseModel):
    user_id: str = "system"
    role: str = "EMPLOYEE"
    department: Optional[str] = None
    conversation_id: Optional[str] = None
    query: str = ""
    history: list[HistoryItem] = Field(default_factory=list)
    authorized_document_scopes: list[str] = Field(default_factory=list)
    correlation_id: str = ""
    thread_id: Optional[str] = None
