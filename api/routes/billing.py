"""A company's plan, and paying for one by QR with a screenshot.

Anyone in the company can see the plan and when it ends. Only an Owner starts a payment, sends the
screenshot or sees it again. Nothing here switches a plan on: a super admin does that after checking
the payment by hand (api/routes/platform.py).
"""

import re
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from .. import billing, models as m, proofs
from ..config import settings
from ..deps import DB, USER
from ..security import require
from ..session import client_ip, refuse_if_blocked

router = APIRouter()
OPEN = ("awaiting_proof", "submitted")


class PaymentStart(BaseModel):
    model_config = {"extra": "forbid"}
    plan: Literal["basic", "pro"]
    period: Literal["month", "year"]


class PaymentSubmit(BaseModel):
    model_config = {"extra": "forbid"}
    payer_name: str = Field(min_length=2, max_length=120)
    payer_phone: str = Field(min_length=7, max_length=20)

    @field_validator("payer_name")
    @classmethod
    def tidy_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Enter the name on the account that paid")
        return value

    @field_validator("payer_phone")
    @classmethod
    def phone(cls, value: str) -> str:
        digits = re.sub(r"[\s()-]", "", value)
        if not re.fullmatch(r"\+?\d{7,15}", digits):
            raise ValueError("Enter a phone number, for example 98XXXXXXXX")
        return digits


def stamp(value: datetime | None):
    value = billing.aware(value)
    return value.isoformat() if value else None


def request_out(row: m.PaymentRequest, proof: m.PaymentProof | None = None):
    return {
        "id": row.id,
        "reference": row.reference,
        "plan": row.plan,
        "plan_name": billing.PLANS[row.plan]["name"],
        "period": row.period,
        "amount_npr": row.amount_npr,
        "status": row.status,
        "payer_name": row.payer_name,
        "payer_phone": row.payer_phone,
        "has_proof": proof is not None,
        "created_at": stamp(row.created_at),
        "marked_paid_at": stamp(row.marked_paid_at),
        "submitted_at": stamp(row.submitted_at),
        "reviewed_at": stamp(row.reviewed_at),
        "reject_reason": row.reject_reason,
        "period_start": stamp(row.period_start),
        "period_end": stamp(row.period_end),
    }


def plan_out(db, tenant_id):
    plan = billing.entitlement(db, tenant_id)
    return {
        **plan,
        "starts_at": stamp(plan["starts_at"]),
        "ends_at": stamp(plan["ends_at"]),
        "ends_on": billing.nepal_date(plan["ends_at"]) if plan["ends_at"] else None,
    }


def own_request(db, user, request_id, lock=False) -> m.PaymentRequest:
    require(user, {"Owner"})
    query = select(m.PaymentRequest).where(
        m.PaymentRequest.id == request_id, m.PaymentRequest.tenant_id == user.tenant_id
    )
    row = db.scalar(query.with_for_update() if lock else query)
    if not row:
        raise HTTPException(404, "That payment was not found in your company")
    return row


@router.get("/api/v1/billing")
def billing_overview(db: DB, user: USER):
    history = []
    if user.role == "Owner":
        rows = db.scalars(
            select(m.PaymentRequest)
            .where(m.PaymentRequest.tenant_id == user.tenant_id)
            .order_by(m.PaymentRequest.created_at.desc())
            .limit(20)
        ).all()
        with_proof = set(
            db.scalars(
                select(m.PaymentProof.request_id).where(m.PaymentProof.request_id.in_([r.id for r in rows]))
            ).all()
        )
        history = [request_out(r, True if r.id in with_proof else None) for r in rows]
    return {
        "plan": plan_out(db, user.tenant_id),
        "usage": billing.usage(db, user.tenant_id),
        "can_pay": user.role == "Owner",
        "open_request": next((r for r in history if r["status"] in OPEN), None),
        "history": history,
    }


@router.get("/api/v1/billing/checkout")
def checkout_details(db: DB, user: USER):
    config = billing.checkout_settings(db)
    return {
        "merchant_name": settings.billing_merchant_name,
        "qr_image": settings.billing_qr_image,
        "plans": [
            {
                "id": plan,
                "name": billing.PLANS[plan]["name"],
                "includes": billing.INCLUDES[plan],
                "prices": config["prices"][plan],
            }
            for plan in billing.PAID_PLANS
        ],
        "support_phone": config["support_phone"],
        "support_email": config["support_email"],
        "support_whatsapp": config["support_whatsapp"],
        "hours": config["hours"],
        "review_time": config["review_time"],
        "ready": billing.configured(),
    }


@router.post("/api/v1/billing/requests", status_code=201)
def start_payment(
    data: PaymentStart, request: Request, response: Response, db: DB, user: USER, idempotency_key: str = Header()
):
    require(user, {"Owner"})
    if not 8 <= len(idempotency_key) <= 128:
        raise HTTPException(422, "An Idempotency-Key of 8–128 characters is required")
    if not billing.configured():
        raise HTTPException(503, "Payments are not set up on this server yet. Contact Tech Sangi.")
    tenant = db.scalar(select(m.Tenant).where(m.Tenant.id == user.tenant_id).with_for_update())
    same_key = db.scalar(
        select(m.PaymentRequest).where(
            m.PaymentRequest.tenant_id == tenant.id, m.PaymentRequest.idempotency_key == idempotency_key
        )
    )
    if same_key:
        response.status_code = 200
        return request_out(same_key, db.get(m.PaymentProof, same_key.id))
    open_now = db.scalar(
        select(m.PaymentRequest).where(m.PaymentRequest.tenant_id == tenant.id, m.PaymentRequest.status.in_(OPEN))
    )
    if open_now:
        if (open_now.plan, open_now.period) == (data.plan, data.period):
            response.status_code = 200
            return request_out(open_now, db.get(m.PaymentProof, open_now.id))
        raise HTTPException(
            409,
            f"You already have a {billing.PLANS[open_now.plan]['name']} payment in progress ({open_now.reference}). "
            "Finish it, or cancel it if you haven't paid, before choosing another plan.",
        )
    refuse_if_blocked(request, ("pay_request", tenant.id))
    request.app.state.limits["pay_request"].fail(tenant.id)
    row = m.PaymentRequest(
        tenant_id=tenant.id,
        user_id=user.id,
        idempotency_key=idempotency_key,
        reference=billing.new_reference(),
        plan=data.plan,
        period=data.period,
        amount_npr=billing.price(db, data.plan, data.period),
        status="awaiting_proof",
    )
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "A payment is already in progress. Refresh to see it.") from None
    return request_out(row)


@router.post("/api/v1/billing/requests/{request_id}/paid")
def mark_paid(request_id: str, db: DB, user: USER):
    row = own_request(db, user, request_id, lock=True)
    if row.status != "awaiting_proof":
        raise HTTPException(409, "This payment has already been sent for checking")
    row.marked_paid_at = row.marked_paid_at or billing.now()
    return request_out(row, db.get(m.PaymentProof, row.id))


@router.put("/api/v1/billing/requests/{request_id}/proof")
async def upload_proof(request_id: str, request: Request, db: DB, user: USER):
    row = own_request(db, user, request_id, lock=True)
    if row.status != "awaiting_proof":
        raise HTTPException(409, "This payment has already been sent for checking")
    ip = client_ip(request)
    refuse_if_blocked(request, ("proof_tenant", user.tenant_id), ("proof_ip", ip))
    limits = request.app.state.limits
    limits["proof_tenant"].fail(user.tenant_id)
    limits["proof_ip"].fail(ip)
    if int(request.headers.get("content-length", "0") or 0) > proofs.MAX_BYTES:
        raise HTTPException(413, "That image is over 2 MB. Send a screenshot rather than a photo of the screen.")
    data = b""
    async for chunk in request.stream():
        data += chunk
        if len(data) > proofs.MAX_BYTES:
            raise HTTPException(413, "That image is over 2 MB. Send a screenshot rather than a photo of the screen.")
    proofs.store(db, row, data)
    db.flush()
    return request_out(row, db.get(m.PaymentProof, row.id))


@router.post("/api/v1/billing/requests/{request_id}/submit")
def submit_payment(request_id: str, data: PaymentSubmit, db: DB, user: USER):
    row = own_request(db, user, request_id, lock=True)
    if row.status == "submitted":
        return request_out(row, db.get(m.PaymentProof, row.id))  # a second click changes nothing
    if row.status != "awaiting_proof":
        raise HTTPException(409, "This payment can no longer be changed")
    proof = db.get(m.PaymentProof, row.id)
    if not proof:
        raise HTTPException(422, "Attach the payment screenshot first")
    row.payer_name, row.payer_phone = data.payer_name, data.payer_phone
    row.marked_paid_at = row.marked_paid_at or billing.now()
    row.status, row.submitted_at = "submitted", billing.now()
    return request_out(row, proof)


@router.post("/api/v1/billing/requests/{request_id}/cancel")
def cancel_payment(request_id: str, db: DB, user: USER):
    row = own_request(db, user, request_id, lock=True)
    if row.status not in OPEN:
        raise HTTPException(409, "Only a payment that hasn't been checked yet can be cancelled")
    row.status = "cancelled"
    return request_out(row, db.get(m.PaymentProof, row.id))


def proof_link(request_id: str, viewer_id: str):
    return {
        "url": f"/api/v1/billing/proof/{request_id}?t={billing.proof_token(request_id, viewer_id)}",
        "expires_in": billing.LINK_SECONDS,
    }


@router.get("/api/v1/billing/requests/{request_id}/proof-link")
def own_proof_link(request_id: str, db: DB, user: USER):
    row = own_request(db, user, request_id)
    if not db.get(m.PaymentProof, row.id):
        raise HTTPException(404, "No screenshot was attached to this payment")
    return proof_link(row.id, user.id)


@router.get("/api/v1/billing/proof/{request_id}")
def proof_image(request_id: str, request: Request, db: DB, user: USER, t: str = ""):
    """The screenshot itself. Needs the signed-in person *and* a five-minute link made for them."""
    from .platform import is_verified_admin

    row = db.get(m.PaymentRequest, request_id)
    allowed = row is not None and (
        (row.tenant_id == user.tenant_id and user.role == "Owner") or is_verified_admin(db, user, request)
    )
    if not allowed or not billing.proof_token_valid(t, request_id, user.id):
        raise HTTPException(404, "This link has expired. Open the payment again.")
    proof = db.get(m.PaymentProof, request_id)
    if not proof:
        raise HTTPException(404, "No screenshot was attached to this payment")
    return Response(
        proofs.read(proof),
        media_type=proof.mime,
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'inline; filename="payment-{row.reference}.webp"',
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cross-Origin-Resource-Policy": "same-origin",
        },
    )
