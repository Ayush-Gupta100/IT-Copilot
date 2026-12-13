"""Domain exceptions and the consistent API error envelope."""
from flask import g, jsonify


class ApiError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message, code=None, status_code=None, details=None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code
        self.details = details or {}

    def to_dict(self):
        return {"error": {"code": self.code, "message": self.message,
                          "correlation_id": getattr(g, "correlation_id", None),
                          "details": self.details}}


class ValidationError(ApiError):
    status_code = 422
    code = "validation_error"


class UnauthorizedError(ApiError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(ApiError):
    status_code = 403
    code = "forbidden"


class NotFoundError(ApiError):
    status_code = 404
    code = "not_found"


class ConflictError(ApiError):
    status_code = 409
    code = "conflict"


class AIServiceError(ApiError):
    status_code = 502
    code = "ai_service_error"


class ServiceUnavailableError(ApiError):
    status_code = 503
    code = "service_unavailable"


def error_response(err: ApiError):
    return jsonify(err.to_dict()), err.status_code


def register_error_handlers(app):
    from pydantic import ValidationError as PydanticValidationError
    from sqlalchemy.exc import IntegrityError
    from werkzeug.exceptions import HTTPException as WerkzeugHTTP

    @app.errorhandler(ApiError)
    def handle_api(err):
        if err.status_code >= 500:
            app.logger.error("api_error %s %s", err.code, err.message)
        return error_response(err)

    @app.errorhandler(PydanticValidationError)
    def handle_pydantic(err):
        fields = []
        for e in err.errors(include_url=False):
            clean = dict(e)
            if isinstance(clean.get("ctx"), dict):
                clean["ctx"] = {k: str(v) for k, v in clean["ctx"].items()}
            clean["loc"] = [str(part) for part in clean.get("loc", [])]
            fields.append(clean)
        return error_response(ValidationError("Request validation failed", details={"fields": fields}))

    @app.errorhandler(IntegrityError)
    def handle_integrity(err):
        db_session = app.extensions["sqlalchemy"].session
        db_session.rollback()
        app.logger.warning("integrity_error: %s", err.orig)
        return error_response(ConflictError("Resource already exists or conflicts with existing data"))

    @app.errorhandler(WerkzeugHTTP)
    def handle_http(err):
        mapping = {400: ("bad_request", "Bad request"), 404: ("not_found", "Resource not found"),
                   405: ("method_not_allowed", "Method not allowed"), 429: ("rate_limited", "Rate limit exceeded")}
        code, msg = mapping.get(err.code, ("http_error", err.name))
        return jsonify({"error": {"code": code, "message": msg,
                                   "correlation_id": getattr(g, "correlation_id", None), "details": {}}}), err.code

    @app.errorhandler(Exception)
    def handle_unexpected(err):
        app.logger.exception("unhandled_error: %s", type(err).__name__)
        return jsonify({"error": {"code": "internal_error", "message": "Internal server error",
                                   "correlation_id": getattr(g, "correlation_id", None), "details": {}}}), 500
