"""Tickets lifecycle + approval workflow (self-approval, expiry, idempotency, failure)."""
import uuid
from datetime import datetime, timedelta, timezone

import httpx

from app.extensions import db
from app.models.approval import ActionLog, Approval
from app.models.base import ApprovalStatus, MessageRole
from app.models.chat import Conversation, Message
from app.models.ticket import Ticket
from app.services import approval_service
from tests.conftest import default_ai_handler


def _ticket(client, headers, title="Laptop broken"):
    r = client.post("/api/v1/tickets", json={"title": title, "description": "Details", "priority": "HIGH"},
                    headers=headers)
    assert r.status_code == 201
    return r.json


def test_ticket_numbering_and_crud(client, employee):
    t = _ticket(client, employee["headers"])
    assert t["ticket_number"].startswith("TKT-")
    assert t["status"] == "OPEN" and t["created_by"] == str(employee["id"])
    r = client.patch(f"/api/v1/tickets/{t['id']}", json={"title": "Renamed"}, headers=employee["headers"])
    assert r.status_code == 200 and r.json["title"] == "Renamed"


def test_invalid_transition_rejected(client, employee, engineer):
    t = _ticket(client, employee["headers"])
    # OPEN -> RESOLVED is not a legal transition
    r = client.patch(f"/api/v1/tickets/{t['id']}", json={"status": "RESOLVED"}, headers=engineer["headers"])
    assert r.status_code == 409


def test_assign_validation_and_flow(client, employee, engineer):
    t = _ticket(client, employee["headers"])
    # Cannot assign to an EMPLOYEE
    r = client.post(f"/api/v1/tickets/{t['id']}/assign", json={"assigned_to": str(employee["id"])},
                    headers=engineer["headers"])
    assert r.status_code == 422
    # Employee cannot assign at all
    r = client.post(f"/api/v1/tickets/{t['id']}/assign", json={"assigned_to": str(engineer["id"])},
                    headers=employee["headers"])
    assert r.status_code == 403
    r = client.post(f"/api/v1/tickets/{t['id']}/assign", json={"assigned_to": str(engineer["id"])},
                    headers=engineer["headers"])
    assert r.status_code == 200 and r.json["status"] == "ASSIGNED"
    # Engineer progresses and resolves own assigned ticket
    r = client.patch(f"/api/v1/tickets/{t['id']}", json={"status": "IN_PROGRESS"}, headers=engineer["headers"])
    assert r.status_code == 200
    r = client.post(f"/api/v1/tickets/{t['id']}/resolve", json={"resolution_note": "fixed"},
                    headers=engineer["headers"])
    assert r.status_code == 200 and r.json["status"] == "RESOLVED" and r.json["resolved_at"]


def _make_approval(app, requester_id, action="restart_service", arguments=None, conversation_id=None):
    with app.app_context():
        approval = approval_service.create_internal(
            requester_id=requester_id, action=action,
            arguments=arguments if arguments is not None else {"service": "vpn"}, risk_level="HIGH",
            conversation_id=conversation_id)
        return approval.id


def test_cannot_self_approve(client, app, employee, engineer, mock_ai):
    aid = _make_approval(app, engineer["id"])  # engineer requested it
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 403
    # Employee also cannot approve (no permission)
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=employee["headers"])
    assert r.status_code == 403


def test_approve_executes_once_and_second_attempt_conflicts(client, app, employee, engineer, mock_ai):
    aid = _make_approval(app, employee["id"])
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 200 and r.json["status"] == "EXECUTED"
    with app.app_context():
        assert db.session.query(ActionLog).filter_by(approval_id=aid, action_status="SUCCEEDED").count() == 1
    r2 = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r2.status_code == 409  # no duplicate execution


def test_reject_flow(client, app, employee, admin, mock_ai):
    aid = _make_approval(app, employee["id"])
    r = client.post(f"/api/v1/approvals/{aid}/reject", json={"reason": "too risky"}, headers=admin["headers"])
    assert r.status_code == 200 and r.json["status"] == "REJECTED"
    assert r.json["decision_reason"] == "too risky"


def test_expired_approval_cannot_be_decided(client, app, employee, engineer, mock_ai):
    aid = _make_approval(app, employee["id"])
    with app.app_context():
        row = db.session.get(Approval, aid)
        row.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.session.commit()
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 409
    with app.app_context():
        assert db.session.get(Approval, aid).status == ApprovalStatus.EXPIRED


def test_ai_execution_failure_marks_failed(client, app, employee, engineer, mock_ai):
    _, set_handler = mock_ai

    def handler(request):
        if request.url.path == "/v1/actions/execute":
            return httpx.Response(500, json={"detail": "boom"})
        return default_ai_handler(request)

    set_handler(handler)
    aid = _make_approval(app, employee["id"])
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 502
    with app.app_context():
        assert db.session.get(Approval, aid).status == ApprovalStatus.FAILED
        assert db.session.query(ActionLog).filter_by(approval_id=aid, action_status="FAILED").count() == 1




def test_approval_status_filter_normalizes_case_and_rejects_invalid(client, app, employee, engineer):
    aid = _make_approval(app, employee["id"])
    for status in ("pending", "PENDING"):
        r = client.get("/api/v1/approvals", query_string={"status": status}, headers=engineer["headers"])
        assert r.status_code == 200
        assert any(item["id"] == str(aid) for item in r.json["items"])
    r = client.get("/api/v1/approvals", query_string={"status": "bogus"}, headers=engineer["headers"])
    assert r.status_code == 422


def test_create_ticket_approval_creates_database_ticket(client, app, employee, engineer, mock_ai):
    aid = _make_approval(
        app, employee["id"], action="create_ticket",
        arguments={"title": "VPN keeps dropping", "description": "Escalated from chat", "priority": "HIGH"},
    )
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 200 and r.json["status"] == "EXECUTED"
    assert r.json["ticket_id"]
    ticket = client.get(f"/api/v1/tickets/{r.json['ticket_id']}", headers=employee["headers"])
    assert ticket.status_code == 200
    assert ticket.json["title"] == "VPN keeps dropping"
    assert ticket.json["description"] == "Escalated from chat"
    assert ticket.json["priority"] == "HIGH"
    with app.app_context():
        approval = db.session.get(Approval, aid)
        assert str(approval.ticket_id) == r.json["ticket_id"]
        assert db.session.query(Ticket).filter_by(id=approval.ticket_id).count() == 1


def test_approval_execution_posts_followup_in_conversation(client, app, employee, engineer, mock_ai):
    with app.app_context():
        conv = Conversation(user_id=employee["id"], title="chat")
        db.session.add(conv)
        db.session.commit()
        conv_id = conv.id
        db.session.add(Message(conversation_id=conv_id, role=MessageRole.USER,
                               content="my vpn keeps dropping", user_id=employee["id"]))
        db.session.commit()
    aid = _make_approval(
        app, employee["id"], action="create_ticket",
        arguments={"title": "VPN keeps dropping", "description": "Escalated from chat", "priority": "HIGH"},
        conversation_id=conv_id,
    )
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 200 and r.json["status"] == "EXECUTED"
    with app.app_context():
        msgs = Message.query.filter_by(conversation_id=conv_id, role=MessageRole.ASSISTANT).all()
        assert len(msgs) == 1
        # Original question is answered (mock AI content), ticket noted
        assert "Mock AI answer." in msgs[0].content
        assert msgs[0].message_metadata["ticket_number"] in msgs[0].content


def test_tampered_payload_refused(client, app, employee, engineer, mock_ai):
    aid = _make_approval(app, employee["id"])
    with app.app_context():
        row = db.session.get(Approval, aid)
        row.action_arguments = {"service": "payroll-db"}  # mutate after hash freeze
        db.session.commit()
    r = client.post(f"/api/v1/approvals/{aid}/approve", json={}, headers=engineer["headers"])
    assert r.status_code == 409
