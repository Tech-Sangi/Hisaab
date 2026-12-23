"""The assistant on Insights: turns, proposals, the log, usage and the owner's settings.

The model only proposes. POST /proposals/{id}/approve is the one way a proposal becomes a record,
and it runs the ordinary create and post code as the person who clicked.
"""

from datetime import timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import Field
from sqlalchemy import func, select

from .. import accounting as a
from .. import models as m
from ..ai import agent, provider, tools
from ..ai import proposals as p
from ..calendar import today
from ..config import settings
from ..deps import DB, USER, WAREHOUSE
from ..schemas import Input
from ..security import require

router = APIRouter()


class TurnIn(Input):
    message: str = Field(min_length=2, max_length=1000)
    language: Literal["en", "ne"] = "en"
    conversation_id: str | None = None


class ApproveIn(Input):
    post: bool = True
    expected_total: str | None = Field(default=None, max_length=30)


class RejectIn(Input):
    reason: str = Field(default="", max_length=300)


class AssistantSettingsIn(Input):
    enabled: bool
    token_budget: int = Field(default=0, ge=0, le=100_000_000)


def stamp(x):
    return (x if x.tzinfo else x.replace(tzinfo=timezone.utc)).isoformat() if x else None


def href(row):
    if row.status != "approved" or not row.result_id:
        return None
    if row.action == "contact":
        return f"/contacts/{row.result_id}"
    if row.action == "product":
        return f"/inventory?product={row.result_id}"
    return f"/documents/{row.result_id}"


MONEY = ("unit_price", "discount", "total")


def without_money(preview):
    """Warehouse staff don't see prices. A stored preview may have been worked out for an owner."""
    if not isinstance(preview, dict):
        return preview
    return {
        **preview,
        "net": None,
        "tax": None,
        "total": None,
        "lines": [{k: v for k, v in x.items() if k not in MONEY} for x in preview.get("lines") or []],
    }


def shown(row, user=None):
    preview = without_money(row.preview) if user is not None and user.role == "Warehouse" else row.preview
    return {
        "id": row.id,
        "action": row.action,
        "kind": row.kind,
        "status": row.status,
        "posted": row.posted,
        "preview": preview,
        "reason": row.reason,
        "result_id": row.result_id,
        "href": href(row),
        "created_at": stamp(row.created_at),
        "decided_at": stamp(row.decided_at),
    }


def available(db, user):
    tenant = db.get(m.Tenant, user.tenant_id)
    reasons = []
    if not settings.ai_agent_enabled:
        reasons.append("off")
    elif not provider.configured():
        reasons.append("no_provider")
    elif not tenant.ai_assistant:
        reasons.append("company_off")
    return tenant, reasons


@router.get("/api/v1/assistant/status")
def status(db: DB, user: USER):
    tenant, reasons = available(db, user)
    used = agent.month_tokens(db, tenant.id)
    return {
        "enabled": not reasons,
        "reason": reasons[0] if reasons else None,
        "feature": settings.ai_agent_enabled and provider.configured(),
        "company_enabled": tenant.ai_assistant,
        "tools": sorted(tools.allowed(user)),
        "kinds": p.kinds_for(user),
        "budget": agent.budget(tenant),
        "used": used,
    }


def conversation_for(db, user, conversation_id, language):
    if conversation_id:
        row = a.owned(db, m.AIConversation, conversation_id, user.tenant_id)
        if row.user_id != user.id:
            raise HTTPException(404, "Record was not found in your company")
        return row
    row = m.AIConversation(tenant_id=user.tenant_id, user_id=user.id, language=language)
    db.add(row)
    db.flush()
    return row


@router.post("/api/v1/assistant/turn")
def turn(data: TurnIn, db: DB, user: USER, warehouse: WAREHOUSE):
    _, reasons = available(db, user)
    if reasons:
        raise HTTPException(403, "The assistant is not turned on for your company.")
    conversation = conversation_for(db, user, data.conversation_id, data.language)
    reply, made = agent.run_turn(db, user, warehouse, conversation, data.message, data.language)
    return {"conversation_id": conversation.id, "reply": reply, "proposals": [shown(x, user) for x in made]}


@router.get("/api/v1/assistant/conversations/{conversation_id}")
def conversation(conversation_id: str, db: DB, user: USER):
    row = a.owned(db, m.AIConversation, conversation_id, user.tenant_id)
    if row.user_id != user.id and user.role != "Owner":
        raise HTTPException(404, "Record was not found in your company")
    steps = db.scalars(
        select(m.AIStep)
        .where(m.AIStep.conversation_id == row.id, m.AIStep.role.in_(["user", "assistant"]), m.AIStep.content != "")
        .order_by(m.AIStep.created_at)
    ).all()
    found = db.scalars(
        select(m.AIProposal).where(m.AIProposal.conversation_id == row.id).order_by(m.AIProposal.created_at)
    ).all()
    for x in found:
        p.refresh(db, user, x)
    return {
        "id": row.id,
        "messages": [{"role": s.role, "content": s.content, "at": stamp(s.created_at)} for s in steps],
        "proposals": [shown(x, user) for x in found],
    }


@router.post("/api/v1/assistant/proposals/{proposal_id}/approve")
def approve(proposal_id: str, data: ApproveIn, db: DB, user: USER):
    return shown(p.approve(db, user, proposal_id, data.post, data.expected_total), user)


@router.post("/api/v1/assistant/proposals/{proposal_id}/reject")
def reject(proposal_id: str, data: RejectIn, db: DB, user: USER):
    return shown(p.reject(db, user, proposal_id, data.reason), user)


@router.get("/api/v1/assistant/log")
def log(db: DB, user: USER, limit: int = Query(30, ge=1, le=200)):
    """Every conversation with its proposals and decisions. Owners see the company's; others their own."""
    query = select(m.AIConversation).where(m.AIConversation.tenant_id == user.tenant_id)
    if user.role != "Owner":
        query = query.where(m.AIConversation.user_id == user.id)
    rows = db.scalars(query.order_by(m.AIConversation.created_at.desc()).limit(limit)).all()
    ids = [x.id for x in rows]
    names = dict(db.execute(select(m.User.id, m.User.name).where(m.User.tenant_id == user.tenant_id)).all())
    by = {}
    for x in db.scalars(select(m.AIProposal).where(m.AIProposal.conversation_id.in_(ids))) if ids else []:
        by.setdefault(x.conversation_id, []).append(x)
    first = {}
    for s in (
        db.scalars(
            select(m.AIStep)
            .where(m.AIStep.conversation_id.in_(ids), m.AIStep.role == "user")
            .order_by(m.AIStep.created_at)
        )
        if ids
        else []
    ):
        first.setdefault(s.conversation_id, s.content or "(text removed after a year)")
    tokens = (
        dict(
            db.execute(
                select(m.AIStep.conversation_id, func.sum(m.AIStep.tokens_in + m.AIStep.tokens_out))
                .where(m.AIStep.conversation_id.in_(ids))
                .group_by(m.AIStep.conversation_id)
            ).all()
        )
        if ids
        else {}
    )
    return [
        {
            "id": x.id,
            "user": names.get(x.user_id),
            "created_at": stamp(x.created_at),
            "first_message": first.get(x.id, ""),
            "tokens": int(tokens.get(x.id) or 0),
            "proposals": [
                {**shown(r, user), "decided_by": names.get(r.decided_by)}
                for r in sorted(by.get(x.id, []), key=lambda r: r.created_at)
            ],
        }
        for x in rows
    ]


@router.get("/api/v1/assistant/usage")
def usage(db: DB, user: USER):
    require(user, {"Owner"})
    tenant = db.get(m.Tenant, user.tenant_id)
    start = today().replace(day=1)
    rows = db.scalars(
        select(m.AIUsage).where(m.AIUsage.tenant_id == tenant.id, m.AIUsage.date >= start).order_by(m.AIUsage.date)
    ).all()
    counts = dict(
        db.execute(
            select(m.AIProposal.status, func.count(m.AIProposal.id))
            .where(m.AIProposal.tenant_id == tenant.id, m.AIProposal.created_at >= start)
            .group_by(m.AIProposal.status)
        ).all()
    )
    total = lambda key: sum(int(getattr(x, key) or 0) for x in rows)
    return {
        "month": start.isoformat()[:7],
        "turns": total("turns"),
        "tokens_in": total("tokens_in"),
        "tokens_cached": total("tokens_cached"),
        "tokens_out": total("tokens_out"),
        "cost_usd": str(round(sum(float(x.cost or 0) for x in rows), 4)),
        "priced": bool(settings.ai_price_input or settings.ai_price_output),
        "budget": agent.budget(tenant),
        "proposals": {k: int(counts.get(k, 0)) for k in ["pending", "approved", "rejected", "expired"]},
        "days": [
            {"date": x.date.isoformat(), "turns": x.turns or 0, "tokens": (x.tokens_in or 0) + (x.tokens_out or 0)}
            for x in rows
        ],
        "enabled": tenant.ai_assistant,
        "feature": settings.ai_agent_enabled and provider.configured(),
        "model": settings.ai_model,
        "small_model": settings.ai_model_small or None,
    }


@router.put("/api/v1/assistant/settings")
def assistant_settings(data: AssistantSettingsIn, db: DB, user: USER):
    require(user, {"Owner"})
    tenant = a.tenant_lock(db, user.tenant_id)
    tenant.ai_assistant, tenant.ai_token_budget = data.enabled, data.token_budget
    a.audit(db, user, "assistant.settings", tenant.id, {"enabled": data.enabled, "token_budget": data.token_budget})
    return {"enabled": tenant.ai_assistant, "token_budget": tenant.ai_token_budget, "budget": agent.budget(tenant)}
