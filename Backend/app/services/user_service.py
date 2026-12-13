"""User management service. Role changes and deactivation are ADMIN-only and
guarded against removing the last active administrator."""
from app.core.exceptions import ConflictError, NotFoundError
from app.core.permissions import ensure_permission
from app.extensions import db
from app.models.base import UserRole
from app.repositories import user_repo
from app.services import audit_service


def get_user_or_404(user_id):
    user = user_repo.get(user_id)
    if user is None:
        raise NotFoundError("User not found")
    return user


def list_users(actor, page, per_page):
    ensure_permission(actor, "users:read")
    return user_repo.list(page, per_page)


def get_user(actor, target_id):
    target = get_user_or_404(target_id)
    if actor.id == target.id:
        return target
    ensure_permission(actor, "users:read")
    return target


def update_user(actor, target_id, data, ip=None):
    target = get_user_or_404(target_id)
    is_self = actor.id == target.id
    is_admin = actor.role == UserRole.ADMIN
    if not (is_self or is_admin):
        from app.core.exceptions import ForbiddenError
        raise ForbiddenError("You may only update your own profile")
    if data.is_active is not None and not is_admin:
        from app.core.exceptions import ForbiddenError
        raise ForbiddenError("Only administrators may change account status")
    if data.is_active is False and is_self:
        from app.core.exceptions import ConflictError as C
        raise C("You cannot deactivate your own account")
    if data.is_active is False and target.role == UserRole.ADMIN and user_repo.count_admins() <= 1:
        raise ConflictError("Cannot deactivate the last active administrator")
    if data.full_name is not None:
        target.full_name = data.full_name
    if data.department is not None:
        target.department = data.department
    if data.is_active is not None:
        target.is_active = data.is_active
    audit_service.record(actor.id, "USER_UPDATED", "user", target.id,
                         {"fields": [f for f, v in data.model_dump(exclude_unset=True).items() if v is not None]}, ip)
    db.session.commit()
    db.session.refresh(target)
    return target


def update_role(actor, target_id, data, ip=None):
    ensure_permission(actor, "users:role_write")
    target = get_user_or_404(target_id)
    new_role = data.role
    if target.role == UserRole.ADMIN and new_role != UserRole.ADMIN and user_repo.count_admins() <= 1:
        raise ConflictError("Cannot demote the last active administrator")
    old = target.role.value if isinstance(target.role, UserRole) else str(target.role)
    target.role = new_role
    audit_service.record(actor.id, "USER_ROLE_CHANGED", "user", target.id,
                         {"from": old, "to": new_role.value}, ip)
    db.session.commit()
    db.session.refresh(target)
    return target
