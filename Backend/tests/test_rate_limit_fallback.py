"""Rate limiter must fail open (in-memory fallback) when Redis is unreachable,
instead of turning a DNS/Redis blip into a 500 for every request."""
from flask import Flask, jsonify
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address


def test_limiter_fails_open_when_redis_unreachable():
    app = Flask(__name__)
    lim = Limiter(key_func=get_remote_address, storage_uri="redis://127.0.0.1:6399",
                  swallow_errors=True, in_memory_fallback_enabled=True)
    lim.init_app(app)

    @app.get("/ping")
    @lim.limit("5 per minute")
    def ping():
        return jsonify(ok=True)

    r = app.test_client().get("/ping")
    assert r.status_code == 200
    assert r.get_json()["ok"] is True
