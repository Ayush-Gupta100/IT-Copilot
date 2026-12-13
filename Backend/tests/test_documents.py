"""Documents: upload validation, ingestion coordination, scoped visibility, deletion."""
import io

from tests.conftest import make_user, auth_headers
from app.models.base import UserRole


def _upload(client, headers, filename="notes.txt", content=b"hello", **form):
    data = {"file": (io.BytesIO(content), filename)}
    data.update(form)
    return client.post("/api/v1/documents", data=data, headers=headers, content_type="multipart/form-data")


def test_employee_cannot_upload_engineer_can(client, employee, engineer, mock_ai):
    assert _upload(client, employee["headers"]).status_code == 403
    r = _upload(client, engineer["headers"])
    assert r.status_code == 201
    # Eager celery ingestion ran against mock AI engine
    assert r.json["processing_status"] == "READY"
    assert r.json["ai_document_id"] == "ai-doc-1"
    status = client.get(f"/api/v1/documents/{r.json['id']}/status", headers=engineer["headers"])
    assert status.status_code == 200 and status.json["processing_status"] == "READY"


def test_disallowed_extension_rejected(client, engineer, mock_ai):
    r = _upload(client, engineer["headers"], filename="evil.exe", content=b"MZ")
    assert r.status_code == 422


def test_department_scoped_visibility(client, app, employee, engineer, mock_ai):
    doc = _upload(client, engineer["headers"], department="Finance",
                  classification="CONFIDENTIAL").json
    # Employee in IT cannot see Finance CONFIDENTIAL doc
    assert client.get(f"/api/v1/documents/{doc['id']}", headers=employee["headers"]).status_code == 404
    # Same-department employee can
    fin_id = make_user(app, "fin@example.com", department="Finance")
    fin_headers, _ = auth_headers(app, fin_id)
    assert client.get(f"/api/v1/documents/{doc['id']}", headers=fin_headers).status_code == 200
    listed = client.get("/api/v1/documents", headers=employee["headers"]).json
    assert all(d["id"] != doc["id"] for d in listed["items"])


def test_public_document_visible_to_all(client, employee, engineer, mock_ai):
    doc = _upload(client, engineer["headers"], department="HR", classification="PUBLIC").json
    assert client.get(f"/api/v1/documents/{doc['id']}", headers=employee["headers"]).status_code == 200


def test_delete_only_uploader_or_admin(client, app, employee, engineer, admin, mock_ai):
    doc = _upload(client, engineer["headers"]).json
    assert client.delete(f"/api/v1/documents/{doc['id']}", headers=employee["headers"]).status_code in (403, 404)
    assert client.delete(f"/api/v1/documents/{doc['id']}", headers=engineer["headers"]).status_code == 200
    assert client.get(f"/api/v1/documents/{doc['id']}", headers=engineer["headers"]).status_code == 404
