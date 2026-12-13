"""Structured logging with secret redaction and correlation IDs. Never log tokens/passwords/document content."""
import logging
import re
import sys

_SECRET_PATTERNS = [
    re.compile(r"(authorization\s*[:=]\s*(?:bearer\s+)?)[^\s,\"]+", re.I),
    re.compile(r"((?:password|secret|token|api[_-]?key)\s*[:=]\s*)[^\s,\"]+", re.I),
    re.compile(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+"),  # JWT shape
]


def redact(text: str) -> str:
    out = str(text)
    for pat in _SECRET_PATTERNS:
        out = pat.sub(r"\1***" if pat.groups else "***", out)
    return out


class RedactingFilter(logging.Filter):
    def filter(self, record):
        if record.args:
            record.args = tuple(redact(a) if isinstance(a, str) else a for a in record.args)
        if record.msg:
            record.msg = redact(record.msg)
        return True


def setup_logging(level="INFO"):
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s correlation_id=%(correlation_id)s %(message)s"))
    handler.addFilter(RedactingFilter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    return root
