"""Ticket lifecycle service with status-transition validation and scoping."""
from datetime import datetime, timezone

from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationError
from app.core.permissions import ensure_permission, has_permission
from app.extensions import db
from app.models.base import TicketStatus, UserRole
from app.models.ticket import Ticket
from app.models.user import User
from app.repositories import ticket_repo
from app.services import audit_service

TRANSITIONS = {
    TicketStatus.OPEN: {TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS, TicketStatus.CLOSED},
    TicketStatus.ASSIGNED: {TicketStatus.IN_PROGRESS, TicketStatus.OPEN, TicketStatus.CLOSED},
    TicketStatus.IN_PROGRESS: {TicketStatus.PENDING_APPROVAL, TicketStatus.RESOLVED, TicketStatus.OPEN},
    TicketStatus.PENDING_APPROVAL: {TicketStatus.IN_PROGRESS, TicketStatus.RESOLVED},
    TicketStatus.RESOLVED: {TicketStatus.CLOSED, TicketStatus.IN_PROGRESS},
    TicketStatus.CLOSED: set(),
}


def _next_ticket_number():
    now = datetime.now(timezone.utc)
    count = ticket_repo.count()
    return f"TKT-{now.year}-{count + 1:05d}"


def create_ticket(actor, data, ip=None):
    ensure_permission(actor, "tickets:create")
    ticket = Ticket(ticket_number=_next_ticket_number(), title=data.title,
                    description=data.description, priority=data.priority,
                    status=TicketStatus.OPEN, created_by=actor.id)
    # Unique-number race guard (retries disambiguate with a random suffix).
    import secrets
    last_exc = None
    for attempt in range(5):
        try:
            db.session.add(ticket)
            db.session.commit()
            break
        except Exception as exc:
            last_exc = exc
            db.session.rollback()
            db.session.add(ticket)
            ticket.ticket_number = f"{_next_ticket_number()}-{secrets.token_hex(2).upper()}"
    else:
        raise ConflictError("Could not allocate a ticket number; please retry") from last_exc
    audit_service.record(actor.id, "TICKET_CREATED", "ticket", ticket.id,
                         {"ticket_number": ticket.ticket_number, "priority": ticket.priority.value}, ip, commit=True)
    db.session.refresh(ticket)
    return ticket


def get_ticket(actor, ticket_id):
    ticket = ticket_repo.get(ticket_id)
    if ticket is None:
        raise NotFoundError("Ticket not found")
    if ticket.created_by == actor.id or ticket.assigned_to == actor.id:
        return ticket
    if has_permission(actor, "tickets:read_all"):
        return ticket
    raise NotFoundError("Ticket not found")  # hide existence from unrelated users


def list_tickets(actor, page, per_page, status=None):
    from sqlalchemy import select
    stmt = select(Ticket)
    if not has_permission(actor, "tickets:read_all"):
        stmt = stmt.where((Ticket.created_by == actor.id) | (Ticket.assigned_to == actor.id))
    if status:
        try:
            stmt = stmt.where(Ticket.status == TicketStatus(status))
        except ValueError:
            raise ValidationError(f"Invalid ticket status: {status}")
    stmt = stmt.order_by(Ticket.created_at.desc())
    return ticket_repo.paginate(stmt, page, per_page)


def _validate_transition(ticket, new_status):
    if new_status == ticket.status:
        return
    allowed = TRANSITIONS.get(ticket.status, set())
    if new_status not in allowed:
        raise ConflictError(f"Invalid ticket transition {ticket.status.value} -> {new_status.value}",
                            details={"allowed": sorted(s.value for s in allowed)})


def update_ticket(actor, ticket_id, data, ip=None):
    ticket = get_ticket(actor, ticket_id)
    is_creator = ticket.created_by == actor.id
    can_update_all = has_permission(actor, "tickets:update_all")
    if not (is_creator or can_update_all):
        raise ForbiddenError("You may not update this ticket")
    if data.status is not None:
        if not can_update_all:
            raise ForbiddenError("Only IT engineers or administrators may change ticket status")
        _validate_transition(ticket, data.status)
        if data.status == TicketStatus.ASSIGNED and ticket.assigned_to is None:
            raise ValidationError("ASSIGNED status requires an assignee; use POST /tickets/:id/assign")
    if data.title is not None:
        ticket.title = data.title
    if data.description is not None:
        ticket.description = data.description
    if data.priority is not None:
        ticket.priority = data.priority
    if data.status is not None:
        ticket.status = data.status
        if data.status == TicketStatus.RESOLVED:
            ticket.resolved_at = datetime.now(timezone.utc)
    audit_service.record(actor.id, "TICKET_UPDATED", "ticket", ticket.id, {}, ip)
    db.session.commit()
    db.session.refresh(ticket)
    return ticket


def assign_ticket(actor, ticket_id, data, ip=None):
    ensure_permission(actor, "tickets:assign")
    ticket = ticket_repo.get(ticket_id)
    if ticket is None:
        raise NotFoundError("Ticket not found")
    if ticket.status in {TicketStatus.RESOLVED, TicketStatus.CLOSED}:
        raise ConflictError(f"Cannot assign a {ticket.status.value} ticket")
    assignee = db.session.get(User, data.assigned_to)
    if assignee is None or not assignee.is_active:
        raise ValidationError("Assignee does not exist or is inactive")
    if assignee.role not in (UserRole.IT_ENGINEER, UserRole.ADMIN):
        raise ValidationError("Tickets may only be assigned to IT engineers or administrators")
    _validate_transition(ticket, TicketStatus.ASSIGNED) if ticket.status != TicketStatus.ASSIGNED else None
    ticket.assigned_to = assignee.id
    ticket.status = TicketStatus.ASSIGNED
    audit_service.record(actor.id, "TICKET_ASSIGNED", "ticket", ticket.id,
                         {"assigned_to": str(assignee.id)}, ip)
    db.session.commit()
    db.session.refresh(ticket)
    return ticket


def resolve_ticket(actor, ticket_id, data, ip=None):
    ticket = get_ticket(actor, ticket_id)
    if not (has_permission(actor, "tickets:resolve") or ticket.created_by == actor.id
            or ticket.assigned_to == actor.id):
        raise ForbiddenError("You may not resolve this ticket")
    _validate_transition(ticket, TicketStatus.RESOLVED)
    ticket.status = TicketStatus.RESOLVED
    ticket.resolved_at = datetime.now(timezone.utc)
    audit_service.record(actor.id, "TICKET_RESOLVED", "ticket", ticket.id,
                         {"has_note": bool(data.resolution_note)}, ip)
    db.session.commit()
    db.session.refresh(ticket)
    return ticket
