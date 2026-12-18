"""Outgoing email for account messages (password reset and its confirmation).

MAIL_BACKEND chooses how messages leave:
  console  writes the message to the API log; development only, nothing is sent.
  resend   sends through Resend's HTTP API (RESEND_API_KEY). The production choice.
  smtp     sends through any provider's SMTP relay, using STARTTLS on port 587 by default.
  ses      sends through Amazon SES (SES_REGION) with the AWS role the API already runs as, so no
           key or password is stored anywhere. Used on AWS (infra/aws/template.yaml, docs/aws.md).
Tests pass an outbox list instead, and every message is appended to it.

Sending runs after the HTTP response (a background task), so a slow or failing provider
never delays the page or reveals whether an account exists. Failures are logged.
"""

import html
import logging
import re
import smtplib
import time
import uuid
from email.message import EmailMessage

import httpx

from .config import settings

logger = logging.getLogger("hisaab.mail")
RESEND_URL = "https://api.resend.com/emails"
RETRY_DELAYS = (1, 3)  # seconds before the second and third attempt on 429 or 5xx


GREEN, INK, MUTED = "#1f5f41", "#163a2b", "#5b6f64"
URL_LINE = re.compile(r"https?://\S+")


def as_html(body: str, button: str | None = None) -> str:
    """Plain-text body as simple HTML: one paragraph per blank-line block, links clickable.

    With a button label, a line that is nothing but a link becomes a large tappable button,
    with the address underneath in small type for mail apps that block buttons. Tables and
    inline styles only, because that is what email clients (Gmail, Outlook) render reliably.
    """
    paragraphs = []
    for block in body.split("\n\n"):
        lines = []
        for line in block.split("\n"):
            if button and URL_LINE.fullmatch(line.strip()):
                url = html.escape(line.strip(), quote=True)
                lines.append(
                    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 8px">'
                    f'<tr><td style="background:{GREEN};border-radius:8px">'
                    f'<a href="{url}" style="display:inline-block;padding:13px 24px;color:#ffffff;'
                    f'font-weight:600;text-decoration:none">{html.escape(button)}</a></td></tr></table>'
                    f'<span style="font-size:12px;color:{MUTED};word-break:break-all">'
                    f"Button not working? Paste this into your browser: {url}</span>"
                )
            else:
                text = html.escape(line)
                text = re.sub(
                    r"(https?://[^\s<]+)", rf'<a href="\1" style="color:{GREEN};font-weight:600">\1</a>', text
                )
                lines.append(text)
        paragraphs.append(f'<p style="margin:0 0 16px">{"<br>".join(lines)}</p>')
    return (
        f'<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;'
        f'color:{INK};max-width:520px">'
        f'<p style="margin:0 0 20px;font-size:18px;font-weight:700;color:{GREEN}">Hisaab</p>'
        f"{''.join(paragraphs)}</div>"
    )


def send_resend(
    to: str,
    subject: str,
    body: str,
    transport: httpx.BaseTransport | None = None,
    sleep=time.sleep,
    button: str | None = None,
) -> None:
    payload = {"from": settings.mail_from, "to": [to], "subject": subject, "text": body, "html": as_html(body, button)}
    # One key for every attempt, so a retry after a lost response can't send the email twice.
    headers = {"Authorization": f"Bearer {settings.resend_api_key}", "Idempotency-Key": str(uuid.uuid4())}
    with httpx.Client(timeout=15, transport=transport) as client:
        for attempt in range(len(RETRY_DELAYS) + 1):
            try:
                response = client.post(RESEND_URL, json=payload, headers=headers)
            except httpx.TransportError as error:
                response, failure = None, repr(error)
            else:
                if response.status_code < 300:
                    logger.info("email_sent provider=resend id=%s subject=%r", response.json().get("id"), subject)
                    return
                failure = f"status={response.status_code} body={response.text[:300]}"
            retryable = response is None or response.status_code == 429 or response.status_code >= 500
            if not retryable or attempt == len(RETRY_DELAYS):
                raise RuntimeError(f"Resend refused the email: {failure}")
            sleep(RETRY_DELAYS[attempt])


def send_smtp(to: str, subject: str, body: str, button: str | None = None) -> None:
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.mail_from, to, subject
    message.set_content(body)
    message.add_alternative(as_html(body, button), subtype="html")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
        if settings.smtp_starttls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


_ses_client = None


def send_ses(to: str, subject: str, body: str, client=None, button: str | None = None) -> None:
    global _ses_client
    if client is None:
        if _ses_client is None:
            import boto3  # part of the Lambda Python runtime; only this backend needs it
            from botocore.config import Config

            # Standard retries cover throttling and SES 5xx; short timeouts keep a stuck call from holding the request.
            config = Config(retries={"mode": "standard", "max_attempts": 3}, connect_timeout=5, read_timeout=15)
            _ses_client = boto3.client("sesv2", region_name=settings.ses_region, config=config)
        client = _ses_client
    text = {"Data": body, "Charset": "UTF-8"}
    reply = client.send_email(
        FromEmailAddress=settings.mail_from,
        Destination={"ToAddresses": [to]},
        Content={
            "Simple": {
                "Subject": {"Data": subject, "Charset": "UTF-8"},
                "Body": {"Text": text, "Html": {"Data": as_html(body, button), "Charset": "UTF-8"}},
            }
        },
    )
    logger.info("email_sent provider=ses id=%s subject=%r", reply.get("MessageId"), subject)


def send_email(to: str, subject: str, body: str, outbox: list | None = None, button: str | None = None) -> None:
    """Send one account email. `button` labels the body's link line as a button in the HTML part."""
    if outbox is not None:
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = settings.mail_from, to, subject
        message.set_content(body)
        outbox.append(message)
        return
    try:
        if settings.mail_backend == "resend":
            send_resend(to, subject, body, button=button)
        elif settings.mail_backend == "smtp":
            send_smtp(to, subject, body, button=button)
        elif settings.mail_backend == "ses":
            send_ses(to, subject, body, button=button)
        else:
            logger.warning("email (console backend, not sent)\nTo: %s\nSubject: %s\n\n%s", to, subject, body)
    except Exception:
        logger.exception("email_failed backend=%s subject=%r", settings.mail_backend, subject)


def check_mail_settings() -> None:
    """Refuse to start with a mail backend that can't work, instead of failing silently later."""
    backend = settings.mail_backend
    if backend not in {"console", "resend", "smtp", "ses"}:
        raise RuntimeError(f"MAIL_BACKEND must be console, resend, smtp or ses, not {backend!r}")
    if backend == "resend" and not settings.resend_api_key.startswith("re_"):
        raise RuntimeError("MAIL_BACKEND=resend needs RESEND_API_KEY (it starts with re_)")
    if backend == "smtp" and not settings.smtp_host:
        raise RuntimeError("MAIL_BACKEND=smtp needs SMTP_HOST")
    if backend != "console" and "@localhost" in settings.mail_from:
        raise RuntimeError("Set MAIL_FROM to an address on a domain you've verified with your email provider")
    if backend == "console":
        logger.warning("MAIL_BACKEND=console: password reset emails are written to this log, not sent")
