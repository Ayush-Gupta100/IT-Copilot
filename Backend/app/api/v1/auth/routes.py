"""Authentication routes: register / login / refresh(rotate) / logout / me.

Refresh tokens are validated against the DB (rotation + revocation), not
merely their signature. Access tokens are short-lived (15 min default).
"""
from datetime import datetime, timezone

from flask import Blueprint, g, jsonify
from flask_jwt_extended import get_jwt, jwt_required

from app.core.security import (
    blocklist_token, get_client_ip, load_current_user, revoke_refresh_token,
    rotate_refresh_token,
)
from app.extensions import db, limiter
from app.schemas import AuthResponse, LoginRequest, LogoutRequest, RefreshRequest, RegisterRequest, UserOut
from app.services import audit_service, auth_service
from app.utils import parse_body

bp = Blueprint("auth", __name__, url_prefix="/api/v1/auth")


def _auth_payload(user, tokens):
    return AuthResponse(access_token=tokens["access_token"], refresh_token=tokens["refresh_token"],
                        token_type=tokens["token_type"], expires_in=tokens["expires_in"],
                        user=UserOut.model_validate(user)).model_dump(mode="json")


@bp.post("/register")
@limiter.limit("10 per minute")
def register():
    data = parse_body(RegisterRequest)
    user, tokens = auth_service.register(data, ip=get_client_ip())
    return jsonify(_auth_payload(user, tokens)), 201


@bp.post("/login")
@limiter.limit("5 per minute")
def login():
    data = parse_body(LoginRequest)
    user, tokens = auth_service.login(data, ip=get_client_ip())
    return jsonify(_auth_payload(user, tokens))


@bp.post("/refresh")
@limiter.limit("10 per minute")
def refresh():
    data = parse_body(RefreshRequest)
    user, tokens = rotate_refresh_token(data.refresh_token)
    audit_service.record(user.id, "AUTH_TOKEN_REFRESHED", "user", user.id, {}, get_client_ip(), commit=True)
    return jsonify(_auth_payload(user, tokens))


@bp.post("/logout")
@jwt_required()
def logout():
    user = load_current_user()
    claims = get_jwt()
    expires = datetime.fromtimestamp(claims["exp"], tz=timezone.utc)
    blocklist_token(claims["jti"], claims.get("type", "access"), expires, user_id=user.id)
    data = LogoutRequest.model_validate({})
    from flask import request
    body = request.get_json(silent=True) or {}
    data = LogoutRequest.model_validate(body)
    if data.refresh_token:
        revoke_refresh_token(data.refresh_token)
    audit_service.record(user.id, "AUTH_LOGOUT", "user", user.id, {}, get_client_ip())
    db.session.commit()
    return jsonify({"logged_out": True, "correlation_id": getattr(g, "correlation_id", None)})


@bp.get("/me")
@jwt_required()
def me():
    user = load_current_user()
    return jsonify(UserOut.model_validate(user).model_dump(mode="json"))
