"""Conversation, Message and Feedback models."""
import uuid
from typing import Optional

from sqlalchemy import ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.extensions import db
from app.models.base import JSONBType, TSAMixin, ConversationStatus, MessageRole, enum_col, uuid_pk


class Conversation(TSAMixin, db.Model):
    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False, default="New conversation")
    status: Mapped[ConversationStatus] = enum_col(ConversationStatus, default=ConversationStatus.ACTIVE, nullable=False)

    user = relationship("User", back_populates="conversations")
    messages = relationship("Message", back_populates="conversation", cascade="all, delete-orphan",
                            order_by="Message.created_at")

    __table_args__ = (Index("ix_conversations_user_updated", "user_id", "updated_at"),)


class Message(TSAMixin, db.Model):
    __tablename__ = "messages"

    id: Mapped[uuid.UUID] = uuid_pk()
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True,
        comment="Set for USER messages; assistant messages have no human author")
    role: Mapped[MessageRole] = enum_col(MessageRole, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    message_metadata: Mapped[dict] = mapped_column("metadata", JSONBType, default=dict, nullable=False)

    conversation = relationship("Conversation", back_populates="messages")
    user = relationship("User", back_populates="messages")
    feedback = relationship("Feedback", back_populates="message", cascade="all, delete-orphan")

    __table_args__ = (Index("ix_messages_conv_created", "conversation_id", "created_at"),)


class Feedback(TSAMixin, db.Model):
    __tablename__ = "feedback"

    id: Mapped[uuid.UUID] = uuid_pk()
    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)  # 1..5, validated in schema/service
    comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    message = relationship("Message", back_populates="feedback")
    user = relationship("User", back_populates="feedback")

    __table_args__ = (Index("ix_feedback_message_user", "message_id", "user_id", unique=True),)
