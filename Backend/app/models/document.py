"""Document metadata and per-role document permissions."""
import uuid
from typing import Optional

from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import TSAMixin, DocumentClassification, DocumentProcessingStatus, PermissionLevel, enum_col, uuid_pk


class Document(TSAMixin, db.Model):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = uuid_pk()
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(1024), nullable=False)
    uploaded_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    department: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)
    classification: Mapped[DocumentClassification] = enum_col(
        DocumentClassification, default=DocumentClassification.INTERNAL, nullable=False, index=True)
    processing_status: Mapped[DocumentProcessingStatus] = enum_col(
        DocumentProcessingStatus, default=DocumentProcessingStatus.PENDING, nullable=False, index=True)
    ai_document_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)

    uploader = relationship("User")
    permissions = relationship("DocumentPermission", back_populates="document", cascade="all, delete-orphan")

    __table_args__ = (Index("ix_documents_dept_status", "department", "processing_status"),)


class DocumentPermission(db.Model):
    __tablename__ = "document_permissions"

    id: Mapped[uuid.UUID] = uuid_pk()
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False)  # UserRole value or "*" for department-wide
    permission: Mapped[PermissionLevel] = enum_col(PermissionLevel, default=PermissionLevel.READ, nullable=False)

    document = relationship("Document", back_populates="permissions")

    __table_args__ = (Index("ix_doc_perm_doc_role", "document_id", "role", unique=True),)
