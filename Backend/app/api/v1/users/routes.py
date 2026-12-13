"""User management routes (identity always from JWT, never request body)."""
from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required

from app.core.security import get_client_ip, load_current_user
from app.schemas import RoleUpdateRequest, UserOut, UserUpdateRequest
from app.services import user_service
from app.utils import page_envelope, parse_body, parse_pagination

bp = Blueprint("users", __name__, url_prefix="/api/v1/users")


@bp.get("")
@jwt_required()
def list_users():
    actor = load_current_user()
    params = parse_pagination()
    items, total = user_service.list_users(actor, params.page, params.per_page)
    return jsonify(page_envelope([UserOut.model_validate(u).model_dump(mode="json") for u in items], total, params))


@bp.get("/<uuid:user_id>")
@jwt_required()
def get_user(user_id):
    actor = load_current_user()
    user = user_service.get_user(actor, user_id)
    return jsonify(UserOut.model_validate(user).model_dump(mode="json"))


@bp.patch("/<uuid:user_id>")
@jwt_required()
def update_user(user_id):
    actor = load_current_user()
    data = parse_body(UserUpdateRequest)
    user = user_service.update_user(actor, user_id, data, ip=get_client_ip())
    return jsonify(UserOut.model_validate(user).model_dump(mode="json"))


@bp.patch("/<uuid:user_id>/role")
@jwt_required()
def update_role(user_id):
    actor = load_current_user()
    data = parse_body(RoleUpdateRequest)
    user = user_service.update_role(actor, user_id, data, ip=get_client_ip())
    return jsonify(UserOut.model_validate(user).model_dump(mode="json"))
