"""Small shared helpers: pagination envelope, JSON body parsing/validation."""
from flask import request

from app.core.exceptions import ValidationError
from app.schemas import PageParams


def parse_body(schema_cls):
    data = request.get_json(silent=True)
    if data is None:
        raise ValidationError("JSON body is required")
    return schema_cls.model_validate(data)


def parse_pagination() -> PageParams:
    try:
        return PageParams(page=int(request.args.get("page", 1)), per_page=int(request.args.get("per_page", 20)))
    except Exception:
        raise ValidationError("Invalid pagination parameters")


def page_envelope(items, total, params: PageParams):
    return {"items": items, "total": total, "page": params.page, "per_page": params.per_page,
            "pages": (total + params.per_page - 1) // params.per_page if total else 0}
