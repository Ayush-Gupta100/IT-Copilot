"""Authentication service: register (always EMPLOYEE), login, lockout hygiene, audit."""
import logging

from app.core.exceptions import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import hash_password, issue_tokens, needs_rehash, verify_password
from app.extensions import db
from app.models.base import UserRole
from app.models.user import User
from app.repositories import user_repo
from app.services import audit_service

logger = logging.getLogger(__name__)
# Precomputed dummy hash so unknown-email logins take similar time (timing hygiene).
_DUMMY_HASH = None


def _dummy_hash():
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = hash_password("timing-equalisation-dummy-1")
    return _DUMMY_HASH


def register(data, ip=None):
    if user_repo.by_email(data.email):
        raise ConflictError("An account with this email already exists")
    # Role/department privileges are never taken from registration payload:
    # every self-registered account starts as EMPLOYEE. Admin promotes via PATCH /users/:id/role.
    user = User(email=data.email, password_hash=hash_password(data.password),
                full_name=data.full_name, role=UserRole.EMPLOYEE,
                department=data.department, is_active=True)
    db.session.add(user)
    db.session.flush()
    audit_service.record(user.id, "AUTH_REGISTERED", "user", user.id, {"role": "EMPLOYEE"}, ip)
    db.session.commit()
    tokens = issue_tokens(user)
    return user, tokens


def login(data, ip=None):
    user = user_repo.by_email(data.email)
    if user is None:
        verify_password(data.password, _dummy_hash())
        audit_service.record(None, "AUTH_LOGIN_FAILED", "user", None, {"reason": "unknown_email"}, ip, commit=True)
        raise UnauthorizedError("Invalid email or password")
    if not user.is_active:
        audit_service.record(user.id, "AUTH_LOGIN_FAILED", "user", user.id, {"reason": "inactive"}, ip, commit=True)
        raise ForbiddenError("Account is disabled")
    if not verify_password(data.password, user.password_hash):
        audit_service.record(user.id, "AUTH_LOGIN_FAILED", "user", user.id, {"reason": "bad_password"}, ip, commit=True)
        raise UnauthorizedError("Invalid email or password")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(data.password)
    audit_service.record(user.id, "AUTH_LOGIN_SUCCESS", "user", user.id, {}, ip)
    db.session.commit()
    tokens = issue_tokens(user)
    return user, tokens
