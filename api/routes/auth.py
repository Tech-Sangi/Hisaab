"""Sign-in, registration, sign-out and password reset by email."""

from datetime import datetime, timedelta, timezone
import hashlib
import secrets

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from sqlalchemy import delete, select

from .. import accounting as a, models as m, schemas as s
from .. import challenge as pow_check
from ..admin import CompanyExists, create_company
from ..config import settings
from ..deps import DB
from ..mailer import send_email
from ..security import new_session, password_hash, verify_password
from ..session import (
    challenge_bits,
    client_ip,
    end_sessions,
    refuse_if_blocked,
    require_human,
    SIGNED_IN_HINT,
    session_cookie,
    user_info,
)

router = APIRouter()


@router.get("/api/v1/auth/options")
def auth_options(request: Request):
    return {"registration_enabled": request.app.state.registration_open, "demo_mode": settings.demo_mode}


@router.post("/api/v1/auth/register", status_code=201)
def register(data: s.Register, request: Request, response: Response, db: DB):
    if not request.app.state.registration_open:
        raise HTTPException(403, "New workspaces are created by your administrator. Ask them for an account.")
    refuse_if_blocked(request, ("register", client_ip(request)))
    require_human(request, client_ip(request))
    request.app.state.limits["register"].fail(client_ip(request))
    try:
        user = create_company(db, data)
    except CompanyExists:
        raise HTTPException(409, "A conflicting record already exists. Refresh and check for duplicates.")
    session_cookie(request, response, new_session(db, user, settings.session_hours))
    return user_info(db, user)


@router.get("/api/v1/auth/challenge")
def auth_challenge(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    if not request.app.state.challenge["enabled"]:
        return {"challenge": "", "bits": 0, "expires_in": 0}
    return pow_check.issue(request.app.state.challenge["secret"], challenge_bits(request, client_ip(request)))


@router.post("/api/v1/auth/login")
def login(data: s.Login, request: Request, response: Response, db: DB):
    ip, account = client_ip(request), data.email.lower()
    refuse_if_blocked(request, ("ip", ip), ("account", account))
    require_human(request, ip)
    user = db.scalar(select(m.User).where(m.User.email == account, m.User.active == True))
    valid = (
        verify_password(data.password, user.password_hash)
        if user
        else verify_password(data.password, "scrypt$missing$" + "0" * 128)
    )
    if not user or not valid:
        request.app.state.limits["ip"].fail(ip)
        request.app.state.limits["account"].fail(account)
        raise HTTPException(401, "Email or password is incorrect")
    request.app.state.limits["account"].clear(account)
    session_cookie(request, response, new_session(db, user, settings.session_hours))
    return user_info(db, user)


@router.post("/api/v1/auth/logout")
def logout(request: Request, response: Response, db: DB):
    token = request.cookies.get("hisaab_session")
    if token:
        auth = db.get(m.AuthSession, hashlib.sha256(token.encode()).hexdigest())
        if auth:
            db.delete(auth)
    response.delete_cookie("hisaab_session", path="/")
    response.delete_cookie(SIGNED_IN_HINT, path="/")
    return {"signed_out": True}


# Password reset by email. The request answers the same way whether or not the
# email has an account, and the email is sent after the response, so neither the
# message nor the timing tells anyone which addresses are registered.


def reset_lookup(db, token):
    record = db.get(m.PasswordResetToken, hashlib.sha256(token.encode()).hexdigest())
    if record and record.expires_at.replace(tzinfo=timezone.utc) > datetime.now(timezone.utc):
        user = db.get(m.User, record.user_id)
        if user and user.active:
            return record, user
    return None, None


def invalid_reset(request):
    request.app.state.limits["reset_token"].fail(client_ip(request))
    return HTTPException(400, "This reset link has expired or was already used. Request a new link.")


@router.post("/api/v1/auth/password-reset", status_code=202)
def request_password_reset(data: s.ResetRequest, request: Request, tasks: BackgroundTasks, db: DB):
    ip, account = client_ip(request), data.email.strip().lower()
    refuse_if_blocked(request, ("reset_ip", ip), ("reset_account", account))
    require_human(request, ip)
    request.app.state.limits["reset_ip"].fail(ip)
    request.app.state.limits["reset_account"].fail(account)
    user = db.scalar(select(m.User).where(m.User.email == account, m.User.active == True))
    if user:
        # A new link replaces any earlier one, so only the latest email works.
        db.execute(delete(m.PasswordResetToken).where(m.PasswordResetToken.user_id == user.id))
        token = secrets.token_urlsafe(32)
        minutes = settings.password_reset_minutes
        db.add(
            m.PasswordResetToken(
                token_hash=hashlib.sha256(token.encode()).hexdigest(),
                user_id=user.id,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=minutes),
            )
        )
        # The token travels in the URL fragment, which browsers never send to a server or in a Referer.
        link = f"{settings.app_url.rstrip('/')}/reset-password#token={token}"
        body = (
            f"Hello {user.name},\n\nWe received a request to reset the password for your Hisaab account ({user.email}).\n\n"
            f"Choose a new password here. The link works once, for {minutes} minutes:\n{link}\n\n"
            "If you didn't ask for this, ignore this email. Your password stays the same.\n\nHisaab"
        )
        tasks.add_task(send_email, user.email, "Reset your Hisaab password", body, request.app.state.outbox)
    return {
        "detail": "If an account uses that email, a reset link is on its way.",
        "minutes": settings.password_reset_minutes,
    }


@router.post("/api/v1/auth/password-reset/check")
def check_password_reset(data: s.ResetToken, request: Request, db: DB):
    refuse_if_blocked(request, ("reset_token", client_ip(request)))
    record, user = reset_lookup(db, data.token)
    if not record:
        raise invalid_reset(request)
    return {"email": user.email}


@router.post("/api/v1/auth/password-reset/confirm")
def confirm_password_reset(data: s.ResetConfirm, request: Request, tasks: BackgroundTasks, db: DB):
    refuse_if_blocked(request, ("reset_token", client_ip(request)))
    record, user = reset_lookup(db, data.token)
    if not record:
        raise invalid_reset(request)
    # Claim the token by deleting it; of two simultaneous submissions only one deletes a row.
    claimed = db.execute(
        delete(m.PasswordResetToken).where(m.PasswordResetToken.token_hash == record.token_hash)
    ).rowcount
    if claimed != 1:
        raise invalid_reset(request)
    db.execute(delete(m.PasswordResetToken).where(m.PasswordResetToken.user_id == user.id))
    user.password_hash = password_hash(data.password)
    end_sessions(db, user.id)
    a.audit(db, user, "user.password_reset_by_email", user.id)
    request.app.state.limits["account"].clear(user.email)
    when = datetime.now(timezone(timedelta(hours=5, minutes=45))).strftime("%d %b %Y at %H:%M")
    body = (
        f"Hello {user.name},\n\nThe password for your Hisaab account ({user.email}) was changed on {when}, Nepal time. "
        "You've been signed out on every device.\n\n"
        "If you didn't make this change, contact your company's Owner or Hisaab support straight away.\n\nHisaab"
    )
    tasks.add_task(send_email, user.email, "Your Hisaab password was changed", body, request.app.state.outbox)
    return {"email": user.email, "signed_out": True}
