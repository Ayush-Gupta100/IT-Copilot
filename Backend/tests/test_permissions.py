"""RBAC + resource-level authorization (service-layer enforcement)."""
from app.models.base import UserRole
from tests.conftest import PASSWORD, make_user


def test_employee_cannot_list_users_or_use_admin(client, employee, engineer):
    assert client.get("/api/v1/users", headers=employee["headers"]).status_code == 403
    assert client.get("/api/v1/users", headers=engineer["headers"]).status_code == 200
    assert client.get("/api/v1/admin/analytics", headers=employee["headers"]).status_code == 403
    assert client.get("/api/v1/admin/analytics", headers=engineer["headers"]).status_code == 403


def test_role_change_admin_only_and_immediate(client, admin, employee):
    assert client.patch(f"/api/v1/users/{employee['id']}/role", json={"role": "IT_ENGINEER"},
                        headers=employee["headers"]).status_code == 403
    r = client.patch(f"/api/v1/users/{employee['id']}/role", json={"role": "IT_ENGINEER"},
                     headers=admin["headers"])
    assert r.status_code == 200 and r.json["role"] == "IT_ENGINEER"
    # Existing access token sees the new role (fresh DB load per request):
    assert client.get("/api/v1/users", headers=employee["headers"]).status_code == 200


def test_user_update_scope(client, admin, employee, engineer):
    # Employee updates own profile OK
    r = client.patch(f"/api/v1/users/{employee['id']}", json={"full_name": "Renamed"},
                     headers=employee["headers"])
    assert r.status_code == 200 and r.json["full_name"] == "Renamed"
    # Employee cannot update someone else or deactivate self
    assert client.patch(f"/api/v1/users/{engineer['id']}", json={"full_name": "Hax"},
                        headers=employee["headers"]).status_code == 403
    assert client.patch(f"/api/v1/users/{employee['id']}", json={"is_active": False},
                        headers=employee["headers"]).status_code == 403
    # Engineer (non-admin) cannot change is_active on others
    assert client.patch(f"/api/v1/users/{employee['id']}", json={"is_active": False},
                        headers=engineer["headers"]).status_code == 403


def test_last_admin_cannot_be_demoted(client, admin):
    r = client.patch(f"/api/v1/users/{admin['id']}/role", json={"role": "EMPLOYEE"},
                     headers=admin["headers"])
    assert r.status_code == 409


def test_conversation_ownership_isolation(client, employee, engineer):
    conv = client.post("/api/v1/chat/conversations", json={"title": "Mine"}, headers=employee["headers"]).json
    assert client.get(f"/api/v1/chat/conversations/{conv['id']}", headers=engineer["headers"]).status_code == 404
    assert client.get(f"/api/v1/chat/conversations/{conv['id']}", headers=employee["headers"]).status_code == 200
    assert client.delete(f"/api/v1/chat/conversations/{conv['id']}", headers=engineer["headers"]).status_code == 404
    assert client.delete(f"/api/v1/chat/conversations/{conv['id']}", headers=employee["headers"]).status_code == 200


def test_ticket_visibility_scoping(client, app, employee, engineer):
    other_id = make_user(app, "other@example.com", department="HR")
    from tests.conftest import auth_headers
    other_headers, _ = auth_headers(app, other_id)
    t = client.post("/api/v1/tickets", json={"title": "Printer", "description": "Broken"},
                    headers=employee["headers"]).json
    assert client.get(f"/api/v1/tickets/{t['id']}", headers=other_headers).status_code == 404
    assert client.get(f"/api/v1/tickets/{t['id']}", headers=engineer["headers"]).status_code == 200
    listed = client.get("/api/v1/tickets", headers=other_headers).json
    assert listed["total"] == 0
