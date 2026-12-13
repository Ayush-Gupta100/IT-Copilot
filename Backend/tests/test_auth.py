"""Authentication: registration hardening, login, rotation, logout, lockout hygiene."""
import uuid

from tests.conftest import PASSWORD


def test_register_creates_employee_even_if_role_supplied(client):
    r = client.post("/api/v1/auth/register", json={
        "email": "new@example.com", "password": PASSWORD, "full_name": "New User",
        "role": "ADMIN", "user_role": "ADMIN"})
    assert r.status_code == 201
    assert r.json["user"]["role"] == "EMPLOYEE"
    assert r.json["access_token"] and r.json["refresh_token"]


def test_register_duplicate_and_weak_password(client):
    client.post("/api/v1/auth/register", json={"email": "dup@example.com", "password": PASSWORD, "full_name": "D"})
    r = client.post("/api/v1/auth/register", json={"email": "dup@example.com", "password": PASSWORD, "full_name": "D2"})
    assert r.status_code == 409
    r = client.post("/api/v1/auth/register", json={"email": "weak@example.com", "password": "short", "full_name": "W"})
    assert r.status_code == 422
    r = client.post("/api/v1/auth/register", json={"email": "not-an-email", "password": PASSWORD, "full_name": "E"})
    assert r.status_code == 422


def test_login_success_and_failures(client, app, employee):
    ok = client.post("/api/v1/auth/login", json={"email": employee["email"], "password": PASSWORD})
    assert ok.status_code == 200
    bad = client.post("/api/v1/auth/login", json={"email": employee["email"], "password": "wrongpass9"})
    assert bad.status_code == 401
    assert bad.json["error"]["code"] == "unauthorized"
    unknown = client.post("/api/v1/auth/login", json={"email": "ghost@example.com", "password": PASSWORD})
    assert unknown.status_code == 401


def test_login_rate_limited(client, employee):
    for _ in range(5):
        client.post("/api/v1/auth/login", json={"email": employee["email"], "password": "wrongpass9"})
    r = client.post("/api/v1/auth/login", json={"email": employee["email"], "password": "wrongpass9"})
    assert r.status_code == 429


def test_inactive_account_cannot_login(client, app):
    from tests.conftest import make_user
    make_user(app, "disabled@example.com", active=False)
    r = client.post("/api/v1/auth/login", json={"email": "disabled@example.com", "password": PASSWORD})
    assert r.status_code == 403


def test_refresh_rotation_and_reuse_rejected(client):
    r = client.post("/api/v1/auth/register", json={
        "email": "rot@example.com", "password": PASSWORD, "full_name": "Rot"})
    refresh1 = r.json["refresh_token"]
    r2 = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert r2.status_code == 200
    assert r2.json["refresh_token"] != refresh1
    reuse = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh1})
    assert reuse.status_code == 401


def test_logout_revokes_access_and_refresh(client):
    r = client.post("/api/v1/auth/register", json={
        "email": "out@example.com", "password": PASSWORD, "full_name": "Out"})
    access, refresh = r.json["access_token"], r.json["refresh_token"]
    headers = {"Authorization": f"Bearer {access}"}
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200
    assert client.post("/api/v1/auth/logout", json={"refresh_token": refresh}, headers=headers).status_code == 200
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": refresh}).status_code == 401


def test_me_requires_valid_token(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_deactivated_user_existing_token_rejected(client, app):
    from tests.conftest import make_user
    uid = make_user(app, "gone@example.com")
    r = client.post("/api/v1/auth/login", json={"email": "gone@example.com", "password": PASSWORD})
    headers = {"Authorization": f"Bearer {r.json['access_token']}"}
    with app.app_context():
        from app.extensions import db
        from app.models.user import User
        user = db.session.get(User, uid)
        user.is_active = False
        db.session.commit()
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
