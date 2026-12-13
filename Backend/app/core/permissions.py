"""RBAC permission matrix. Enforced at the service layer (defense in depth:
routes also declare role gates, services re-check before any mutation)."""
from app.core.exceptions import ForbiddenError
from app.models.base import UserRole

PERMISSIONS = {
    UserRole.EMPLOYEE: {
        "chat:create", "chat:read_own", "chat:delete_own",
        "documents:read_authorized", "tickets:create", "tickets:read_own", "tickets:update_own",
        "approvals:read_own", "feedback:create",
    },
    UserRole.IT_ENGINEER: {
        "users:read",
        "chat:create", "chat:read_own", "chat:delete_own",
        "documents:read_authorized", "documents:upload",
        "tickets:create", "tickets:read_all", "tickets:assign", "tickets:resolve", "tickets:update_all",
        "approvals:read_all", "approvals:approve", "feedback:create",
    },
    UserRole.ADMIN: {
        "users:read", "users:write", "users:role_write",
        "chat:create", "chat:read_own", "chat:delete_own",
        "documents:read_authorized", "documents:upload", "documents:delete",
        "tickets:create", "tickets:read_all", "tickets:assign", "tickets:resolve", "tickets:update_all",
        "approvals:read_all", "approvals:approve",
        "admin:analytics", "admin:audit", "admin:metrics", "feedback:create",
    },
}


def _role_value(user) -> str:
    role = getattr(user, "role", None)
    return role.value if isinstance(role, UserRole) else str(role)


def has_permission(user, permission: str) -> bool:
    role = _role_value(user)
    for r, perms in PERMISSIONS.items():
        if r.value == role:
            return permission in perms
    return False


def ensure_permission(user, permission: str):
    if not has_permission(user, permission):
        raise ForbiddenError(f"Missing required permission: {permission}",
                             details={"permission": permission})


def has_role(user, *roles) -> bool:
    allowed = {r.value if isinstance(r, UserRole) else r for r in roles}
    return _role_value(user) in allowed


def ensure_role(user, *roles):
    if not has_role(user, *roles):
        allowed = sorted(r.value if isinstance(r, UserRole) else r for r in roles)
        raise ForbiddenError("Insufficient role for this action", details={"required_roles": allowed})
