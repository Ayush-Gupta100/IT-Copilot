"""Mock IT tools: Pydantic-validated, allowlisted, idempotent. No real
password resets, shell commands, or account changes are performed."""
import hashlib
import json
import threading

from pydantic import BaseModel, Field


class PasswordResetArgs(BaseModel):
    target: str = "self"
    username: str | None = None
    reason: str | None = None


class CreateTicketArgs(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = ""
    priority: str = "MEDIUM"


class AccessRequestArgs(BaseModel):
    resource: str = Field(min_length=1, max_length=200)
    justification: str = ""


class DeviceHealthArgs(BaseModel):
    hostname: str = "workstation-01"


class TicketStatusArgs(BaseModel):
    ticket_id: str = Field(min_length=1)


def _digest(*parts: str) -> str:
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:8].upper()


def password_reset(args: PasswordResetArgs, ctx: dict) -> dict:
    return {"status": "SIMULATED_PASSWORD_RESET_QUEUED", "target": args.target,
            "username": args.username or ctx.get("user_id"), "reset_id": f"RESET-{_digest(ctx.get('approval_id',''), args.target)}",
            "note": "Mock tool: no real password was changed; a reset link would be sent by the directory service."}


def create_ticket(args: CreateTicketArgs, ctx: dict) -> dict:
    tid = f"TICKET-{_digest(ctx.get('approval_id') or ctx.get('correlation_id',''), args.title)}"
    return {"ticket_id": tid, "status": "OPEN", "priority": args.priority.upper(), "title": args.title,
            "note": "Mock ticket created in the AI service registry."}


def access_request(args: AccessRequestArgs, ctx: dict) -> dict:
    return {"request_id": f"ACCESS-{_digest(ctx.get('approval_id',''), args.resource)}", "status": "SUBMITTED",
            "resource": args.resource, "note": "Mock access request submitted for provisioning review."}


def device_health_check(args: DeviceHealthArgs, ctx: dict) -> dict:
    seed = int(_digest(args.hostname), 16)
    return {"hostname": args.hostname, "status": "HEALTHY" if seed % 3 else "DEGRADED",
            "disk_free_pct": 20 + seed % 70, "cpu_load_pct": seed % 60, "uptime_days": seed % 30,
            "note": "Simulated device diagnostics."}


def ticket_status(args: TicketStatusArgs, ctx: dict) -> dict:
    known = ctx.get("known_tickets", {})
    if args.ticket_id in known:
        return {"ticket_id": args.ticket_id, "status": known[args.ticket_id]}
    if hashlib.sha256(args.ticket_id.encode()).hexdigest()[0] in "0123456789abcdef":
        return {"ticket_id": args.ticket_id, "status": "OPEN", "note": "Simulated ticket lookup."}
    return {"ticket_id": args.ticket_id, "status": "NOT_FOUND"}


class ToolSpec(BaseModel):
    model_config = {"arbitrary_types_allowed": True}
    name: str
    args_model: type[BaseModel]
    fn: object
    risk_level: str
    requires_approval: bool


TOOLS: dict[str, ToolSpec] = {
    "password_reset": ToolSpec(name="password_reset", args_model=PasswordResetArgs, fn=password_reset, risk_level="HIGH", requires_approval=True),
    "create_ticket": ToolSpec(name="create_ticket", args_model=CreateTicketArgs, fn=create_ticket, risk_level="MEDIUM", requires_approval=True),
    "access_request": ToolSpec(name="access_request", args_model=AccessRequestArgs, fn=access_request, risk_level="HIGH", requires_approval=True),
    "device_health_check": ToolSpec(name="device_health_check", args_model=DeviceHealthArgs, fn=device_health_check, risk_level="LOW", requires_approval=False),
    "ticket_status": ToolSpec(name="ticket_status", args_model=TicketStatusArgs, fn=ticket_status, risk_level="LOW", requires_approval=False),
}

_lock = threading.Lock()
_executed: dict[str, dict] = {}  # idempotency key -> result


def reset_idempotency():
    with _lock:
        _executed.clear()


def execute_tool(action: str, arguments: dict, ctx: dict) -> dict:
    spec = TOOLS.get(action)
    if spec is None:
        return {"success": False, "detail": f"action_not_allowed:{action}", "result": {}}
    idem = ctx.get("approval_id") or ctx.get("correlation_id") or ""
    with _lock:
        if idem and idem in _executed:
            return {"success": True, "detail": "duplicate_suppressed", "result": {**_executed[idem], "duplicate": True}}
    validated = spec.args_model.model_validate(arguments or {})
    result = spec.fn(validated, ctx)
    if idem:
        with _lock:
            _executed[idem] = result
    return {"success": True, "detail": "executed", "result": result}


def execute_approved_action(req) -> dict:
    """Backend-driven path (POST /v1/actions/execute): approval decided by
    Flask, revalidated here. An LLM/requester can never approve itself."""
    if not req.approval_id:
        return {"success": False, "detail": "approval_id_required", "result": {}}
    if req.requester_user_id == req.approver_user_id:
        return {"success": False, "detail": "self_approval_forbidden", "result": {}}
    spec = TOOLS.get(req.action)
    if spec is None:
        return {"success": False, "detail": f"action_not_allowed:{req.action}", "result": {}}
    return execute_tool(req.action, req.arguments,
                        {"approval_id": req.approval_id, "correlation_id": req.correlation_id,
                         "user_id": req.requester_user_id})
