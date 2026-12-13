"""Approval routes. Decisions are enforced in the service layer:
no self-approval, role revalidation, payload integrity, no double execution."""
from flask import Blueprint, g, jsonify, request
from flask_jwt_extended import jwt_required

from app.core.security import get_client_ip, load_current_user
from app.schemas import ApprovalDecisionRequest, ApprovalOut
from app.services import approval_service
from app.utils import page_envelope, parse_body, parse_pagination

bp = Blueprint("approvals", __name__, url_prefix="/api/v1/approvals")


def _dump(obj):
    return ApprovalOut.model_validate(obj).model_dump(mode="json")


@bp.get("")
@jwt_required()
def list_approvals():
    actor = load_current_user()
    params = parse_pagination()
    items, total = approval_service.list_approvals(actor, params.page, params.per_page,
                                                   status=request.args.get("status"))
    return jsonify(page_envelope([_dump(a) for a in items], total, params))


@bp.get("/<uuid:approval_id>")
@jwt_required()
def get_approval(approval_id):
    actor = load_current_user()
    return jsonify(_dump(approval_service.get_approval(actor, approval_id)))


@bp.post("/<uuid:approval_id>/approve")
@jwt_required()
def approve(approval_id):
    actor = load_current_user()
    parse_body(ApprovalDecisionRequest) if request.get_json(silent=True) is not None else None
    approval = approval_service.approve_and_execute(
        actor, approval_id, ip=get_client_ip(), correlation_id=getattr(g, "correlation_id", None))
    return jsonify(_dump(approval))


@bp.post("/<uuid:approval_id>/reject")
@jwt_required()
def reject(approval_id):
    actor = load_current_user()
    data = parse_body(ApprovalDecisionRequest) if request.get_json(silent=True) is not None \
        else ApprovalDecisionRequest()
    approval = approval_service.reject(actor, approval_id, reason=data.reason, ip=get_client_ip())
    return jsonify(_dump(approval))
