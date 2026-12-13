"""Ticket routes."""
from flask import Blueprint, jsonify
from flask_jwt_extended import jwt_required

from app.core.security import get_client_ip, load_current_user
from app.schemas import (
    TicketAssignRequest, TicketCreateRequest, TicketOut,
    TicketResolveRequest, TicketUpdateRequest,
)
from app.services import ticket_service
from app.utils import page_envelope, parse_body, parse_pagination

bp = Blueprint("tickets", __name__, url_prefix="/api/v1/tickets")


def _dump(obj):
    return TicketOut.model_validate(obj).model_dump(mode="json")


@bp.post("")
@jwt_required()
def create_ticket():
    actor = load_current_user()
    data = parse_body(TicketCreateRequest)
    ticket = ticket_service.create_ticket(actor, data, ip=get_client_ip())
    return jsonify(_dump(ticket)), 201


@bp.get("")
@jwt_required()
def list_tickets():
    actor = load_current_user()
    params = parse_pagination()
    from flask import request
    items, total = ticket_service.list_tickets(actor, params.page, params.per_page,
                                                status=request.args.get("status"))
    return jsonify(page_envelope([_dump(t) for t in items], total, params))


@bp.get("/<uuid:ticket_id>")
@jwt_required()
def get_ticket(ticket_id):
    actor = load_current_user()
    return jsonify(_dump(ticket_service.get_ticket(actor, ticket_id)))


@bp.patch("/<uuid:ticket_id>")
@jwt_required()
def update_ticket(ticket_id):
    actor = load_current_user()
    data = parse_body(TicketUpdateRequest)
    return jsonify(_dump(ticket_service.update_ticket(actor, ticket_id, data, ip=get_client_ip())))


@bp.post("/<uuid:ticket_id>/assign")
@jwt_required()
def assign_ticket(ticket_id):
    actor = load_current_user()
    data = parse_body(TicketAssignRequest)
    return jsonify(_dump(ticket_service.assign_ticket(actor, ticket_id, data, ip=get_client_ip())))


@bp.post("/<uuid:ticket_id>/resolve")
@jwt_required()
def resolve_ticket(ticket_id):
    actor = load_current_user()
    data = parse_body(TicketResolveRequest)
    return jsonify(_dump(ticket_service.resolve_ticket(actor, ticket_id, data, ip=get_client_ip())))
