"""Structured contracts between Flask backend and the internal AI engine service.

The backend passes ONLY authenticated context it derived itself (user_id, role,
department, authorized document scopes). The engine may *suggest* actions;
approval/execution decisions are made and validated by this backend.
"""
from typing import Any, Optional

from pydantic import BaseModel, Field


class HistoryItem(BaseModel):
    role: str
    content: str


class AISuggestedAction(BaseModel):
    action: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    risk_level: str = "MEDIUM"


class AIChatRequest(BaseModel):
    user_id: str
    role: str
    department: Optional[str] = None
    conversation_id: Optional[str] = None
    query: str
    history: list[HistoryItem] = Field(default_factory=list)
    authorized_document_scopes: list[str] = Field(default_factory=list)
    correlation_id: str
    answer_only: bool = False  # post-approval re-ask: answer the question, never escalate


class AIChatResponse(BaseModel):
    content: str = ""
    suggested_action: Optional[AISuggestedAction] = None
    citations: list[dict[str, Any]] = Field(default_factory=list)
    model: Optional[str] = None


class AIActionExecutionRequest(BaseModel):
    action: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    requester_user_id: str
    approver_user_id: str
    approval_id: str
    correlation_id: str


class AIActionExecutionResponse(BaseModel):
    success: bool
    detail: Optional[str] = None
    result: dict[str, Any] = Field(default_factory=dict)


class AIDocumentIngestResponse(BaseModel):
    ai_document_id: str
    status: str = "PROCESSING"


class AIHealthResponse(BaseModel):
    status: str = "ok"
    version: Optional[str] = None
