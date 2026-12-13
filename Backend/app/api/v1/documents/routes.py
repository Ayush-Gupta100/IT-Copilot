"""Document routes: multipart upload, scoped list/get, delete, status polling."""
from flask import Blueprint, g, jsonify, request
from flask_jwt_extended import jwt_required

from app.core.security import get_client_ip, load_current_user
from app.schemas import DocumentOut, DocumentStatusOut
from app.services import document_service
from app.utils import page_envelope, parse_pagination

bp = Blueprint("documents", __name__, url_prefix="/api/v1/documents")


def _dump(schema, obj):
    return schema.model_validate(obj).model_dump(mode="json")


@bp.post("")
@jwt_required()
def upload():
    actor = load_current_user()
    file = request.files.get("file")
    department = request.form.get("department") or None
    classification = request.form.get("classification") or None
    roles_raw = request.form.get("permission_roles", "")
    permission_roles = [r.strip() for r in roles_raw.split(",") if r.strip()]
    doc = document_service.upload_document(
        actor, file, department=department, classification=classification,
        permission_roles=permission_roles, ip=get_client_ip())
    return jsonify(_dump(DocumentOut, doc)), 201


@bp.get("")
@jwt_required()
def list_documents():
    actor = load_current_user()
    params = parse_pagination()
    items, total = document_service.list_documents(actor, params.page, params.per_page)
    return jsonify(page_envelope([_dump(DocumentOut, d) for d in items], total, params))


@bp.get("/<uuid:document_id>")
@jwt_required()
def get_document(document_id):
    actor = load_current_user()
    return jsonify(_dump(DocumentOut, document_service.get_document(actor, document_id)))


@bp.delete("/<uuid:document_id>")
@jwt_required()
def delete_document(document_id):
    actor = load_current_user()
    document_service.delete_document(actor, document_id, ip=get_client_ip())
    return jsonify({"deleted": True, "correlation_id": getattr(g, "correlation_id", None)})


@bp.get("/<uuid:document_id>/status")
@jwt_required()
def document_status(document_id):
    actor = load_current_user()
    return jsonify(_dump(DocumentStatusOut, document_service.document_status(actor, document_id)))
