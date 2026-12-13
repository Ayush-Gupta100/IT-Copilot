"""Health, OpenAPI, error envelope, admin endpoints."""
from tests.conftest import make_user


def test_health_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json["database"] == "ok"


def test_openapi_spec_covers_contract(client):
    spec = client.get("/api/v1/openapi.json").json
    for path in ["/api/v1/auth/login", "/api/v1/chat/conversations/{id}/messages",
                 "/api/v1/chat/conversations/{id}/stream", "/api/v1/documents",
                 "/api/v1/tickets", "/api/v1/approvals/{id}/approve", "/api/v1/admin/analytics"]:
        assert path in spec["paths"], path
    assert client.get("/api/docs/").status_code == 200


def test_error_envelope_shape(client):
    r = client.get("/api/v1/users/does-not-exist", headers={})
    assert r.status_code in (401, 404)
    assert r.json["error"]["code"]
    assert "correlation_id" in r.json["error"]
    assert r.headers.get("X-Correlation-ID")


def test_admin_analytics_and_audit(client, admin, employee):
    client.post("/api/v1/auth/login", json={"email": employee["email"], "password": "password123"})
    r = client.get("/api/v1/admin/analytics", headers=admin["headers"])
    assert r.status_code == 200
    assert r.json["users_by_role"].get("EMPLOYEE", 0) >= 1
    logs = client.get("/api/v1/admin/audit-logs", headers=admin["headers"]).json
    assert logs["total"] >= 1
    assert all("password" not in str(item).lower() for item in logs["items"])
    metrics = client.get("/api/v1/admin/agent-metrics", headers=admin["headers"])
    assert metrics.status_code == 200
    assert "ai_engine" in metrics.json
