"""Request middleware: correlation IDs and security headers."""
import logging
import uuid

from flask import g, request


class CorrelationIdFilter(logging.Filter):
    def filter(self, record):
        record.correlation_id = getattr(g, "correlation_id", "-") if g else "-"
        return True


def register_middleware(app):
    for handler in logging.getLogger().handlers:
        handler.addFilter(CorrelationIdFilter())

    @app.before_request
    def _before():
        g.correlation_id = request.headers.get("X-Correlation-ID") or str(uuid.uuid4())

    @app.after_request
    def _after(response):
        if getattr(g, "correlation_id", None):
            response.headers["X-Correlation-ID"] = g.correlation_id
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        if request.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response
