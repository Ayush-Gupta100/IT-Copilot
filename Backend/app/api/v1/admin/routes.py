"""Admin routes: analytics, audit logs, agent metrics (ADMIN only)."""
from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required

from app.core.security import load_current_user
from app.schemas import AuditLogOut
from app.services import admin_service
from app.utils import page_envelope, parse_pagination

bp = Blueprint("admin", __name__, url_prefix="/api/v1/admin")


@bp.get("/analytics")
@jwt_required()
def analytics():
    return jsonify(admin_service.analytics(load_current_user()))


@bp.get("/audit-logs")
@jwt_required()
def audit_logs():
    actor = load_current_user()
    params = parse_pagination()
    items, total = admin_service.audit_logs(
        actor, params.page, params.per_page,
        actor_id=request.args.get("actor_id"), event_type=request.args.get("event_type"))
    data = [AuditLogOut.model_validate(a).model_dump(mode="json", by_alias=True) for a in items]
    return jsonify(page_envelope(data, total, params))


@bp.get("/agent-metrics")
@jwt_required()
def agent_metrics():
    return jsonify(admin_service.agent_metrics(load_current_user()))
