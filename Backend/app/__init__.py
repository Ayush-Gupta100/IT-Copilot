"""IT-Copilot Flask application factory (modular monolith).

Owns: auth, users, authorization, DB, conversations/messages, document
metadata, tickets, approvals, audit logs, AI-engine communication, rate
limiting, background-job coordination. LLM/RAG work is delegated to the
internal AI service via app.integrations.ai_engine — never done here.
"""
import os

from flask import Flask, g, jsonify
from sqlalchemy import text

from app.config import get_config
from app.core.exceptions import register_error_handlers
from app.core.logging import setup_logging
from app.core.middleware import register_middleware
from app.core.security import is_token_revoked
from app.extensions import cors, db, jwt, limiter, migrate


def create_app(config_name=None, config_overrides=None):
    cfg = get_config(config_name)
    app = Flask(__name__)
    app.config.from_object(cfg)
    if isinstance(cfg, type) and cfg.__name__ == "ProductionConfig":
        from app.config import validate_production_config
        validate_production_config(app.config)
    if config_overrides:
        app.config.update(config_overrides)
    setup_logging(app.config.get("LOG_LEVEL", "INFO"))
    register_middleware(app)
    register_error_handlers(app)

    # Rate limiting storage: Redis in prod/dev, in-memory in tests.
    if app.config.get("TESTING"):
        app.config["RATELIMIT_STORAGE_URI"] = "memory://"
    elif os.getenv("RATELIMIT_STORAGE_URI"):
        app.config["RATELIMIT_STORAGE_URI"] = os.getenv("RATELIMIT_STORAGE_URI")
    else:
        app.config["RATELIMIT_STORAGE_URI"] = app.config.get("REDIS_URL", "memory://")
    app.config["RATELIMIT_DEFAULT"] = app.config.get("RATE_LIMIT_DEFAULT", "100 per minute")
    app.config["RATELIMIT_HEADERS_ENABLED"] = True

    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
                  supports_credentials=False)
    limiter.init_app(app)

    @jwt.token_in_blocklist_loader
    def _check_blocklist(jwt_header, jwt_payload):
        return is_token_revoked(jwt_payload)

    def _jwt_error(message):
        return jsonify({"error": {"code": "unauthorized", "message": message,
                                   "correlation_id": getattr(g, "correlation_id", None), "details": {}}}), 401

    jwt.unauthorized_loader(lambda msg: _jwt_error("Missing or invalid Authorization header"))
    jwt.invalid_token_loader(lambda msg: _jwt_error("Invalid token"))
    jwt.expired_token_loader(lambda h, p: _jwt_error("Token has expired"))
    jwt.revoked_token_loader(lambda h, p: _jwt_error("Token has been revoked"))

    from app.api.v1 import register_v1
    register_v1(app)

    from app.openapi import build_openapi

    @app.get("/api/v1/openapi.json")
    def openapi_json():
        return jsonify(build_openapi())

    try:
        from flask_swagger_ui import get_swaggerui_blueprint

        swagger_bp = get_swaggerui_blueprint("/api/docs", "/api/v1/openapi.json",
                                             config={"app_name": "IT-Copilot Backend API"})
        app.register_blueprint(swagger_bp)
    except Exception:
        app.logger.warning("flask-swagger-ui unavailable; spec still served at /api/v1/openapi.json")

    @app.get("/health")
    def health():
        checks = {"status": "ok"}
        try:
            db.session.execute(text("SELECT 1"))
            checks["database"] = "ok"
        except Exception:
            checks["database"] = "error"
            checks["status"] = "degraded"
        try:
            import redis
            redis.Redis.from_url(app.config.get("REDIS_URL", "redis://localhost:6379/0"),
                                 socket_connect_timeout=1).ping()
            checks["redis"] = "ok"
        except Exception:
            checks["redis"] = "unavailable"
        return jsonify(checks), (200 if checks["database"] == "ok" else 503)

    from app.cli import register_commands
    register_commands(app)

    from app.tasks.celery_app import make_celery
    make_celery(app)

    os.makedirs(app.config.get("UPLOAD_FOLDER", "./uploads"), exist_ok=True)

    # Migrations own the schema outside tests (db upgrade in Docker/prod).
    if app.config.get("TESTING") and not os.getenv("IT_COPILOT_NO_CREATE_ALL"):
        with app.app_context():
            db.create_all()
    return app
