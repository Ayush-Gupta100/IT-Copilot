"""Pytest fixtures: session app (SQLite StaticPool), per-test DB cleanup,
user factories, and a mock AI engine via httpx.MockTransport."""
import json

import httpx
import pytest

from app import create_app
from app.core.security import hash_password, issue_tokens
from app.extensions import db, limiter
from app.models.base import UserRole
from app.models.user import User

PASSWORD = "password123"


@pytest.fixture(scope="session")
def app():
    application = create_app("testing")
    yield application


@pytest.fixture(autouse=True)
def clean_db(app):
    with app.app_context():
        limiter.reset()
        for table in reversed(db.metadata.sorted_tables):
            db.session.execute(table.delete())
        db.session.commit()
        app.extensions.pop("ai_client", None)
    yield
    with app.app_context():
        db.session.remove()


@pytest.fixture
def client(app):
    return app.test_client()


def make_user(app, email, role=UserRole.EMPLOYEE, department="IT", password=PASSWORD, active=True, name="Test User"):
    with app.app_context():
        user = User(email=email, password_hash=hash_password(password), full_name=name,
                    role=role, department=department, is_active=active)
        db.session.add(user)
        db.session.commit()
        db.session.refresh(user)
        user_id = user.id
    return user_id


def auth_headers(app, user_id):
    with app.app_context():
        user = db.session.get(User, user_id)
        tokens = issue_tokens(user)
    return {"Authorization": f"Bearer {tokens['access_token']}"}, tokens


@pytest.fixture
def employee(app):
    uid = make_user(app, "employee@example.com")
    headers, _ = auth_headers(app, uid)
    return {"id": uid, "headers": headers, "email": "employee@example.com"}


@pytest.fixture
def engineer(app):
    uid = make_user(app, "engineer@example.com", role=UserRole.IT_ENGINEER)
    headers, _ = auth_headers(app, uid)
    return {"id": uid, "headers": headers, "email": "engineer@example.com"}


@pytest.fixture
def admin(app):
    uid = make_user(app, "admin@example.com", role=UserRole.ADMIN)
    headers, _ = auth_headers(app, uid)
    return {"id": uid, "headers": headers, "email": "admin@example.com"}


def default_ai_handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/health":
        return httpx.Response(200, json={"status": "ok", "version": "test"})
    if path == "/v1/chat":
        return httpx.Response(200, json={"content": "Mock AI answer.", "citations": []})
    if path == "/v1/chat/stream":
        body = ('data: {"type": "token", "content": "Hello "}\n\n'
                'data: {"type": "token", "content": "world"}\n\n'
                'data: {"type": "done"}\n\n')
        return httpx.Response(200, content=body.encode(), headers={"Content-Type": "text/event-stream"})
    if path == "/v1/documents/ingest":
        return httpx.Response(200, json={"ai_document_id": "ai-doc-1", "status": "PROCESSING"})
    if path.startswith("/v1/documents/") and request.method == "GET":
        return httpx.Response(200, json={"status": "READY"})
    if path == "/v1/actions/execute":
        return httpx.Response(200, json={"success": True, "detail": "executed"})
    return httpx.Response(404, json={"detail": "not found"})


@pytest.fixture
def mock_ai(app):
    """Install MockTransport; returns (captured_requests, set_handler)."""
    captured = []
    handler_box = {"fn": default_ai_handler}

    def handler(request):
        captured.append(request)
        return handler_box["fn"](request)

    app.config["AI_TRANSPORT"] = httpx.MockTransport(handler)
    app.extensions.pop("ai_client", None)

    def set_handler(fn):
        handler_box["fn"] = fn

    return captured, set_handler
