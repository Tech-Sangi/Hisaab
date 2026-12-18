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


# Brand colours from public/hisaab.svg: ledger green, the lime of the logo's bars, and a soft page tint.
GREEN, INK, MUTED, LIME, PAGE, LINE = "#1f5f41", "#163a2b", "#5b6f64", "#b5e33c", "#eef2ee", "#dde5de"
FONT = "Segoe UI,Helvetica,Arial,sans-serif"
URL_LINE = re.compile(r"https?://\S+")


def as_html(body: str, button: str | None = None, heading: str | None = None) -> str:
    """The plain-text body as a branded HTML email: logo, a white card, then a short footer.

    Each blank-line block becomes a paragraph and links are clickable. With a button label, a
    line that is nothing but a link becomes a large tappable button, and the address is repeated
    at the foot of the card for mail apps that block buttons. The closing "Hisaab" sign-off is
    dropped because the logo already says who it is from. Tables and inline styles only, since
    that is what Gmail and Outlook render reliably; the logo is a PNG on the site because Gmail
    doesn't show SVG, and its alt text keeps the header readable when images are off.
    """
    blocks = [block for block in body.strip().split("\n\n") if block.strip() != "Hisaab"]
    parts, fallback = [], None
    for block in blocks:
        lines = []
        for line in block.split("\n"):
            if button and URL_LINE.fullmatch(line.strip()):
                fallback = html.escape(line.strip(), quote=True)
                lines.append(
                    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 4px">'
                    f'<tr><td style="background:{GREEN};border-radius:10px">'
                    f'<a href="{fallback}" style="display:inline-block;padding:14px 28px;font-family:{FONT};'
                    f'font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">'
                    f"{html.escape(button)}</a></td></tr></table>"
                )
            else:
                text = html.escape(line)
                text = re.sub(
                    r"(https?://[^\s<]+)", rf'<a href="\1" style="color:{GREEN};font-weight:600">\1</a>', text
                )
                lines.append(text)
        parts.append(f'<div style="margin:0 0 16px">{"<br>".join(lines)}</div>')
    if fallback:
        parts.append(
            f'<div style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid {LINE};font-size:13px;'
            f'line-height:1.5;color:{MUTED}">Button not working? Copy this link into your browser:<br>'
            f'<a href="{fallback}" style="color:{GREEN};word-break:break-all">{fallback}</a></div>'
        )
    title = (
        f'<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;font-weight:700;color:{INK}">'
        f"{html.escape(heading)}</h1>"
        if heading
        else ""
    )
    # Inbox apps show the first text as a preview; make that the sentence after the greeting.
    preview = html.escape(blocks[1] if len(blocks) > 1 else blocks[0]).replace("\n", " ")
    logo = f"{settings.app_url.rstrip('/')}/email-logo.png"
    return (
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">'
        f"<title>{html.escape(heading or 'Hisaab')}</title></head>"
        f'<body style="margin:0;padding:0;background:{PAGE}">'
        f'<div style="display:none;max-height:0;overflow:hidden;opacity:0">{preview}</div>'
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{PAGE}">'
        '<tr><td align="center" style="padding:32px 12px">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">'
        # Header: the app icon and the name, left-aligned like the app's own top bar.
        '<tr><td style="padding:0 4px 18px">'
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
        f'<td style="vertical-align:middle"><img src="{html.escape(logo, quote=True)}" width="40" height="40" '
        f'alt="Hisaab" style="display:block;border:0;border-radius:10px"></td>'
        f'<td style="vertical-align:middle;padding-left:12px;font-family:{FONT};font-size:20px;font-weight:700;'
        f'color:{INK}">Hisaab</td></tr></table></td></tr>'
        # Card: a lime rule on top echoes the bars in the logo; everything else stays quiet.
        f'<tr><td style="background:#ffffff;border:1px solid {LINE};border-top:4px solid {LIME};border-radius:14px;'
        f'padding:32px 28px;font-family:{FONT};font-size:16px;line-height:1.6;color:{INK}">'
        f"{title}{''.join(parts)}</td></tr>"
        f'<tr><td style="padding:20px 8px 0;font-family:{FONT};font-size:12px;line-height:1.5;color:{MUTED};'
        'text-align:center">This is an automatic message about your Hisaab account.</td></tr>'
        "</table></td></tr></table></body></html>"
    )


def send_resend(
    to: str,
    subject: str,
    body: str,
    transport: httpx.BaseTransport | None = None,
    sleep=time.sleep,
    button: str | None = None,
) -> None:
    payload = {
        "from": settings.mail_from,
        "to": [to],
        "subject": subject,
        "text": body,
        "html": as_html(body, button, subject),
    }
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
    message.add_alternative(as_html(body, button, subject), subtype="html")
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
                "Body": {"Text": text, "Html": {"Data": as_html(body, button, subject), "Charset": "UTF-8"}},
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
