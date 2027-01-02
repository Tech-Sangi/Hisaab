"""The public "Send us a message" form on the contact page (once "Book a demo"; the route keeps its name so
older pages still work). Each message is emailed to Tech Sangi.

Nothing is stored: the email is the record. The form is open to anyone, so it gets the same
protection as password reset: a per-address limit on every request and the invisible bot check.
"""

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from .. import schemas as s
from ..config import settings
from ..mailer import send_email
from ..session import client_ip, refuse_if_blocked, require_human

router = APIRouter()

CONSOLE_INBOX = "demo-requests@localhost"  # console backend only: the message is written to the log


def demo_inbox() -> str | None:
    if settings.demo_request_to:
        return settings.demo_request_to
    return CONSOLE_INBOX if settings.mail_backend == "console" else None


@router.post("/api/v1/demo-requests", status_code=202)
def request_demo(data: s.DemoRequest, request: Request, tasks: BackgroundTasks):
    ip = client_ip(request)
    refuse_if_blocked(request, ("demo_ip", ip))
    require_human(request, ip)
    inbox = demo_inbox()
    if not inbox:
        raise HTTPException(503, "The form isn't taking requests right now. Contact Tech Sangi at techsangi.com.np.")
    request.app.state.limits["demo_ip"].fail(ip)
    lines = [
        f"Name: {data.name}",
        f"Business: {data.business}",
        f"Email: {data.email or 'not given'}",
        f"Phone: {data.phone or 'not given'}",
        f"Sells: {data.sells or 'not given'}",
        f"People who will use Hisaab: {data.people or 'not given'}",
        f"Plan: {data.plan or 'not given'}",
    ]
    body = "A message from the Hisaab contact page.\n\n" + "\n".join(lines)
    if data.message:
        body += f"\n\nMessage:\n{data.message}"
    reply = data.email or data.phone
    body += f"\n\nReply to {reply}."
    tasks.add_task(send_email, inbox, f"Website enquiry: {data.business}", body, request.app.state.outbox)
    return {"detail": "Thanks. Tech Sangi will reply to you soon."}
