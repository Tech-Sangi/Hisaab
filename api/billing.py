"""Plans, what each allows, and the paid period a company is in.

Nothing here takes money or renews anything. A company's Owner pays by QR and sends a screenshot
(api/routes/billing.py); a Tech Sangi super admin checks it by hand and approves it
(api/routes/platform.py), which calls extend(). When the period ends the company becomes read-only:
it can still sign in, look at and export its books, but the server refuses changes until a new
payment is approved (see api/deps.py).
"""

import base64
import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta, timezone

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from . import models as m
from .config import settings

PERIODS = {"month": 1, "year": 12}
PAID_PLANS = ("basic", "pro")
EVERYTHING = frozenset({"jobs", "imports", "insights"})
PLANS = {
    # Seats count active team members, the Owner included. None means no limit.
    "basic": {"name": "Basic", "members": 3, "warehouses": 1, "features": frozenset()},
    "pro": {"name": "Pro", "members": 10, "warehouses": None, "features": EVERYTHING},
    "trial": {"name": "Free trial", "members": 10, "warehouses": None, "features": EVERYTHING},
    "complimentary": {"name": "Complimentary", "members": None, "warehouses": None, "features": EVERYTHING},
}
INCLUDES = {
    "basic": [
        "1 company and 1 warehouse",
        "Up to 3 team members",
        "Sales, purchases, stock and payments",
        "Every report, CSV export and PDF bills",
    ],
    "pro": [
        "Everything in Basic",
        "Up to 10 team members",
        "Unlimited warehouses and stock transfers",
        "Job orders board, CSV imports and insights",
    ],
}
FEATURE_NAMES = {"jobs": "The job orders board", "imports": "CSV imports", "insights": "Insights"}
DEFAULT_SETTINGS = {
    "prices": {"basic": {"month": 1500, "year": 15000}, "pro": {"month": 3500, "year": 35000}},
    "support_phone": "",
    "support_email": "",
    "support_whatsapp": "",
    "hours": "Sunday to Friday, 10 AM to 6 PM Nepal time",
    "review_time": "Most payments are checked within a few hours during business hours.",
}
NEPAL = timezone(timedelta(hours=5, minutes=45))


def now():
    return datetime.now(timezone.utc)


def aware(value):
    return value.replace(tzinfo=timezone.utc) if value is not None and value.tzinfo is None else value


# ---- Settings a super admin can change -----------------------------------------------------------------------


def checkout_settings(db):
    row = db.get(m.PlatformSetting, "checkout")
    stored = row.value if row else {}
    merged = {**DEFAULT_SETTINGS, **{k: v for k, v in stored.items() if k in DEFAULT_SETTINGS}}
    merged["prices"] = {
        plan: {**DEFAULT_SETTINGS["prices"][plan], **(stored.get("prices", {}).get(plan) or {})} for plan in PAID_PLANS
    }
    return merged


def save_checkout_settings(db, value):
    row = db.get(m.PlatformSetting, "checkout")
    if row:
        row.value, row.updated_at = value, now()
    else:
        db.add(m.PlatformSetting(key="checkout", value=value, updated_at=now()))


def price(db, plan, period):
    return int(checkout_settings(db)["prices"][plan][period])


# ---- Keys ------------------------------------------------------------------------------------------------------


def configured():
    return bool(settings.billing_secret_key)


def _subkey(purpose: str) -> bytes:
    if not settings.billing_secret_key:
        raise HTTPException(503, "Payments are not set up on this server yet. Contact Tech Sangi.")
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=purpose.encode()).derive(
        settings.billing_secret_key.encode()
    )


def encrypt(purpose: str, data: bytes) -> bytes:
    return Fernet(base64.urlsafe_b64encode(_subkey(purpose))).encrypt(data)


def decrypt(purpose: str, data: bytes) -> bytes:
    try:
        return Fernet(base64.urlsafe_b64encode(_subkey(purpose))).decrypt(bytes(data))
    except InvalidToken as error:
        raise HTTPException(500, "This file can't be opened with the server's key") from error


LINK_SECONDS = 300


def proof_token(request_id: str, viewer_id: str, at=None) -> str:
    """A link to one screenshot, for one person, for five minutes."""
    expires = int(at if at is not None else time.time()) + LINK_SECONDS
    message = f"{request_id}.{viewer_id}.{expires}".encode()
    signature = hmac.new(_subkey("proof-link"), message, hashlib.sha256).hexdigest()
    return f"{expires}.{signature}"


def proof_token_valid(token: str, request_id: str, viewer_id: str) -> bool:
    try:
        expires_text, signature = token.split(".", 1)
        expires = int(expires_text)
    except ValueError:
        return False
    if expires < time.time() or expires > time.time() + LINK_SECONDS + 5:
        return False
    message = f"{request_id}.{viewer_id}.{expires}".encode()
    expected = hmac.new(_subkey("proof-link"), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature, expected)


# ---- Subscriptions --------------------------------------------------------------------------------------------


def start_trial(db, tenant):
    db.add(
        m.Subscription(
            tenant_id=tenant.id,
            plan="complimentary" if tenant.demo else "trial",
            starts_at=now(),
            ends_at=None if tenant.demo else now() + timedelta(days=settings.billing_trial_days),
            updated_at=now(),
        )
    )


def subscription(db, tenant_id, lock=False):
    query = select(m.Subscription).where(m.Subscription.tenant_id == tenant_id)
    if lock:
        query = query.with_for_update()
    row = db.scalar(query)
    if row is None:
        keep_free(db, db.get(m.Tenant, tenant_id))
        row = db.scalar(query)
    return row


def keep_free(db, tenant):
    """A company with no subscription row predates plans: every sign-up path (create_company) starts the
    trial itself. So it keeps working as before, complimentary with no end date, and never goes read-only
    because plans arrived. Migration 016 does the same for every company that exists when it runs.
    Two first requests can race here; the loser's insert fails inside its savepoint and it reads the
    winner's row instead of returning a 500."""
    try:
        with db.begin_nested():
            db.add(
                m.Subscription(
                    tenant_id=tenant.id, plan="complimentary", starts_at=now(), ends_at=None, updated_at=now()
                )
            )
    except IntegrityError:
        pass


def read_only_reason(db, tenant_id):
    """Why this company can't make changes right now, or None when it can."""
    plan = entitlement(db, tenant_id)
    if plan["status"] == "suspended":
        return "This company's account is paused. Contact Tech Sangi to turn it back on."
    if plan["status"] == "expired":
        ended = nepal_date(plan["ends_at"])
        return f"Your plan ended on {ended}. You can still view and export everything; renew to make changes."
    return None


def status_of(row, at=None):
    at = at or now()
    if row.suspended_at:
        return "suspended"
    if row.plan == "complimentary" and row.ends_at is None:
        return "complimentary"
    if row.ends_at is not None and aware(row.ends_at) <= at:
        return "expired"
    return "trial" if row.plan == "trial" else "active"


def entitlement(db, tenant_id):
    row = subscription(db, tenant_id)
    state = status_of(row)
    plan = PLANS.get(row.plan, PLANS["basic"])
    return {
        "plan": row.plan,
        "plan_name": plan["name"],
        "status": state,
        "starts_at": aware(row.starts_at),
        "ends_at": aware(row.ends_at),
        "read_only": state in ("expired", "suspended"),
        "suspended_reason": row.suspended_reason if state == "suspended" else "",
        "limits": {
            "members": plan["members"],
            "warehouses": plan["warehouses"],
            "features": sorted(plan["features"]),
        },
    }


def days_left(ends, at=None):
    """Calendar days in Nepal from today to the end date: 14 on a 14-day trial's first day, 0 on its last."""
    return max(0, (aware(ends).astimezone(NEPAL).date() - aware(at or now()).astimezone(NEPAL).date()).days)


def nepal_date(value):
    local = aware(value).astimezone(NEPAL)
    return f"{local.day} {local:%B %Y}"


def add_months(start: datetime, months: int) -> datetime:
    """Calendar months in Nepal time: 31 January plus one month is 28 or 29 February."""
    local = start.astimezone(NEPAL)
    month_index = local.month - 1 + months
    year, month = local.year + month_index // 12, month_index % 12 + 1
    next_first = datetime(year + (month == 12), month % 12 + 1, 1)
    last_day = (next_first - timedelta(days=1)).day
    return local.replace(year=year, month=month, day=min(local.day, last_day)).astimezone(timezone.utc)


def extend(db, row, plan, period, at=None):
    """Start or renew a paid period. Paying again for the same plan, still running, adds on to its end;
    anything else (the trial, a change of plan, an expired plan) starts from now."""
    at = at or now()
    ends = aware(row.ends_at)
    same_running = row.plan == plan and ends is not None and ends > at and not row.suspended_at
    start = ends if same_running else at
    row.plan = plan
    if not same_running:
        row.starts_at = at
    row.ends_at = add_months(start, PERIODS[period])
    row.updated_at = at
    return start, row.ends_at


# ---- Limits ----------------------------------------------------------------------------------------------------


def require_feature(db, tenant_id, feature):
    if feature not in PLANS.get(subscription(db, tenant_id).plan, PLANS["basic"])["features"]:
        raise HTTPException(403, f"{FEATURE_NAMES[feature]} is part of the Pro plan. Upgrade in Settings, Plan.")


def usage(db, tenant_id):
    members = db.scalar(select(func.count(m.User.id)).where(m.User.tenant_id == tenant_id, m.User.active.is_(True)))
    warehouses = db.scalar(select(func.count(m.Warehouse.id)).where(m.Warehouse.tenant_id == tenant_id))
    return {"members": members or 0, "warehouses": warehouses or 0}


def require_room(db, tenant_id, what):
    """Refuse a new team member or warehouse beyond the plan. Nothing that exists is ever removed."""
    limit = PLANS.get(subscription(db, tenant_id).plan, PLANS["basic"])[what]
    if limit is not None and usage(db, tenant_id)[what] >= limit:
        noun = "team members" if what == "members" else "warehouses"
        raise HTTPException(403, f"Your plan allows {limit} {noun}. Upgrade to Pro in Settings, Plan, to add more.")


def new_reference():
    # No 0/O or 1/I, so it can be read out over the phone.
    return "HSB-" + "".join(secrets.choice("23456789ABCDEFGHJKLMNPQRSTUVWXYZ") for _ in range(6))
