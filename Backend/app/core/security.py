"""Password hashing (Argon2id), token issue/rotation/blocklist, current-user loading.

Identity is ALWAYS derived from the validated JWT (see load_current_user) and
re-checked against the database (role + is_active can change after issuance).
"""
import uuid
from datetime import datetime, timezone
from functools import wraps

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from flask import current_app, g, request
from flask_jwt_extended import create_access_token, create_refresh_token, decode_token, get_jwt, get_jwt_identity

from app.core.exceptions import ForbiddenError, UnauthorizedError
from app.extensions import db
from app.models.base import UserRole

_ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2, hash_len=32, salt_len=16)


def hash_password(plain: str) -> str:
    return _ph.hash(plain)


def verify_password(plain: str, stored: str) -> bool:
    try:
        return _ph.verify(stored, plain)
    except (VerifyMismatchError, Exception):
        return False


def needs_rehash(stored: str) -> bool:
    try:
        return _ph.check_needs_rehash(stored)
    except Exception:
        return True


def _decode(token):
    return decode_token(token)


def issue_tokens(user) -> dict:
    """Create access+refresh pair and persist the refresh jti for rotation/revocation."""
    from app.models.user import RefreshToken

    claims = {"role": user.role.value if isinstance(user.role, UserRole) else str(user.role)}
    access = create_access_token(identity=str(user.id), additional_claims=claims)
    refresh = create_refresh_token(identity=str(user.id), additional_claims=claims)
    decoded = _decode(refresh)
    expires = datetime.fromtimestamp(decoded["exp"], tz=timezone.utc)
    db.session.add(RefreshToken(user_id=user.id, jti=decoded["jti"], expires_at=expires))
    db.session.commit()
    return {"access_token": access, "refresh_token": refresh, "token_type": "bearer",
            "expires_in": int(current_app.config["JWT_ACCESS_TOKEN_EXPIRES"].total_seconds())}


def rotate_refresh_token(old_refresh_token: str):
    """Validate presented refresh token against DB, revoke it, issue a fresh pair."""
    from app.models.user import RefreshToken, User

    try:
        decoded = _decode(old_refresh_token)
    except Exception:
        raise UnauthorizedError("Invalid or expired refresh token")
    if decoded.get("type") != "refresh":
        raise UnauthorizedError("Refresh token required")
    row = db.session.query(RefreshToken).filter_by(jti=decoded["jti"]).first()
    if row is None or row.revoked_at is not None:
        raise UnauthorizedError("Refresh token has been revoked or already rotated")
    user = db.session.get(User, uuid.UUID(decoded["sub"]))
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is inactive or no longer exists")
    row.revoked_at = datetime.now(timezone.utc)
    db.session.flush()
    tokens = issue_tokens(user)
    new_jti = _decode(tokens["refresh_token"])["jti"]
    row.replaced_by_jti = new_jti
    db.session.commit()
    return user, tokens


def blocklist_token(jti: str, token_type: str, expires_at: datetime, user_id=None):
    from app.models.user import TokenBlocklist

    if db.session.query(TokenBlocklist).filter_by(jti=jti).first():
        return
    db.session.add(TokenBlocklist(jti=jti, token_type=token_type, expires_at=expires_at, user_id=user_id))


def revoke_refresh_token(refresh_token: str):
    from app.models.user import RefreshToken

    try:
        decoded = _decode(refresh_token)
    except Exception:
        return  # already invalid/expired; logout stays idempotent
    row = db.session.query(RefreshToken).filter_by(jti=decoded["jti"]).first()
    if row and row.revoked_at is None:
        row.revoked_at = datetime.now(timezone.utc)
    blocklist_token(decoded["jti"], "refresh",
                    datetime.fromtimestamp(decoded["exp"], tz=timezone.utc))


def is_token_revoked(decoded: dict) -> bool:
    from app.models.user import RefreshToken, TokenBlocklist

    jti = decoded.get("jti")
    if jti and db.session.query(TokenBlocklist).filter_by(jti=jti).first():
        return True
    if decoded.get("type") == "refresh" and jti:
        row = db.session.query(RefreshToken).filter_by(jti=jti).first()
        return row is None or row.revoked_at is not None
    return False


def load_current_user():
    """Load the authenticated user from DB (fresh role/status). Raises 401 if invalid/inactive."""
    if getattr(g, "current_user", None) is not None:
        return g.current_user
    from app.models.user import User

    identity = get_jwt_identity()
    if not identity:
        raise UnauthorizedError("Authentication required")
    try:
        user_id = uuid.UUID(str(identity))
    except ValueError:
        raise UnauthorizedError("Invalid token identity")
    user = db.session.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account is inactive or no longer exists")
    g.current_user = user
    return user


def get_client_ip() -> str | None:
    if current_app.config.get("TRUST_PROXY_HEADERS"):
        fwd = request.headers.get("X-Forwarded-For", "")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.remote_addr


def require_roles(*roles):
    """Decorator: must run after @jwt_required(). Checks fresh DB role."""
    allowed = {r.value if isinstance(r, UserRole) else r for r in roles}

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = load_current_user()
            role_val = user.role.value if isinstance(user.role, UserRole) else str(user.role)
            if role_val not in allowed:
                raise ForbiddenError(f"Role {role_val} is not permitted to perform this action",
                                     details={"required_roles": sorted(allowed)})
            return fn(*args, **kwargs)
        return wrapper
    return decorator
