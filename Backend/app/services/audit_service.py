"""Audit logging. Callers must pass only safe metadata — never passwords,
tokens, prompts or document content."""
import uuid

from app.extensions import db
from app.models.audit import AuditLog


def record(actor_id=None, event_type="", resource_type=None, resource_id=None,
           metadata=None, ip_address=None, commit=False):
    if isinstance(actor_id, str):
        try:
            actor_id = uuid.UUID(actor_id)
        except ValueError:
            actor_id = None
    if isinstance(resource_id, uuid.UUID):
        resource_id = str(resource_id)
    entry = AuditLog(actor_id=actor_id, event_type=event_type, resource_type=resource_type,
                     resource_id=resource_id, audit_metadata=metadata or {}, ip_address=ip_address)
    db.session.add(entry)
    if commit:
        db.session.commit()
    return entry
