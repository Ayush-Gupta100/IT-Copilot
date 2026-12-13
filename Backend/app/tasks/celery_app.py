"""Celery application factory (Redis broker, eager mode in tests/dev)."""
import logging
import ssl
from urllib.parse import urlsplit, urlunsplit

from celery import Celery


def _with_required_ssl(url):
    """kombu requires ssl_cert_reqs on rediss:// URLs (e.g. Upstash)."""
    if url and url.startswith("rediss://") and "ssl_cert_reqs" not in url:
        sep = "&" if "?" in url else "?"
        return f"{url}{sep}ssl_cert_reqs=CERT_REQUIRED"
    return url


def _masked(url):
    """Broker URL with password redacted, safe for logs."""
    try:
        parts = urlsplit(url)
        netloc = parts.netloc.rsplit("@", 1)[-1]
        if parts.username:
            user = f"{parts.username}:***@" if parts.password else f"{parts.username}@"
            netloc = user + netloc
        return urlunsplit(parts._replace(netloc=netloc))
    except Exception:
        return "<broker-url>"


def make_celery(app):
    celery = Celery(
        app.import_name,
        broker=_with_required_ssl(app.config["CELERY_BROKER_URL"]),
        backend=_with_required_ssl(app.config["CELERY_RESULT_BACKEND"]),
        include=["app.tasks.document_tasks", "app.tasks.maintenance_tasks", "app.tasks.notification_tasks"],
    )
    broker_url = app.config["CELERY_BROKER_URL"]
    backend_url = app.config["CELERY_RESULT_BACKEND"]
    celery.conf.update(
        # kombu/celery redis backends require explicit ssl_cert_reqs for rediss:// (e.g. Upstash)
        **({"broker_use_ssl": {"ssl_cert_reqs": ssl.CERT_REQUIRED}}
           if broker_url.startswith("rediss://") else {}),
        **({"redis_backend_use_ssl": {"ssl_cert_reqs": ssl.CERT_REQUIRED}}
           if backend_url.startswith("rediss://") else {}),
    )
    celery.conf.update(
        # Safety net: a worker child stuck in a native call (DB/HTTP) that
        # ignores time limits gets its unacked task redelivered after 5 min
        # instead of Redis' default 1-hour visibility timeout.
        broker_transport_options={"visibility_timeout": 300},
        task_serializer="json", result_serializer="json", accept_content=["json"],
        task_track_started=True, task_acks_late=True, worker_prefetch_multiplier=1,
        task_default_retry_delay=5, task_time_limit=600, task_soft_time_limit=540,
        task_always_eager=app.config.get("CELERY_TASK_ALWAYS_EAGER", False),
        task_eager_propagates=app.config.get("CELERY_TASK_EAGER_PROPAGATES", False),
        beat_schedule={
            "expire-approvals-hourly": {"task": "app.tasks.maintenance_tasks.expire_stale_approvals", "schedule": 3600.0},
            "cleanup-tokens-daily": {"task": "app.tasks.maintenance_tasks.cleanup_expired_tokens", "schedule": 86400.0},
        },
    )

    class ContextTask(celery.Task):
        def __call__(self, *args, **kwargs):
            with app.app_context():
                return super().__call__(*args, **kwargs)

    celery.Task = ContextTask
    app.extensions["celery"] = celery
    logging.getLogger(__name__).info("celery configured broker=%s eager=%s",
                                     _masked(app.config["CELERY_BROKER_URL"]), celery.conf.task_always_eager)
    return celery


def get_celery(app=None):
    from flask import current_app
    return (app or current_app).extensions["celery"]
