"""Data-access layer. Services own authorization/business rules; repos only query."""
import uuid

from sqlalchemy import func, select

from app.extensions import db
from app.models.approval import ActionLog, Approval
from app.models.audit import AuditLog
from app.models.chat import Conversation, Feedback, Message
from app.models.document import Document, DocumentPermission
from app.models.ticket import Ticket
from app.models.user import User


class BaseRepository:
    model = None

    def get(self, obj_id):
        if obj_id is None:
            return None
        if isinstance(obj_id, str):
            try:
                obj_id = uuid.UUID(obj_id)
            except ValueError:
                return None
        return db.session.get(self.model, obj_id)

    def add(self, obj, commit=True):
        db.session.add(obj)
        if commit:
            db.session.commit()
        return obj

    def paginate(self, stmt, page=1, per_page=20):
        total = db.session.scalar(select(func.count()).select_from(stmt.subquery())) or 0
        items = db.session.scalars(stmt.limit(per_page).offset((page - 1) * per_page)).all()
        return list(items), int(total)


class UserRepository(BaseRepository):
    model = User

    def by_email(self, email):
        return db.session.scalar(select(User).where(User.email == email))

    def list(self, page=1, per_page=20):
        return self.paginate(select(User).order_by(User.created_at.desc()), page, per_page)

    def count_admins(self, active_only=True):
        stmt = select(func.count()).select_from(User).where(User.role == "ADMIN")
        if active_only:
            stmt = stmt.where(User.is_active.is_(True))
        return db.session.scalar(stmt) or 0


class ChatRepository(BaseRepository):
    model = Conversation

    def list_for_user(self, user_id, page=1, per_page=20, all_users=False):
        stmt = select(Conversation)
        if not all_users:
            stmt = stmt.where(Conversation.user_id == user_id)
        return self.paginate(stmt.order_by(Conversation.updated_at.desc()), page, per_page)

    def messages(self, conversation_id, page=1, per_page=50):
        stmt = select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at)
        return self.paginate(stmt, page, per_page)

    def history(self, conversation_id, limit=20):
        stmt = (select(Message).where(Message.conversation_id == conversation_id)
                .order_by(Message.created_at.desc()).limit(limit))
        rows = list(db.session.scalars(stmt).all())
        return list(reversed(rows))

    def feedback_for(self, message_id, user_id):
        return db.session.scalar(select(Feedback).where(Feedback.message_id == message_id, Feedback.user_id == user_id))


class DocumentRepository(BaseRepository):
    model = Document

    def permissions_for(self, document_id):
        return list(db.session.scalars(select(DocumentPermission).where(DocumentPermission.document_id == document_id)).all())


class TicketRepository(BaseRepository):
    model = Ticket

    def count(self):
        return db.session.scalar(select(func.count()).select_from(Ticket)) or 0


class ApprovalRepository(BaseRepository):
    model = Approval

    def list(self, user_id=None, all_users=False, page=1, per_page=20, status=None):
        stmt = select(Approval)
        if not all_users:
            stmt = stmt.where(Approval.user_id == user_id)
        if status:
            stmt = stmt.where(Approval.status == status)
        return self.paginate(stmt.order_by(Approval.created_at.desc()), page, per_page)


class AuditRepository(BaseRepository):
    model = AuditLog

    def list(self, page=1, per_page=20, actor_id=None, event_type=None):
        stmt = select(AuditLog)
        if actor_id:
            stmt = stmt.where(AuditLog.actor_id == actor_id)
        if event_type:
            stmt = stmt.where(AuditLog.event_type == event_type)
        return self.paginate(stmt.order_by(AuditLog.created_at.desc()), page, per_page)


class ActionLogRepository(BaseRepository):
    model = ActionLog


user_repo = UserRepository()
chat_repo = ChatRepository()
document_repo = DocumentRepository()
ticket_repo = TicketRepository()
approval_repo = ApprovalRepository()
audit_repo = AuditRepository()
action_log_repo = ActionLogRepository()
