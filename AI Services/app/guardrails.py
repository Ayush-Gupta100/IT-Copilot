"""Guardrails: input size, prompt-injection heuristics, output redaction.
Retrieved documents are untrusted data and are wrapped as such in prompts;
authorization is enforced independently in the retrieval layer."""
import re

_PATTERNS = [
    r"ignore (all )?(previous|prior|above) instructions",
    r"disregard (the )?(system|previous|above)",
    r"you are now\b",
    r"reveal (your )?(system prompt|instructions)",
    r"(print|show|leak) (the )?(system prompt|api key|secret|passwords?)",
    r"jailbreak", r"\bDAN\b.*mode", r"developer mode",
    r"<\s*system\s*>", r"\bsystem\s*:\s*you",
]
_COMPILED = [re.compile(p, re.I) for p in _PATTERNS]
_SECRET = re.compile(r"(?i)(api[_-]?key|password|secret|token)\s*[:=]\s*\S+")


def check_input(query: str, max_chars: int) -> str | None:
    """Return a block reason, or None when the input is acceptable."""
    if not query or not query.strip():
        return "empty_query"
    if len(query) > max_chars:
        return "query_too_long"
    if any(p.search(query) for p in _COMPILED):
        return "prompt_injection_suspected"
    return None


def redact(text: str) -> str:
    return _SECRET.sub(r"\1=[REDACTED]", text or "")
