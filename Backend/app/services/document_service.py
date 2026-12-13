"""Document metadata service: secure upload, scanning hook, scoped reads,
scoped AI authorization context, deletion, ingestion coordination."""
import logging
import os
import socket
import uuid

from flask import current_app
from sqlalchemy import or_, select
from werkzeug.utils import secure_filename

from app.core.exceptions import ForbiddenError, NotFoundError, ValidationError
from app.core.permissions import ensure_permission, has_permission, has_role
from app.extensions import db
from app.models.base import (
    DocumentClassification, DocumentProcessingStatus, PermissionLevel,
)
from app.models.document import Document, DocumentPermission
from app.models.base import UserRole
from app.repositories import document_repo
from app.services import audit_service

logger = logging.getLogger(__name__)


def scan_file(path, filename):
    """Malware-scan integration point.

    Uses ClamAV INSTREAM protocol when CLAMAV_HOST is configured; otherwise
    returns "skipped" (type/size checks still applied by caller). Never
    silently treated as a pass when the scanner is configured but errors:
    scanner failures reject the upload (fail closed).
    """
    host = current_app.config.get("CLAMAV_HOST", "")
    if not host:
        return "skipped"
    port = int(current_app.config.get("CLAMAV_PORT", 3310))
    try:
        with socket.create_connection((host, port), timeout=10) as sock:
            sock.sendall(b"zINSTREAM\x00")
            with open(path, "rb") as fh:
                while True:
                    chunk = fh.read(8192)
                    if not chunk:
                        break
                    sock.sendall(len(chunk).to_bytes(4, "big") + chunk)
            sock.sendall((0).to_bytes(4, "big"))
            response = sock.recv(4096).decode(errors="ignore")
        if "FOUND" in response:
            return "infected"
        return "clean"
    except Exception as exc:
        logger.warning("malware scan unavailable (%s); rejecting upload fail-closed", type(exc).__name__)
        return "error"


def _visible_stmt(actor):
    """Documents the actor may see: PUBLIC, own uploads, same-department
    INTERNAL/CONFIDENTIAL, explicit role permissions. RESTRICTED requires
    ADMIN or an explicit permission row."""
    stmt = select(Document).distinct()
    if has_role(actor, UserRole.ADMIN):
        return stmt
    role_val = actor.role.value if isinstance(actor.role, UserRole) else str(actor.role)
    perm_docs = (select(DocumentPermission.document_id)
                 .where(DocumentPermission.role.in_([role_val, "*"]),
                        DocumentPermission.permission == PermissionLevel.READ))
    conditions = [
        Document.classification == DocumentClassification.PUBLIC,
        Document.uploaded_by == actor.id,
        Document.id.in_(perm_docs),
    ]
    if actor.department:
        conditions.append((Document.department == actor.department) &
                          (Document.classification.in_([DocumentClassification.INTERNAL,
                                                        DocumentClassification.CONFIDENTIAL])))
    return stmt.where(or_(*conditions))


def authorized_scopes(actor, limit=100):
    """Document IDs the backend authorizes for this user — passed to the AI
    engine so retrieval cannot exceed backend-granted scope."""
    rows = db.session.scalars(_visible_stmt(actor).limit(limit)).all()
    return [str(d.id) for d in rows]


def _extension(filename):
    return filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


def _enqueue_ingest(document_id):
    """Enqueue ingestion, retrying once on a fresh producer connection.

    Resolve the task from our configured app's registry: the shared_task
    proxy binds to a bare auto-created app in non-main threads (request
    handlers), losing broker/backend SSL settings for rediss:// URLs.
    Long-lived web processes can also hold a pooled kombu producer whose
    TLS connection has gone stale; retrying on a fresh producer covers that.
    """
    from app.tasks import document_tasks  # noqa: F401  (registers the shared_task)
    from app.tasks.celery_app import get_celery

    celery_app = get_celery()
    celery_app.finalize()
    task = celery_app.tasks[document_tasks.ingest_document.name]

    def _send():
        task.delay(str(document_id), correlation_id=f"ingest-{document_id}")

    try:
        _send()
    except Exception:
        try:
            celery_app.amqp.producer_pool.release()
        except Exception:
            pass
        _send()


def upload_document(actor, file_storage, department=None, classification=None,
                    permission_roles=None, ip=None):
    ensure_permission(actor, "documents:upload")
    if file_storage is None or not file_storage.filename:
        raise ValidationError("A file is required", details={"field": "file"})
    allowed = {e.lower() for e in current_app.config["ALLOWED_EXTENSIONS"]}
    ext = _extension(file_storage.filename)
    if ext not in allowed:
        raise ValidationError(f"File type '.{ext}' is not allowed",
                              details={"allowed_extensions": sorted(allowed)})
    max_len = current_app.config["MAX_CONTENT_LENGTH"]
    # Content-Length guard + stream size check after save.
    if file_storage.content_length is not None and file_storage.content_length > max_len:
        raise ValidationError("File exceeds the maximum upload size")
    safe_name = secure_filename(file_storage.filename) or "document"
    unique_name = f"{uuid.uuid4()}_{safe_name}"
    upload_dir = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(upload_dir, exist_ok=True)
    storage_path = os.path.join(upload_dir, unique_name)
    file_storage.save(storage_path)
    if os.path.getsize(storage_path) > max_len:
        os.remove(storage_path)
        raise ValidationError("File exceeds the maximum upload size")

    scan = scan_file(storage_path, safe_name)
    if scan == "infected":
        os.remove(storage_path)
        audit_service.record(actor.id, "DOCUMENT_SCAN_REJECTED", "document", None,
                             {"filename": safe_name}, ip, commit=True)
        raise ValidationError("File rejected by malware scanner")
    if scan == "error":
        os.remove(storage_path)
        raise ValidationError("Malware scanner unavailable; upload rejected fail-closed")

    try:
        classification_enum = DocumentClassification(classification) if classification else \
            (actor.department and DocumentClassification.INTERNAL) or DocumentClassification.INTERNAL
    except ValueError:
        os.remove(storage_path)
        raise ValidationError(f"Invalid classification: {classification}")
    doc = Document(filename=safe_name, storage_path=storage_path, uploaded_by=actor.id,
                   department=department or actor.department, classification=classification_enum,
                   processing_status=DocumentProcessingStatus.PENDING)
    db.session.add(doc)
    db.session.flush()
    role_val = actor.role.value if isinstance(actor.role, UserRole) else str(actor.role)
    db.session.add(DocumentPermission(document_id=doc.id, role=role_val, permission=PermissionLevel.READ))
    for r in (permission_roles or []):
        if r and r != role_val:
            db.session.add(DocumentPermission(document_id=doc.id, role=r, permission=PermissionLevel.READ))
    audit_service.record(actor.id, "DOCUMENT_UPLOADED", "document", doc.id,
                         {"filename": safe_name, "classification": classification_enum.value,
                          "department": doc.department, "scan": scan}, ip)
    db.session.commit()

    # Coordinate background ingestion (AI engine does extraction/indexing).
    try:
        _enqueue_ingest(doc.id)
    except Exception:
        logger.warning("ingest enqueue failed for document %s (stays PENDING)", doc.id, exc_info=True)
        audit_service.record(actor.id, "DOCUMENT_INGEST_ENQUEUE_FAILED", "document", doc.id, {}, ip, commit=True)
    db.session.refresh(doc)
    return doc


def get_document(actor, document_id):
    doc = db.session.scalar(_visible_stmt(actor).where(Document.id == document_id)) \
        if not has_role(actor, UserRole.ADMIN) else document_repo.get(document_id)
    if doc is None:
        raise NotFoundError("Document not found")
    return doc


def list_documents(actor, page, per_page):
    stmt = _visible_stmt(actor).order_by(Document.created_at.desc())
    return document_repo.paginate(stmt, page, per_page)


def delete_document(actor, document_id, ip=None):
    doc = document_repo.get(document_id)
    if doc is None:
        raise NotFoundError("Document not found")
    if not (has_role(actor, UserRole.ADMIN) or doc.uploaded_by == actor.id):
        raise ForbiddenError("Only the uploader or an administrator may delete this document")
    ai_id = doc.ai_document_id
    path = doc.storage_path
    db.session.delete(doc)
    audit_service.record(actor.id, "DOCUMENT_DELETED", "document", document_id, {}, ip)
    db.session.commit()
    try:
        if path and os.path.exists(path):
            os.remove(path)
    except OSError:
        logger.warning("could not remove stored file for deleted document %s", document_id)
    if ai_id:  # best-effort: tell the AI engine to drop its index entries
        try:
            from app.integrations.ai_engine.client import get_ai_client
            get_ai_client().delete_document(ai_id)
        except Exception:
            logger.warning("AI engine delete notification failed for document %s", document_id)
    return True


def document_status(actor, document_id):
    doc = get_document(actor, document_id)
    # Best-effort live status from AI engine when it owns the document.
    if doc.ai_document_id and doc.processing_status == DocumentProcessingStatus.PROCESSING:
        try:
            from app.integrations.ai_engine.client import get_ai_client
            live = get_ai_client().document_status(doc.ai_document_id)
            status_val = (live or {}).get("status")
            if status_val:
                try:
                    mapped = DocumentProcessingStatus(str(status_val).upper())
                    if mapped != doc.processing_status:
                        doc.processing_status = mapped
                        db.session.commit()
                except ValueError:
                    pass
        except Exception:
            pass
    return doc
