"""The Tech Sangi super admin panel's API: every company, the payments waiting to be checked, and
plan changes. Separate from a company's own Owner role.

Who gets in: only someone granted from the server's command line (`python -m api.admin
grant-superadmin`) or who accepted another admin's invitation (routes/admin_team.py), signed in with
the browser cookie (not a phone app token). An admin who has set up an authenticator must also have
entered its code in this session within the last 12 hours. For command-line grants the authenticator is
optional and is set up or turned off from inside the panel; an admin who joined by invite, or whose
authenticator was reset by another admin, must have one (require_two_factor) and can do nothing but set
one up until they do. Anyone else gets 404, so the panel doesn't announce itself. Every route here writes a platform_audit row, reads included.
"""

import hashlib
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, or_, select

from .. import billing, emails as mail, models as m, totp
from ..deps import DB
from ..security import authenticated
from ..session import bearer_only, client_ip, refuse_if_blocked
from .billing import plan_out, proof_link, request_out, stamp

router = APIRouter()
VERIFIED_FOR = timedelta(hours=12)
NOT_FOUND = "Not Found"


# ---- Who is an admin -------------------------------------------------------------------------------------------


def _session(request: Request, db):
    token = request.cookies.get("hisaab_session", "")
    if not token or bearer_only(request):
        raise HTTPException(404, NOT_FOUND)
    return token, db.get(m.AuthSession, hashlib.sha256(token.encode()).hexdigest())


def admin_row(db, user):
    row = db.get(m.PlatformAdmin, user.id)
    return row if row and row.active else None


def verified(session_row) -> bool:
    at = billing.aware(session_row.admin_verified_at) if session_row else None
    return at is not None and billing.now() - at < VERIFIED_FOR


def must_enrol(admin) -> bool:
    """An admin who has to have an authenticator and hasn't set one up (yet, or since a reset)."""
    return admin is not None and admin.require_two_factor and not admin.totp_secret


def let_in(admin, session_row) -> bool:
    """No authenticator set up (and none required): signing in is enough. With one: its code in this
    session, recently. Required but missing: not in; only the set-up routes below accept them."""
    if admin is None or must_enrol(admin):
        return False
    return not admin.totp_secret or verified(session_row)


def is_verified_admin(db, user, request: Request) -> bool:
    if not admin_row(db, user) or not request.cookies.get("hisaab_session") or bearer_only(request):
        return False
    _, session_row = _session(request, db)
    return let_in(admin_row(db, user), session_row)


def signed_in_admin(request: Request, db: DB):
    """A super admin, before the authenticator code: enough to ask for the code and nothing else."""
    token, session_row = _session(request, db)
    try:
        user = authenticated(db, token)
    except HTTPException:
        raise HTTPException(404, NOT_FOUND) from None
    if not admin_row(db, user):
        raise HTTPException(404, NOT_FOUND)
    return user, session_row


def superadmin(request: Request, db: DB, who=Depends(signed_in_admin)):
    user, session_row = who
    if not let_in(admin_row(db, user), session_row):
        raise HTTPException(403, "step_up_required")
    request.state.admin = user
    return user


def record(db, request: Request, admin, action, tenant_id=None, target="", details=None):
    db.add(
        m.PlatformAudit(
            admin_id=admin.id,
            action=action,
            tenant_id=tenant_id,
            target_id=target or "",
            details=details or {},
            ip=client_ip(request)[:64],
            request_id=request.headers.get("x-request-id", "")[:32],
        )
    )


def enrolling_admin(request: Request, db: DB, who=Depends(signed_in_admin)):
    """For the authenticator set-up routes: an admin past the gate, or one who must set one up first."""
    user, session_row = who
    admin = admin_row(db, user)
    if not (let_in(admin, session_row) or must_enrol(admin)):
        raise HTTPException(403, "step_up_required")
    request.state.admin = user
    return user


ADMIN = Depends(superadmin)


# ---- Step-up ---------------------------------------------------------------------------------------------------


class StepUp(BaseModel):
    model_config = {"extra": "forbid"}
    code: str = Field(min_length=6, max_length=20)


@router.get("/api/v1/admin/session")
def admin_session(request: Request, db: DB, who=Depends(signed_in_admin)):
    user, session_row = who
    admin = admin_row(db, user)
    two_factor = bool(admin.totp_secret)
    code_entered = two_factor and verified(session_row)
    until = billing.aware(session_row.admin_verified_at) + VERIFIED_FOR if code_entered else None
    record(db, request, user, "admin.session_checked")
    return {
        "name": user.name,
        "email": user.email,
        "verified": let_in(admin, session_row),
        "verified_until": stamp(until),
        "two_factor": two_factor,
        "two_factor_required": bool(admin.require_two_factor),
        "must_set_up_two_factor": must_enrol(admin),
    }


def check_code(db, request: Request, user, code: str):
    """Check an authenticator or recovery code for this admin, counted against the limits. Returns
    (admin row, method); raises 422 on a wrong code and 409 when no authenticator is set up."""
    limits = request.app.state.limits
    # Checked and counted while holding the admin row lock, so parallel guesses queue up behind each
    # other and each one sees the attempts before it. Every attempt counts before the code is checked;
    # a right code clears both counters.
    admin = db.scalar(select(m.PlatformAdmin).where(m.PlatformAdmin.user_id == user.id).with_for_update())
    if not admin.totp_secret:
        raise HTTPException(409, "No authenticator is set up for this account.")
    if limits["totp_day"].blocked(user.id):
        raise HTTPException(
            429,
            "Too many wrong codes today. Try again tomorrow, or ask another super admin to reset your authenticator.",
            headers={"Retry-After": str(limits["totp_day"].retry_after())},
        )
    refuse_if_blocked(request, ("totp", user.id))
    limits["totp"].fail(user.id)
    limits["totp_day"].fail(user.id)
    secret = billing.decrypt("totp", admin.totp_secret).decode()
    step = totp.matching_step(secret, code, admin.last_totp_step)
    method = "authenticator"
    if step is not None:
        admin.last_totp_step = step
    else:
        hashed = totp.recovery_hash(code)
        if hashed in (admin.recovery_hashes or []):
            admin.recovery_hashes = [h for h in admin.recovery_hashes if h != hashed]
            method = "recovery code"
        else:
            record(db, request, user, "admin.step_up_failed")
            db.commit()  # keep the failed attempt in the trail even though the request fails
            raise HTTPException(422, "That code didn't match. Enter the 6-digit code your authenticator shows now.")
    limits["totp"].clear(user.id)
    limits["totp_day"].clear(user.id)
    return admin, method


@router.post("/api/v1/admin/step-up")
def step_up(data: StepUp, request: Request, db: DB, who=Depends(signed_in_admin)):
    user, session_row = who
    admin, method = check_code(db, request, user, data.code)
    session_row.admin_verified_at = billing.now()
    record(db, request, user, "admin.step_up", details={"method": method, "recovery_left": len(admin.recovery_hashes)})
    return {"verified": True, "recovery_left": len(admin.recovery_hashes)}


# ---- Setting up or turning off the authenticator, from inside the panel ---------------------------------------


class TwoFactorOn(BaseModel):
    model_config = {"extra": "forbid"}
    secret: str = Field(pattern=r"^[A-Z2-7]{16,64}$")
    code: str = Field(min_length=6, max_length=7)


class TwoFactorOff(BaseModel):
    model_config = {"extra": "forbid"}
    code: str = Field(min_length=6, max_length=20)


@router.post("/api/v1/admin/two-factor/new")
def new_two_factor(request: Request, db: DB, admin=Depends(enrolling_admin)):
    """A fresh secret to scan. Nothing is saved until a code from it is entered (two-factor/on)."""
    if admin_row(db, admin).totp_secret:
        raise HTTPException(409, "An authenticator is already set up. Turn it off first to set up a new one.")
    billing._subkey("totp")  # 503 now, rather than after scanning, when the server has no key
    secret = totp.new_secret()
    record(db, request, admin, "admin.two_factor_started")
    return {"secret": secret, "uri": totp.otpauth_uri(secret, admin.email)}


@router.post("/api/v1/admin/two-factor/on")
def two_factor_on(data: TwoFactorOn, request: Request, db: DB, admin=Depends(enrolling_admin)):
    row = db.scalar(select(m.PlatformAdmin).where(m.PlatformAdmin.user_id == admin.id).with_for_update())
    if row.totp_secret:
        raise HTTPException(409, "An authenticator is already set up.")
    step = totp.matching_step(data.secret, data.code.replace(" ", ""), 0)
    if step is None:
        raise HTTPException(422, "That code didn't match. Enter the 6-digit code the app shows now.")
    codes = totp.recovery_codes()
    row.totp_secret = billing.encrypt("totp", data.secret.encode())
    row.recovery_hashes = [totp.recovery_hash(c) for c in codes]
    row.last_totp_step = step
    # This browser has just entered a code; every other session must enter one.
    db.execute(m.AuthSession.__table__.update().where(m.AuthSession.user_id == admin.id).values(admin_verified_at=None))
    _, session_row = _session(request, db)
    session_row.admin_verified_at = billing.now()
    record(db, request, admin, "admin.two_factor_on")
    return {"recovery_codes": codes}


@router.post("/api/v1/admin/two-factor/off")
def two_factor_off(data: TwoFactorOff, request: Request, db: DB, admin=ADMIN):
    if admin_row(db, admin).require_two_factor:
        raise HTTPException(
            409, "Your admin account must keep an authenticator. To move to a new phone, ask another admin to reset it."
        )
    row, method = check_code(db, request, admin, data.code)
    row.totp_secret = None
    row.recovery_hashes = []
    row.last_totp_step = 0
    record(db, request, admin, "admin.two_factor_off", details={"method": method})
    return {"two_factor": False}


# ---- Companies -------------------------------------------------------------------------------------------------


def org_summary(db, tenant, sub, counts, owners, last_activity):
    state = billing.status_of(sub)
    return {
        "id": tenant.id,
        "name": tenant.name,
        "demo": tenant.demo,
        "plan": sub.plan,
        "plan_name": billing.PLANS.get(sub.plan, billing.PLANS["basic"])["name"],
        "status": state,
        "ends_at": stamp(sub.ends_at),
        "users": counts.get(tenant.id, 0),
        "owner_email": owners.get(tenant.id, ""),
        "created_at": stamp(tenant.created_at),
        "last_activity": stamp(last_activity.get(tenant.id)),
    }


def org_rows(db, q=""):
    for tenant in db.scalars(select(m.Tenant).where(~m.Tenant.id.in_(select(m.Subscription.tenant_id)))).all():
        billing.keep_free(db, tenant)  # companies from before plans; see billing.keep_free
    db.flush()
    query = select(m.Tenant, m.Subscription).join(m.Subscription, m.Subscription.tenant_id == m.Tenant.id)
    if q:
        like = f"%{q.strip().lower()}%"
        query = query.where(
            or_(
                func.lower(m.Tenant.name).like(like),
                func.lower(m.Tenant.email).like(like),
                m.Tenant.id.in_(select(m.User.tenant_id).where(func.lower(m.User.email).like(like))),
            )
        )
    return db.execute(query.order_by(m.Tenant.created_at.desc()).limit(2000)).all()


def side_facts(db, tenant_ids):
    counts = dict(
        db.execute(
            select(m.User.tenant_id, func.count(m.User.id))
            .where(m.User.tenant_id.in_(tenant_ids), m.User.active.is_(True))
            .group_by(m.User.tenant_id)
        ).all()
    )
    owners = {}
    for tenant_id, email in db.execute(
        select(m.User.tenant_id, m.User.email)
        .where(m.User.tenant_id.in_(tenant_ids), m.User.role == "Owner", m.User.active.is_(True))
        .order_by(m.User.email)
    ):
        owners.setdefault(tenant_id, email)
    last = dict(
        db.execute(
            select(m.Audit.tenant_id, func.max(m.Audit.created_at))
            .where(m.Audit.tenant_id.in_(tenant_ids))
            .group_by(m.Audit.tenant_id)
        ).all()
    )
    return counts, owners, last


@router.get("/api/v1/admin/overview")
def overview(request: Request, db: DB, admin=ADMIN):
    rows = org_rows(db)
    states = {}
    soon = []
    week = billing.now() + timedelta(days=7)
    for tenant, sub in rows:
        state = billing.status_of(sub)
        states[state] = states.get(state, 0) + 1
        ends = billing.aware(sub.ends_at)
        if state in ("active", "trial") and ends and ends <= week:
            soon.append({"id": tenant.id, "name": tenant.name, "plan": sub.plan, "ends_at": stamp(ends)})
    pending = db.scalar(select(func.count()).where(m.PaymentRequest.status == "submitted"))
    record(db, request, admin, "overview.viewed")
    return {
        "pending": pending or 0,
        "companies": len(rows),
        "by_status": states,
        "ending_soon": sorted(soon, key=lambda x: x["ends_at"])[:20],
    }


@router.get("/api/v1/admin/orgs")
def list_orgs(
    request: Request,
    db: DB,
    admin=ADMIN,
    q: str = "",
    status: str = "",
    plan: str = "",
    page: int = 1,
):
    q = q[:100]
    rows = org_rows(db, q)
    ids = [t.id for t, _ in rows]
    counts, owners, last = side_facts(db, ids)
    items = [org_summary(db, t, sub, counts, owners, last) for t, sub in rows]
    if status:
        items = [x for x in items if x["status"] == status]
    if plan:
        items = [x for x in items if x["plan"] == plan]
    size, page = 50, max(page, 1)
    record(db, request, admin, "orgs.listed", details={"q": q, "status": status, "plan": plan, "page": page})
    return {"total": len(items), "page": page, "page_size": size, "items": items[(page - 1) * size : page * size]}


def tenant_or_404(db, tenant_id):
    tenant = db.get(m.Tenant, tenant_id)
    if not tenant:
        raise HTTPException(404, "That company was not found")
    return tenant


@router.get("/api/v1/admin/orgs/{tenant_id}")
def org_detail(tenant_id: str, request: Request, db: DB, admin=ADMIN):
    tenant = tenant_or_404(db, tenant_id)
    sub = billing.subscription(db, tenant.id)
    counts, owners, last = side_facts(db, [tenant.id])
    users = db.scalars(select(m.User).where(m.User.tenant_id == tenant.id).order_by(m.User.name)).all()
    tally = lambda model, *where: db.scalar(  # noqa: E731
        select(func.count()).select_from(model).where(model.tenant_id == tenant.id, *where)
    )
    requests = db.scalars(
        select(m.PaymentRequest)
        .where(m.PaymentRequest.tenant_id == tenant.id)
        .order_by(m.PaymentRequest.created_at.desc())
        .limit(50)
    ).all()
    record(db, request, admin, "org.viewed", tenant.id, tenant.id)
    return {
        **org_summary(db, tenant, sub, counts, owners, last),
        "subscription": {**plan_out(db, tenant.id), "suspended_at": stamp(sub.suspended_at)},
        "contact": {"phone": tenant.phone, "email": tenant.email, "address": tenant.address, "pan": tenant.pan},
        "users": [{"id": u.id, "name": u.name, "email": u.email, "role": u.role, "active": u.active} for u in users],
        "usage": {
            **billing.usage(db, tenant.id),
            "products": tally(m.Product),
            "contacts": tally(m.Contact),
            "documents": tally(m.Document, m.Document.status == "posted"),
        },
        "requests": [request_out(r) for r in requests],
    }


# ---- Payments to check -----------------------------------------------------------------------------------------


def duplicates(db, request_ids):
    """For each request, other companies' requests whose screenshot looks the same."""
    prints = dict(
        db.execute(
            select(m.PaymentProof.request_id, m.PaymentProof.sha256).where(m.PaymentProof.request_id.in_(request_ids))
        ).all()
    )
    if not prints:
        return {}
    matches = db.execute(
        select(m.PaymentProof.sha256, m.PaymentRequest.id, m.PaymentRequest.tenant_id, m.PaymentRequest.reference)
        .join(m.PaymentRequest, m.PaymentRequest.id == m.PaymentProof.request_id)
        .where(m.PaymentProof.sha256.in_(set(prints.values())))
    ).all()
    owner = dict(
        db.execute(
            select(m.PaymentRequest.id, m.PaymentRequest.tenant_id).where(m.PaymentRequest.id.in_(request_ids))
        ).all()
    )
    return {
        rid: [ref for digest, other, tenant, ref in matches if digest == fp and other != rid and tenant != owner[rid]]
        for rid, fp in prints.items()
    }


def queue_item(row, tenant_name, dupes):
    return {**request_out(row, True), "company": tenant_name, "possible_duplicate_of": dupes.get(row.id, [])}


@router.get("/api/v1/admin/requests")
def list_requests(request: Request, db: DB, admin=ADMIN, status: str = "submitted"):
    if status not in ("submitted", "awaiting_proof", "approved", "rejected", "cancelled"):
        raise HTTPException(422, "Unknown status")
    order = m.PaymentRequest.submitted_at.asc() if status == "submitted" else m.PaymentRequest.created_at.desc()
    rows = db.execute(
        select(m.PaymentRequest, m.Tenant.name)
        .join(m.Tenant, m.Tenant.id == m.PaymentRequest.tenant_id)
        .where(m.PaymentRequest.status == status)
        .order_by(order)
        .limit(200)
    ).all()
    dupes = duplicates(db, [r.id for r, _ in rows])
    record(db, request, admin, "requests.listed", details={"status": status})
    return [queue_item(r, name, dupes) for r, name in rows]


def request_or_404(db, request_id, lock=False):
    query = select(m.PaymentRequest).where(m.PaymentRequest.id == request_id)
    row = db.scalar(query.with_for_update() if lock else query)
    if not row:
        raise HTTPException(404, "That payment was not found")
    return row


@router.get("/api/v1/admin/requests/{request_id}")
def request_detail(request_id: str, request: Request, db: DB, admin=ADMIN):
    row = request_or_404(db, request_id)
    tenant = db.get(m.Tenant, row.tenant_id)
    proof = db.get(m.PaymentProof, row.id)
    record(db, request, admin, "request.viewed", row.tenant_id, row.id)
    return {
        **queue_item(row, tenant.name, duplicates(db, [row.id])),
        "has_proof": proof is not None,
        "proof": {"width": proof.width, "height": proof.height, "size": proof.size} if proof else None,
        "current_plan": plan_out(db, row.tenant_id),
    }


@router.get("/api/v1/admin/requests/{request_id}/proof-link")
def admin_proof_link(request_id: str, request: Request, db: DB, admin=ADMIN):
    row = request_or_404(db, request_id)
    if not db.get(m.PaymentProof, row.id):
        raise HTTPException(404, "No screenshot was attached to this payment")
    record(db, request, admin, "proof.viewed", row.tenant_id, row.id)
    return proof_link(row.id, admin.id)


class Approve(BaseModel):
    model_config = {"extra": "forbid"}
    plan: Literal["basic", "pro"] | None = None
    period: Literal["month", "year"] | None = None
    note: str = Field(default="", max_length=300)


class Reason(BaseModel):
    model_config = {"extra": "forbid"}
    reason: str = Field(min_length=5, max_length=300)

    @field_validator("reason")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 5:
            raise ValueError("Write a short reason; it is kept in the audit trail")
        return value


def owners_of(db, tenant_id):
    return db.scalars(
        select(m.User).where(m.User.tenant_id == tenant_id, m.User.role == "Owner", m.User.active.is_(True))
    ).all()


def tenant_audit(db, admin, tenant_id, action, record_id, details):
    """The change also shows in the company's own audit log, as made by Tech Sangi."""
    db.add(
        m.Audit(
            tenant_id=tenant_id,
            user_id=admin.id,
            action=action,
            record_id=record_id,
            details={**details, "by": "Tech Sangi"},
        )
    )


def sub_snapshot(sub):
    return {"plan": sub.plan, "ends_at": stamp(sub.ends_at), "suspended": bool(sub.suspended_at)}


@router.post("/api/v1/admin/requests/{request_id}/approve")
def approve(request_id: str, data: Approve, request: Request, tasks: BackgroundTasks, db: DB, admin=ADMIN):
    row = request_or_404(db, request_id, lock=True)
    if row.status != "submitted":
        raise HTTPException(409, f"This payment is {row.status.replace('_', ' ')}, so it can't be approved")
    sub = billing.subscription(db, row.tenant_id, lock=True)
    before = sub_snapshot(sub)
    plan, period = data.plan or row.plan, data.period or row.period
    start, end = billing.extend(db, sub, plan, period)
    row.status, row.reviewed_at, row.reviewed_by = "approved", billing.now(), admin.id
    row.period_start, row.period_end = start, end
    details = {"reference": row.reference, "plan": plan, "period": period, "amount_npr": row.amount_npr}
    tenant_audit(db, admin, row.tenant_id, "plan.activated", row.id, {**details, "ends_at": stamp(end)})
    record(
        db,
        request,
        admin,
        "request.approved",
        row.tenant_id,
        row.id,
        {**details, "note": data.note, "before": before, "after": sub_snapshot(sub)},
    )
    company = db.get(m.Tenant, row.tenant_id).name
    for owner in owners_of(db, row.tenant_id):
        mail.queue(
            tasks,
            request,
            owner.email,
            mail.plan_activated(
                owner.name, company, billing.PLANS[plan]["name"], billing.nepal_date(end), row.reference
            ),
        )
    return request_out(row, True)


@router.post("/api/v1/admin/requests/{request_id}/reject")
def reject(request_id: str, data: Reason, request: Request, tasks: BackgroundTasks, db: DB, admin=ADMIN):
    row = request_or_404(db, request_id, lock=True)
    if row.status != "submitted":
        raise HTTPException(409, f"This payment is {row.status.replace('_', ' ')}, so it can't be rejected")
    row.status, row.reviewed_at, row.reviewed_by, row.reject_reason = "rejected", billing.now(), admin.id, data.reason
    record(
        db,
        request,
        admin,
        "request.rejected",
        row.tenant_id,
        row.id,
        {"reference": row.reference, "reason": data.reason},
    )
    company = db.get(m.Tenant, row.tenant_id).name
    for owner in owners_of(db, row.tenant_id):
        mail.queue(tasks, request, owner.email, mail.payment_rejected(owner.name, company, row.reference, data.reason))
    return request_out(row, True)


# ---- Plan changes ----------------------------------------------------------------------------------------------


class Extend(Reason):
    days: int = Field(ge=1, le=366)


class ChangePlan(Reason):
    plan: Literal["trial", "basic", "pro", "complimentary"]
    ends_on: date | None = None  # last day of access, Nepal time; empty = no end (complimentary only)


def change(db, request, admin, tenant_id, action, reason, apply, extra=None):
    tenant_or_404(db, tenant_id)
    sub = billing.subscription(db, tenant_id, lock=True)
    before = sub_snapshot(sub)
    apply(sub)
    sub.updated_at = billing.now()
    details = {"reason": reason, **(extra or {}), "before": before, "after": sub_snapshot(sub)}
    tenant_audit(db, admin, tenant_id, f"plan.{action}", tenant_id, {"reason": reason, **(extra or {})})
    record(db, request, admin, f"org.{action}", tenant_id, tenant_id, details)
    return {**plan_out(db, tenant_id), "suspended_at": stamp(sub.suspended_at)}


@router.post("/api/v1/admin/orgs/{tenant_id}/extend")
def extend_org(tenant_id: str, data: Extend, request: Request, db: DB, admin=ADMIN):
    def apply(sub):
        ends = billing.aware(sub.ends_at)
        if ends is None:
            raise HTTPException(409, "This plan has no end date to extend")
        sub.ends_at = max(ends, billing.now()) + timedelta(days=data.days)

    return change(db, request, admin, tenant_id, "extended", data.reason, apply, {"days": data.days})


@router.post("/api/v1/admin/orgs/{tenant_id}/suspend")
def suspend_org(tenant_id: str, data: Reason, request: Request, db: DB, admin=ADMIN):
    def apply(sub):
        if sub.suspended_at:
            raise HTTPException(409, "This company is already paused")
        sub.suspended_at, sub.suspended_reason = billing.now(), data.reason

    return change(db, request, admin, tenant_id, "suspended", data.reason, apply)


@router.post("/api/v1/admin/orgs/{tenant_id}/unsuspend")
def unsuspend_org(tenant_id: str, data: Reason, request: Request, db: DB, admin=ADMIN):
    def apply(sub):
        if not sub.suspended_at:
            raise HTTPException(409, "This company isn't paused")
        sub.suspended_at, sub.suspended_reason = None, ""

    return change(db, request, admin, tenant_id, "unsuspended", data.reason, apply)


@router.post("/api/v1/admin/orgs/{tenant_id}/plan")
def set_plan(tenant_id: str, data: ChangePlan, request: Request, db: DB, admin=ADMIN):
    if data.ends_on is None and data.plan != "complimentary":
        raise HTTPException(422, "Choose the last day of access")

    def apply(sub):
        sub.plan = data.plan
        sub.ends_at = (
            None
            if data.ends_on is None
            else datetime.combine(data.ends_on + timedelta(days=1), time(), billing.NEPAL).astimezone(timezone.utc)
        )
        if sub.ends_at is not None and billing.aware(sub.ends_at) <= billing.now():
            raise HTTPException(422, "The last day of access must be today or later")

    extra = {"plan": data.plan, "ends_on": str(data.ends_on) if data.ends_on else None}
    return change(db, request, admin, tenant_id, "changed", data.reason, apply, extra)


# ---- Audit trail and settings ----------------------------------------------------------------------------------


@router.get("/api/v1/admin/audit")
def audit_trail(request: Request, db: DB, admin=ADMIN, tenant_id: str = "", action: str = "", page: int = 1):
    query = select(m.PlatformAudit)
    if tenant_id:
        query = query.where(m.PlatformAudit.tenant_id == tenant_id)
    if action:
        query = query.where(m.PlatformAudit.action.like(f"{action[:40]}%"))
    size, page = 100, max(page, 1)
    rows = db.scalars(query.order_by(m.PlatformAudit.created_at.desc()).offset((page - 1) * size).limit(size)).all()
    names = dict(db.execute(select(m.User.id, m.User.name).where(m.User.id.in_({r.admin_id for r in rows}))).all())
    companies = dict(
        db.execute(
            select(m.Tenant.id, m.Tenant.name).where(m.Tenant.id.in_({r.tenant_id for r in rows if r.tenant_id}))
        ).all()
    )
    record(db, request, admin, "audit.viewed", tenant_id or None, details={"action": action, "page": page})
    return [
        {
            "id": r.id,
            "admin": names.get(r.admin_id, "Former admin") if r.admin_id else "Invitee (not an admin yet)",
            "action": r.action,
            "tenant_id": r.tenant_id,
            "company": companies.get(r.tenant_id),
            "target_id": r.target_id,
            "details": r.details,
            "ip": r.ip,
            "created_at": stamp(r.created_at),
        }
        for r in rows
    ]


class Prices(BaseModel):
    model_config = {"extra": "forbid"}
    month: int = Field(ge=1, le=1_000_000)
    year: int = Field(ge=1, le=10_000_000)


class CheckoutSettings(BaseModel):
    model_config = {"extra": "forbid"}
    prices: dict[Literal["basic", "pro"], Prices]
    support_phone: str = Field(default="", max_length=20, pattern=r"^(\+?[\d ]{7,19})?$")
    support_email: str = Field(default="", max_length=254, pattern=r"^([^@\s]+@[^@\s]+\.[^@\s]+)?$")
    support_whatsapp: str = Field(default="", max_length=20, pattern=r"^(\+?[\d ]{7,19})?$")
    hours: str = Field(default="", max_length=120)
    review_time: str = Field(default="", max_length=200)
    reason: str = Field(min_length=5, max_length=300)


@router.get("/api/v1/admin/settings")
def get_settings(request: Request, db: DB, admin=ADMIN):
    record(db, request, admin, "settings.viewed")
    return billing.checkout_settings(db)


@router.put("/api/v1/admin/settings")
def put_settings(data: CheckoutSettings, request: Request, db: DB, admin=ADMIN):
    if set(data.prices) != set(billing.PAID_PLANS):
        raise HTTPException(422, "Set prices for both Basic and Pro")
    before = billing.checkout_settings(db)
    value = data.model_dump(exclude={"reason"})
    billing.save_checkout_settings(db, value)
    record(db, request, admin, "settings.changed", details={"reason": data.reason, "before": before, "after": value})
    return billing.checkout_settings(db)
