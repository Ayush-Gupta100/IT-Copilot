"""Document ingestion coordination: backend owns metadata/file, AI engine indexes."""
import logging
import os

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, name="app.tasks.document_tasks.ingest_document", max_retries=2, autoretry_for=(Exception,), retry_backoff=True)
def ingest_document(self, document_id: str, correlation_id: str = ""):
    """Idempotent: READY documents with an ai_document_id are skipped."""
    import uuid as _uuid

    from flask import current_app

    from app.extensions import db
    from app.integrations.ai_engine.client import get_ai_client
    from app.models.base import DocumentProcessingStatus
    from app.models.document import Document

    try:
        doc_pk = _uuid.UUID(str(document_id))
    except ValueError:
        return {"status": "invalid_id"}
    doc = db.session.get(Document, doc_pk)
    if doc is None:
        logger.warning("ingest_document: document %s not found", document_id)
        return {"status": "not_found"}
    if doc.processing_status == DocumentProcessingStatus.READY and doc.ai_document_id:
        return {"status": "ready", "ai_document_id": doc.ai_document_id}

    doc.processing_status = DocumentProcessingStatus.PROCESSING
    db.session.commit()
    try:
        with open(doc.storage_path, "rb") as fh:
            file_bytes = fh.read()
        ai = get_ai_client()
        result = ai.ingest_document(
            document_id=str(doc.id), filename=doc.filename, file_bytes=file_bytes,
            metadata={"department": doc.department, "classification": doc.classification.value,
                      "uploaded_by": str(doc.uploaded_by)},
            correlation_id=correlation_id or f"ingest-{doc.id}")
        doc.ai_document_id = result.ai_document_id
        doc.processing_status = DocumentProcessingStatus.READY
        db.session.commit()
        return {"status": "ready", "ai_document_id": result.ai_document_id}
    except Exception:
        db.session.rollback()
        doc = db.session.get(Document, doc_pk)
        if doc:
            doc.processing_status = DocumentProcessingStatus.FAILED
            db.session.commit()
        logger.exception("ingest_document failed for %s", document_id)
        raise
