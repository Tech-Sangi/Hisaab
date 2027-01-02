"""The Tech Sangi admin team, managed from inside the super admin panel.

Who can do what (all checked here, on the server):
- Any admin past the panel's gate sees the team: active and removed admins and pending invitations.
- Inviting, removing an admin and resetting another admin's authenticator change who can reach every
  company's data, so they need an admin who has an authenticator, and a fresh code from it (or a
  recovery code) in the same request. The 12-hour panel window alone isn't enough.
- Nobody removes or resets themselves here; their own authenticator is under "Your sign-in".

Onboarding: an invitation is emailed as a one-time link (only its SHA-256 is stored; the token travels
in the URL fragment, as password reset links do). The invitee opens it without being signed in, sets
up an authenticator and enters a code from it. Someone who already has a Hisaab account accepts from a
browser signed in to that account through the normal sign-in (password with its bot check and limits,
or Google), so the link never becomes a second place to try that account's password. Someone new
chooses a password and passes the same bot check as registering. Only then does the grant exist, always with
require_two_factor, so nobody joins the team without an authenticator. The link expires in 72 hours.
A new account gets its own empty workspace, the same as signing up, because every Hisaab sign-in
belongs to a company.

Every step is in platform_audit: invitations, cancellations, acceptances, failed acceptance attempts
(with an empty admin_id, since the person isn't an admin yet), removals and resets.
"""

import hashlib
import secrets
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from .. import billing, emails as mail, models as m, totp
from ..config import settings
from ..deps import DB
from ..admin import CompanyExists, create_company
from ..schemas import Register
from ..security import authenticated
from ..session import client_ip, end_sessions, refuse_if_blocked, require_human
from .billing import stamp
from .platform import ADMIN, NOT_FOUND, admin_row, check_code, record

router = APIRouter()  # the panel's side: /api/v1/admin/team...
join_router = APIRouter()  # the invitee's side, before they are an admin: /api/v1/admin-invite/...

INVITE_HOURS = 72
EMAIL = r"^[^\s@]+@[^\s@]+\.[^\s@]+$"


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def one_line(value: str) -> str:
    return " ".join(value.split())


# ---- The panel's side ------------------------------------------------------------------------------------------


def team_manager(request: Request, db: DB, admin=ADMIN):
    """An admin who may change the team: past the gate, and with an authenticator of their own."""
    if not admin_row(db, admin).totp_secret:
        raise HTTPException(403, "Set up an authenticator under Your sign-in before you manage the admin team.")
    return admin


MANAGER = Depends(team_manager)


class Confirmed(BaseModel):
    """A change to the team: a reason for the audit trail and a fresh authenticator or recovery code."""

    model_config = {"extra": "forbid", "str_strip_whitespace": True}
    reason: str = Field(min_length=5, max_length=300)
    code: str = Field(min_length=6, max_length=20)

    @field_validator("reason")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = one_line(value)
        if len(value) < 5:
            raise ValueError("Write a short reason; it is kept in the audit trail")
        return value


class Invite(Confirmed):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=254, pattern=EMAIL)

    @field_validator("email")
    @classmethod
    def lower(cls, value: str) -> str:
        return value.lower()


def invite_state(row) -> str:
    if row.status == "pending" and billing.aware(row.expires_at) <= billing.now():
        return "expired"
    return row.status


def expire_invites(db, email=None):
    """Mark lapsed invitations expired and drop their encrypted authenticator keys. Pending invitations are
    few, so this runs on every team listing, new invitation and link check."""
    query = select(m.PlatformAdminInvite).where(m.PlatformAdminInvite.status == "pending")
    if email:
        query = query.where(m.PlatformAdminInvite.email == email)
    lapsed = [row.id for row in db.scalars(query).all() if invite_state(row) == "expired"]
    if lapsed:
        # Conditional on still being pending: an acceptance committing at the same moment keeps its status.
        db.execute(
            update(m.PlatformAdminInvite)
            .where(m.PlatformAdminInvite.id.in_(lapsed), m.PlatformAdminInvite.status == "pending")
            .values(status="expired", finished_at=billing.now(), pending_secret=None)
            .execution_options(synchronize_session=False)
        )
        db.expire_all()


def cancel_invites_from(db, admin_id):
    """An admin who loses access can't leave invitations behind that still work."""
    # One conditional UPDATE: an invitation accepted in the meantime is left as accepted (and accepting one
    # locks the inviter's row first, so it waits for this removal and then finds the inviter gone).
    pending = (m.PlatformAdminInvite.invited_by == admin_id) & (m.PlatformAdminInvite.status == "pending")
    ids = list(db.scalars(select(m.PlatformAdminInvite.id).where(pending).with_for_update()).all())
    if ids:
        db.execute(
            update(m.PlatformAdminInvite)
            .where(pending, m.PlatformAdminInvite.id.in_(ids))
            .values(status="cancelled", finished_at=billing.now(), pending_secret=None)
            .execution_options(synchronize_session=False)
        )
    return ids


def invite_out(row, names) -> dict:
    return {
        "id": row.id,
        "name": row.name,
        "email": row.email,
        "note": row.note,
        "status": invite_state(row),
        "invited_by": names.get(row.invited_by, "Former admin"),
        "created_at": stamp(row.created_at),
        "expires_at": stamp(row.expires_at),
        "authenticator_started": row.pending_secret is not None,
    }


@router.get("/api/v1/admin/team")
def team(request: Request, db: DB, admin=ADMIN):
    expire_invites(db)
    rows = db.execute(
        select(m.PlatformAdmin, m.User).join(m.User, m.User.id == m.PlatformAdmin.user_id).order_by(m.User.name)
    ).all()
    invites = db.scalars(
        select(m.PlatformAdminInvite)
        .where(
            (m.PlatformAdminInvite.status == "pending")
            | (
                (m.PlatformAdminInvite.status == "expired")
                & (m.PlatformAdminInvite.expires_at > billing.now() - timedelta(days=14))
            )
        )
        .order_by(m.PlatformAdminInvite.created_at.desc())
        .limit(100)
    ).all()
    ids = {a.invited_by for a, _ in rows if a.invited_by} | {i.invited_by for i in invites}
    names = dict(db.execute(select(m.User.id, m.User.name).where(m.User.id.in_(ids))).all())
    record(db, request, admin, "team.viewed")
    return {
        "you": admin.id,
        "you_can_manage": bool(admin_row(db, admin).totp_secret),
        "admins": [
            {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "active": row.active and user.active,
                "two_factor": bool(row.totp_secret),
                "two_factor_required": row.require_two_factor,
                "granted_at": stamp(row.granted_at),
                "invited_by": names.get(row.invited_by) if row.invited_by else None,
                "note": row.note,
            }
            for row, user in rows
        ],
        "invites": [invite_out(i, names) for i in invites],
    }


@router.post("/api/v1/admin/team/invites", status_code=201)
def invite(data: Invite, request: Request, tasks: BackgroundTasks, db: DB, admin=MANAGER):
    billing._subkey("totp")  # 503 now, not when the invitee is scanning, if the server has no key
    user = db.scalar(select(m.User).where(m.User.email == data.email))
    if user and admin_row(db, user):
        raise HTTPException(409, f"{data.email} is already on the admin team.")
    if user and not user.active:
        raise HTTPException(409, f"The Hisaab account for {data.email} is turned off, so it can't be invited.")
    expire_invites(db, data.email)
    waiting = f"{data.email} already has an invitation waiting. Cancel it to send a new one."
    if db.scalar(
        select(m.PlatformAdminInvite.id).where(
            m.PlatformAdminInvite.email == data.email, m.PlatformAdminInvite.status == "pending"
        )
    ):
        raise HTTPException(409, waiting)
    # Checked last, so a refusal above doesn't roll back (and so hand back) a spent code.
    check_code(db, request, admin, data.code)
    token = secrets.token_urlsafe(32)
    row = m.PlatformAdminInvite(
        token_hash=token_hash(token),
        email=data.email,
        name=one_line(data.name),
        note=data.reason[:200],
        invited_by=admin.id,
        status="pending",
        expires_at=billing.now() + timedelta(hours=INVITE_HOURS),
    )
    try:
        # One waiting invitation per address, enforced by a partial unique index (020), so two admins
        # inviting the same person at the same moment can't both send a working link.
        with db.begin_nested():
            db.add(row)
            db.flush()
    except IntegrityError:
        raise HTTPException(409, waiting) from None
    record(
        db,
        request,
        admin,
        "team.invited",
        target=row.id,
        details={"email": data.email, "name": row.name, "reason": data.reason, "has_account": user is not None},
    )
    link = f"{settings.app_url.rstrip('/')}/admin-invite#token={token}"
    mail.queue(tasks, request, data.email, mail.admin_invite(row.name, admin.name, link, INVITE_HOURS))
    return invite_out(row, {admin.id: admin.name})


class Cancel(BaseModel):
    model_config = {"extra": "forbid"}
    reason: str = Field(default="", max_length=200)


@router.post("/api/v1/admin/team/invites/{invite_id}/cancel")
def cancel_invite(invite_id: str, data: Cancel, request: Request, db: DB, admin=MANAGER):
    """Cancelling only takes access away, so it needs no code."""
    row = db.scalar(select(m.PlatformAdminInvite).where(m.PlatformAdminInvite.id == invite_id).with_for_update())
    if not row:
        raise HTTPException(404, "That invitation was not found")
    if row.status != "pending":
        raise HTTPException(409, f"This invitation was already {row.status}.")
    row.status, row.finished_at, row.pending_secret = "cancelled", billing.now(), None
    record(
        db,
        request,
        admin,
        "team.invite_cancelled",
        target=row.id,
        details={"email": row.email, "reason": one_line(data.reason)},
    )
    return {"id": row.id, "status": row.status}


def other_admin(db, admin, user_id):
    """Lock the acting admin's row and the target's, always in the same order, so two admins acting on each
    other at once queue up instead of deadlocking; then check both are still on the team. Without the
    re-check, two admins removing each other at the same moment could both succeed."""
    if user_id == admin.id:
        raise HTTPException(409, "You can't do this to your own admin access. Ask another admin.")
    rows = {
        r.user_id: r
        for r in db.scalars(
            select(m.PlatformAdmin)
            .where(m.PlatformAdmin.user_id.in_([admin.id, user_id]))
            .order_by(m.PlatformAdmin.user_id)
            .with_for_update()
            .execution_options(populate_existing=True)  # read them again now that they're locked
        ).all()
    }
    if admin.id not in rows or not rows[admin.id].active:
        raise HTTPException(404, NOT_FOUND)
    row = rows.get(user_id)
    if not row or not row.active:
        raise HTTPException(404, "That admin was not found")
    return row, db.get(m.User, user_id)


def close_sessions(db, user_id):
    """Every browser of theirs must pass the panel's gate again."""
    db.execute(m.AuthSession.__table__.update().where(m.AuthSession.user_id == user_id).values(admin_verified_at=None))


@router.post("/api/v1/admin/team/{user_id}/remove")
def remove_admin(user_id: str, data: Confirmed, request: Request, tasks: BackgroundTasks, db: DB, admin=MANAGER):
    row, user = other_admin(db, admin, user_id)
    check_code(db, request, admin, data.code)
    row.active = False
    cancelled = cancel_invites_from(db, user_id)
    row.totp_secret, row.recovery_hashes, row.last_totp_step = None, [], 0  # a new invite means a new authenticator
    close_sessions(db, user_id)
    record(
        db,
        request,
        admin,
        "team.removed",
        target=user_id,
        details={"email": user.email, "reason": data.reason, "invites_cancelled": cancelled},
    )
    mail.queue(tasks, request, user.email, mail.admin_access_removed(user.name, admin.name, data.reason))
    return {"id": user_id, "active": False}


@router.post("/api/v1/admin/team/{user_id}/reset-two-factor")
def reset_two_factor(user_id: str, data: Confirmed, request: Request, tasks: BackgroundTasks, db: DB, admin=MANAGER):
    """For a lost phone. They keep their access, but the panel stays closed until they set up a new one."""
    row, user = other_admin(db, admin, user_id)
    check_code(db, request, admin, data.code)
    row.totp_secret, row.recovery_hashes, row.last_totp_step = None, [], 0
    row.require_two_factor = True
    # Sign them out everywhere: whoever holds one of their sessions (a stolen cookie) must not be able to set
    # up the new authenticator. They sign in again with their password, then set it up.
    end_sessions(db, user_id)
    request.app.state.limits["totp"].clear(user_id)
    request.app.state.limits["totp_day"].clear(user_id)
    record(
        db,
        request,
        admin,
        "team.two_factor_reset",
        target=user_id,
        details={"email": user.email, "reason": data.reason},
    )
    mail.queue(tasks, request, user.email, mail.admin_authenticator_reset(user.name, admin.name))
    return {"id": user_id, "two_factor": False, "two_factor_required": True}


# ---- The invitee's side ----------------------------------------------------------------------------------------


class Token(BaseModel):
    model_config = {"extra": "forbid"}
    token: str = Field(min_length=20, max_length=200)


class Accept(Token):
    code: str = Field(min_length=6, max_length=7)
    # Only for a new account (12+ characters, checked below). An existing account proves itself by being
    # signed in, never with a password here.
    password: str | None = Field(default=None, min_length=1, max_length=128)


def browser_user(db, request: Request):
    """The account this browser is signed in to, from the sign-in cookie only: a bearer token from the
    mobile app is not accepted here (the panel and its invitations are browser-only)."""
    token = request.cookies.get("hisaab_session")
    if not token:
        return None
    try:
        return authenticated(db, token)
    except HTTPException:
        return None


def invalid_invite(request: Request):
    request.app.state.limits["invite_token"].fail(client_ip(request))
    return HTTPException(400, "This invitation has expired, was cancelled or was already used. Ask for a new one.")


def open_invite(db, request: Request, token: str, lock=False):
    refuse_if_blocked(request, ("invite_token", client_ip(request)))
    query = select(m.PlatformAdminInvite).where(m.PlatformAdminInvite.token_hash == token_hash(token))
    row = db.scalar(query)
    if row is not None and lock:
        # Same lock order as removing an admin (admin rows, then invitations): hold the inviter's row
        # shared, so a removal in progress finishes first and this then sees the inviter gone.
        db.scalar(
            select(m.PlatformAdmin)
            .where(m.PlatformAdmin.user_id == row.invited_by)
            .with_for_update(read=True)
            .execution_options(populate_existing=True)
        )
        row = db.scalar(query.with_for_update().execution_options(populate_existing=True))
    if row is not None and row.status == "pending" and invite_state(row) == "expired":
        row.status, row.finished_at, row.pending_secret = "expired", billing.now(), None
        db.commit()  # drop the lapsed key even though this request fails
    if not row or row.status != "pending":
        raise invalid_invite(request)
    inviter = db.get(m.PlatformAdmin, row.invited_by)
    if not inviter or not inviter.active:  # the admin who sent it has since left the team
        raise invalid_invite(request)
    return row


def failed(db, request: Request, row, why: str):
    """Counted per invitation and per address, and kept in the trail, even though the request fails."""
    limits = request.app.state.limits
    limits["invite_attempt"].fail(row.id)
    limits["invite_attempt_day"].fail(row.id)
    limits["invite_token"].fail(client_ip(request))
    db.add(
        m.PlatformAudit(
            admin_id="",
            action="team.invite_accept_failed",
            target_id=row.id,
            details={"email": row.email, "why": why},
            ip=client_ip(request)[:64],
            request_id=request.headers.get("x-request-id", "")[:32],
        )
    )
    db.commit()


@join_router.post("/api/v1/admin-invite/check")
def check_invite(data: Token, request: Request, db: DB):
    row = open_invite(db, request, data.token)
    account = db.scalar(select(m.User.id).where(m.User.email == row.email))
    signed_in = browser_user(db, request)
    return {
        "name": row.name,
        "email": row.email,
        "has_account": account is not None,
        "signed_in_as_invitee": bool(signed_in and signed_in.id == account),
        "signed_in_as_someone_else": bool(signed_in and signed_in.id != account),
        "expires_at": stamp(row.expires_at),
    }


@join_router.post("/api/v1/admin-invite/authenticator")
def invite_authenticator(data: Token, request: Request, db: DB):
    """A fresh key to scan. Asking again replaces it, so only the last one shown works."""
    row = open_invite(db, request, data.token, lock=True)
    billing._subkey("totp")
    secret = totp.new_secret()
    row.pending_secret = billing.encrypt("totp", secret.encode())
    db.add(
        m.PlatformAudit(
            admin_id="",
            action="team.invite_key_issued",
            target_id=row.id,
            details={"email": row.email},
            ip=client_ip(request)[:64],
            request_id=request.headers.get("x-request-id", "")[:32],
        )
    )
    return {"secret": secret, "uri": totp.otpauth_uri(secret, row.email)}


@join_router.post("/api/v1/admin-invite/accept")
def accept_invite(data: Accept, request: Request, tasks: BackgroundTasks, db: DB):
    row = open_invite(db, request, data.token, lock=True)
    refuse_if_blocked(request, ("invite_attempt", row.id), ("invite_attempt_day", row.id))
    if row.pending_secret is None:
        raise HTTPException(409, "Set up the authenticator first.")
    user = db.scalar(select(m.User).where(m.User.email == row.email))
    if user:
        if not user.active:
            raise invalid_invite(request)
        # The account's own sign-in already did the password (or Google), bot check and lockouts. Nothing
        # here checks its password, so the link can't be used to guess it.
        signed_in = browser_user(db, request)
        if signed_in is None or signed_in.id != user.id:
            raise HTTPException(
                403, f"Sign in to Hisaab as {row.email} in this browser first, then open the invitation again."
            )
        if admin_row(db, user):
            raise HTTPException(409, f"{row.email} is already on the admin team.")
    else:
        # Creating an account: the same bot check as registering.
        require_human(request, client_ip(request))
        if not data.password or len(data.password) < 12:
            raise HTTPException(422, "Choose a password of at least 12 characters.")
    secret = billing.decrypt("totp", row.pending_secret).decode()
    step = totp.matching_step(secret, data.code, 0)
    if step is None:
        failed(db, request, row, "code")
        raise HTTPException(422, "That code didn't match. Enter the 6-digit code your authenticator shows now.")
    # Claim the invitation before creating anything: of two simultaneous acceptances only one changes the
    # row, and the other stops here instead of racing to create the same account. Any failure below rolls
    # the claim back with everything else.
    claimed = db.execute(
        update(m.PlatformAdminInvite)
        .where(m.PlatformAdminInvite.id == row.id, m.PlatformAdminInvite.status == "pending")
        .values(status="accepted", finished_at=billing.now(), pending_secret=None)
        .execution_options(synchronize_session=False)
    ).rowcount
    if claimed != 1:
        raise invalid_invite(request)
    new_account = user is None
    if new_account:
        try:
            with db.begin_nested():
                user = create_company(
                    db,
                    Register(
                        company=f"{row.name} (Hisaab admin)"[:180],
                        name=row.name,
                        email=row.email,
                        password=data.password,
                    ),
                )
        except (CompanyExists, IntegrityError):
            # Someone signed up with this address a moment ago: nothing is kept; the link works again.
            raise HTTPException(
                409, "An account with this email was just created. Sign in to it, then open the invitation again."
            ) from None
    db.execute(
        update(m.PlatformAdminInvite)
        .where(m.PlatformAdminInvite.id == row.id)
        .values(accepted_user_id=user.id)
        .execution_options(synchronize_session=False)
    )
    codes = totp.recovery_codes()
    admin = db.get(m.PlatformAdmin, user.id)
    if not admin:
        admin = m.PlatformAdmin(user_id=user.id)
        db.add(admin)
    admin.totp_secret = billing.encrypt("totp", secret.encode())
    admin.recovery_hashes = [totp.recovery_hash(c) for c in codes]
    admin.last_totp_step = step
    admin.active, admin.require_two_factor = True, True
    admin.note, admin.invited_by, admin.granted_at = row.note, row.invited_by, billing.now()
    close_sessions(db, user.id)
    request.app.state.limits["invite_attempt"].clear(row.id)
    db.add(
        m.PlatformAudit(
            admin_id=user.id,
            action="team.invite_accepted",
            target_id=row.id,
            details={"email": row.email, "invited_by": row.invited_by, "new_account": new_account},
            ip=client_ip(request)[:64],
            request_id=request.headers.get("x-request-id", "")[:32],
        )
    )
    inviter = db.get(m.User, row.invited_by)
    if inviter and inviter.active:
        mail.queue(tasks, request, inviter.email, mail.admin_joined(inviter.name, user.name, user.email))
    return {"email": user.email, "new_account": new_account, "recovery_codes": codes}
