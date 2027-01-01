"""Sign-in, registration, sign-out and password reset by email."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from sqlalchemy import delete, select

from .. import accounting as a, models as m, schemas as s
from .. import challenge as pow_check
from .. import emails as mail
from ..admin import CompanyExists, create_company
from ..config import settings
from ..deps import DB
from ..security import password_hash, verify_password
from ..session import (
    challenge_bits,
    client_ip,
    end_sessions,
    refuse_if_blocked,
    require_human,
    SIGNED_IN_HINT,
    session_token,
    start_session,
)

router = APIRouter()


@router.get("/api/v1/auth/options")
def auth_options(request: Request):
    google_on = bool(settings.google_client_id and settings.google_client_secret)
    return {
        "registration_enabled": request.app.state.registration_open,
        "demo_mode": settings.demo_mode,
        "google_enabled": google_on,
        # The public site's "Start free trial" buttons show only where a visitor can actually create a company.
        "trial_signup": request.app.state.registration_open or (google_on and settings.google_signup_enabled),
        "trial_days": settings.billing_trial_days,
    }


SIGNUP_CODE_MINUTES = 15
SIGNUP_CODE_TRIES = 5


def code_hash(salt: str, code: str) -> str:
    return hashlib.sha256(f"{salt}:{code}".encode()).hexdigest()


@router.post("/api/v1/auth/register", status_code=202)
def register(data: s.Register, request: Request, db: DB, tasks: BackgroundTasks):
    """Step 1 of self sign-up: email a 6-digit code. Nothing is created until the code comes back
    (register_confirm). The reply is the same whether or not the address already has an account, so
    sign-up never tells anyone which addresses use Hisaab; an existing account gets a heads-up email."""
    if not request.app.state.registration_open:
        raise HTTPException(403, "New workspaces are created by your administrator. Ask them for an account.")
    ip, email = client_ip(request), data.email.strip().lower()
    # Counted per address and connection, so someone else asking for codes can't lock you out of your own
    # sign-up; the wider per-address cap stops an inbox being flooded from many connections.
    asker = f"{email} {ip}"
    refuse_if_blocked(request, ("register", ip), ("register_account", asker), ("register_inbox", email))
    require_human(request, ip)
    request.app.state.limits["register"].fail(ip)
    request.app.state.limits["register_account"].fail(asker)
    request.app.state.limits["register_inbox"].fail(email)
    if db.scalar(select(m.User.id).where(m.User.email == email)):
        mail.queue(tasks, request, email, mail.signup_already_registered(email))
    else:
        # A new code replaces any earlier one, so only the latest email works. Only the code is kept: the
        # business, name and password come back with it (register_confirm), from whoever reads the email.
        db.execute(delete(m.PendingSignup).where(m.PendingSignup.email == email))
        code, salt = f"{secrets.randbelow(1_000_000):06d}", secrets.token_hex(16)
        db.add(
            m.PendingSignup(
                email=email,
                code_hash=code_hash(salt, code),
                salt=salt,
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=SIGNUP_CODE_MINUTES),
            )
        )
        mail.queue(tasks, request, email, mail.signup_code(data.name.strip(), code, SIGNUP_CODE_MINUTES))
    return {"email": email, "minutes": SIGNUP_CODE_MINUTES}


@router.post("/api/v1/auth/register/confirm", status_code=201)
def register_confirm(data: s.SignupConfirm, request: Request, response: Response, db: DB, tasks: BackgroundTasks):
    """Step 2: the right code creates the company, its Owner and the free trial, and signs them in. The
    details are the ones sent with the code, so a later sign-up by someone else for the same address
    can't choose the password of the account the address's owner opens."""
    if not request.app.state.registration_open:
        raise HTTPException(403, "New workspaces are created by your administrator. Ask them for an account.")
    ip, email, code = client_ip(request), data.email.strip().lower(), data.code.strip()
    refuse_if_blocked(request, ("signup_code", ip))
    # Locked, so wrong codes sent at the same moment are each counted against the five tries.
    pending = db.get(m.PendingSignup, email, with_for_update=True)
    expired = (
        pending is None
        or pending.attempts >= SIGNUP_CODE_TRIES
        or pending.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc)
    )
    if expired:
        request.app.state.limits["signup_code"].fail(ip)
        raise HTTPException(400, "This code has expired or was used too many times. Send a new code.")
    if not hmac.compare_digest(pending.code_hash, code_hash(pending.salt, code)):
        request.app.state.limits["signup_code"].fail(ip)
        pending.attempts += 1
        left = SIGNUP_CODE_TRIES - pending.attempts
        db.commit()
        if left == 0:
            raise HTTPException(400, "That code isn't right, and it can't be tried again. Send a new code.")
        raise HTTPException(
            400,
            f"That code isn't right. Check the latest email and try again ({left} {'try' if left == 1 else 'tries'} left).",
        )
    details = s.Register(company=data.company.strip(), name=data.name.strip(), email=email, password=data.password)
    db.delete(pending)
    try:
        user = create_company(db, details)
    except CompanyExists:
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    mail.queue(tasks, request, user.email, mail.welcome(user.name, details.company))
    return start_session(request, response, db, user)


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
    return start_session(request, response, db, user)


@router.post("/api/v1/auth/logout")
def logout(request: Request, response: Response, db: DB):
    token = session_token(request)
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
        mail.queue(tasks, request, user.email, mail.password_reset(user.name, user.email, link, minutes))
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
    mail.queue(tasks, request, user.email, mail.password_changed_by_reset(user.name, user.email))
    return {"email": user.email, "signed_out": True}
