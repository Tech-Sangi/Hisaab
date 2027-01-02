"""Sign-in helpers shared by the auth and team routes: failure limits, the proof-of-work check,
the session cookie and the signed-in user's details. Limits and settings live on app.state."""

import hashlib
from typing import get_args

from fastapi import HTTPException, Request
from sqlalchemy import delete

from . import challenge as pow_check
from . import models as m
from . import products as pr
from . import schemas as s
from . import scope as sc
from .calendar import calendar_info, today
from .config import settings
from .security import OPERATIONS


def client_ip(request: Request):
    # Vercel's edge sets x-real-ip itself and overwrites anything the client sent.
    if request.app.state.on_vercel and request.headers.get("x-real-ip"):
        return request.headers["x-real-ip"]
    return request.client.host if request.client else "unknown"


def challenge_bits(request: Request, ip):
    limits = request.app.state.limits
    return (
        pow_check.HARD_BITS if limits["ip"].count(ip) >= 5 or limits["reset_ip"].count(ip) >= 5 else pow_check.BASE_BITS
    )


def require_human(request: Request, ip):
    state = request.app.state.challenge
    if not state["enabled"]:
        return
    proof = request.headers.get("x-hisaab-proof", "")
    if not proof:
        raise HTTPException(428, "Security check missing. Reload the page and try again.")
    if not pow_check.verify(state["secret"], proof, challenge_bits(request, ip), request.app.state.session_factory):
        raise HTTPException(428, "Security check expired. Try again.")


def refuse_if_blocked(request: Request, *checks):
    limits = request.app.state.limits
    for kind, key in checks:
        if limits[kind].blocked(key):
            wait = limits[kind].retry_after()
            raise HTTPException(429, too_many(wait), headers={"Retry-After": str(wait)})


def too_many(seconds: int) -> str:
    """The lockout message, with the real wait: counters reset at the end of a fixed window, not 15 minutes later."""
    minutes = max(1, -(-seconds // 60))
    return f"Too many attempts. Try again in {minutes} minute{'s' if minutes != 1 else ''}."


SIGNED_IN_HINT = "hisaab_signed_in"


def bearer_token(request: Request):
    """The session token the mobile app sends as `Authorization: Bearer <token>`."""
    header = request.headers.get("authorization", "")
    return header[7:].strip() if header[:7].lower() == "bearer " else ""


def bearer_only(request: Request):
    return bool(bearer_token(request)) and "hisaab_session" not in request.cookies


def session_token(request: Request):
    return bearer_token(request) or request.cookies.get("hisaab_session")


def is_mobile(request: Request):
    return request.headers.get("x-hisaab-client", "").lower() == "mobile"


def start_session(request: Request, response, db, user):
    """The browser gets an HttpOnly cookie. The mobile app (X-Hisaab-Client: mobile) gets the token in
    the body instead, keeps it in the phone's secure storage and sends it as a Bearer token."""
    from .security import new_session

    if is_mobile(request):
        return {**user_info(db, user), "session_token": new_session(db, user, settings.mobile_session_hours)}
    session_cookie(request, response, new_session(db, user, settings.session_hours))
    return user_info(db, user)


def session_cookie(request: Request, response, token):
    response.set_cookie(
        "hisaab_session",
        token,
        max_age=settings.session_hours * 3600,
        httponly=True,
        secure=settings.cookie_secure and not request.app.state.testing,
        samesite="strict",
        path="/",
    )
    # Not secret, readable by the page: only tells the page before it loads that someone is signed in, so the
    # home address can show "Opening your workspace" instead of flashing the public landing page first.
    response.set_cookie(
        SIGNED_IN_HINT,
        "1",
        max_age=settings.session_hours * 3600,
        httponly=False,
        secure=settings.cookie_secure and not request.app.state.testing,
        samesite="lax",
        path="/",
    )


def end_sessions(db, user_id, keep=None):
    query = delete(m.AuthSession).where(m.AuthSession.user_id == user_id)
    if keep:
        query = query.where(m.AuthSession.token_hash != hashlib.sha256(keep.encode()).hexdigest())
    db.execute(query)


def user_info(db, user):
    company = db.get(m.Tenant, user.tenant_id)
    permitted = OPERATIONS[user.role]
    kinds = [kind for kind in get_args(s.Kind) if permitted is None or kind in permitted]
    return {
        "document_kinds": kinds,
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "tenant_id": user.tenant_id,
        "company": {
            "id": company.id,
            "name": company.name,
            "pan": company.pan,
            "address": company.address,
            "phone": company.phone,
            "email": company.email,
            "invoice_note": company.invoice_note,
            "vat_registered": company.vat_registered,
            "locked_through": str(company.locked_through) if company.locked_through else None,
            # Stock can't move before this date (moving average cost); the editor uses it as the earliest date.
            "last_stock_date": str(company.last_stock_date) if company.last_stock_date else None,
            "demo": company.demo,
            "advanced_accounting": company.advanced_accounting,
            "units": company.units or pr.DEFAULT_UNITS,
            "default_unit": company.default_unit,
        },
        "tax_billing_enabled": settings.tax_billing_enabled and company.vat_registered and not company.demo,
        "today": str(today()),
        "calendar": calendar_info(str(today())),
        "warehouse_id": sc.assigned(user),
        "warehouses": sc.warehouse_list(db, user.tenant_id),
        "warehouse_notice": sc.backfill_notice(db, user),
        "plan": plan_summary(db, user.tenant_id),
        # Only says whether to offer the admin panel's address; the panel checks everything again itself.
        "is_superadmin": bool((admin := db.get(m.PlatformAdmin, user.id)) and admin.active),
    }


def plan_summary(db, tenant_id):
    from . import billing

    plan = billing.entitlement(db, tenant_id)
    ends = plan["ends_at"]
    return {
        "plan": plan["plan"],
        "plan_name": plan["plan_name"],
        "status": plan["status"],
        "read_only": plan["read_only"],
        "ends_at": ends.isoformat() if ends else None,
        "ends_on": billing.nepal_date(ends) if ends else None,
        "days_left": billing.days_left(ends) if ends else None,
        "features": plan["limits"]["features"],
    }
