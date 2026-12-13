"""Email notification task. Uses SMTP_URL when configured; otherwise logs-and-skips
(recorded as skipped, never silently pretends delivery)."""
import logging
import os
import smtplib
from email.message import EmailMessage
from urllib.parse import urlparse

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, name="app.tasks.notification_tasks.send_email_notification", max_retries=2, retry_backoff=True)
def send_email_notification(self, to: str, subject: str, body: str):
    smtp_url = os.getenv("SMTP_URL", "")
    if not smtp_url:
        logger.info("email skipped (SMTP_URL unset) to=%s subject=%s", to, subject)
        return {"status": "skipped", "reason": "smtp_not_configured"}
    parsed = urlparse(smtp_url)
    msg = EmailMessage()
    msg["From"] = os.getenv("SMTP_FROM", "noreply@itcopilot.local")
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(parsed.hostname, parsed.port or 25, timeout=10) as smtp:
            if parsed.username:
                smtp.login(parsed.username, parsed.password or "")
            smtp.send_message(msg)
        return {"status": "sent"}
    except Exception as exc:
        logger.warning("email send failed to=%s: %s", to, type(exc).__name__)
        raise self.retry(exc=exc)  # bounded by max_retries
