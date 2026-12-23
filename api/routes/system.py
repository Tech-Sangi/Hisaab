"""Health check, insights, notifications, the audit log and background jobs."""

from datetime import timezone

from fastapi import APIRouter, HTTPException
from sqlalchemy import select, text

from .. import accounting as a, insights, models as m, schemas as s
from .. import __version__
from .. import billing, scope as sc
from ..calendar import today
from ..config import settings
from ..deps import DB, FIN, USER, WAREHOUSE
from ..security import FINANCE, require

router = APIRouter()


@router.get("/api/v1/health")
def health(db: DB):
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": "ready",
        "version": __version__,
        "tax_billing_enabled": settings.tax_billing_enabled,
    }


@router.get("/api/v1/insights")
def insight_snapshot(db: DB, user: FIN, warehouse: WAREHOUSE):
    billing.require_feature(db, user.tenant_id, "insights")
    return insights.snapshot(db, user.tenant_id, warehouse)


@router.post("/api/v1/insights/ask")
def ask(data: s.AskIn, db: DB, user: FIN, warehouse: WAREHOUSE):
    billing.require_feature(db, user.tenant_id, "insights")
    a.tenant_lock(db, user.tenant_id)
    usage = db.scalar(select(m.AIUsage).where(m.AIUsage.tenant_id == user.tenant_id, m.AIUsage.date == today()))
    if usage is None:
        usage = m.AIUsage(tenant_id=user.tenant_id, date=today(), requests=0)
        db.add(usage)
    if usage.requests >= settings.ai_daily_limit:
        raise HTTPException(429, "Your daily explanation limit is reached. Numeric insights remain available.")
    usage.requests += 1
    evidence = insights.snapshot(db, user.tenant_id, warehouse)
    result = insights.answer(data.question, data.language, evidence)
    db.commit()
    explanation = insights.provider_explanation(settings, data.question, data.language, evidence)
    if explanation:
        result["suggestion"], result["provider_status"] = explanation, "ai_assisted"
    elif settings.ai_api_key:
        result["provider_status"] = "fallback"
    return result


@router.get("/api/v1/notifications")
def notifications(db: DB, user: USER, warehouse: WAREHOUSE):
    """What needs attention right now, for this person's role and warehouse."""
    from ..notifications import notifications as current

    return current(db, user, warehouse)


@router.get("/api/v1/audit")
def audit_log(db: DB, user: USER):
    # Owner only: transaction rows carry document numbers and totals from every warehouse.
    require(user, {"Owner"})
    rows = db.scalars(
        select(m.Audit).where(m.Audit.tenant_id == user.tenant_id).order_by(m.Audit.created_at.desc()).limit(500)
    ).all()
    names = dict(db.execute(select(m.User.id, m.User.name).where(m.User.tenant_id == user.tenant_id)).all())
    # SQLite drops the zone on read; stored values are always UTC.
    stamp = lambda x: (x if x.tzinfo else x.replace(tzinfo=timezone.utc)).isoformat()
    return [
        {
            "id": x.id,
            "action": x.action,
            "record_id": x.record_id,
            "details": x.details,
            "user_id": x.user_id,
            "user_name": names.get(x.user_id),
            "created_at": stamp(x.created_at),
        }
        for x in rows
    ]


@router.post("/api/v1/jobs", status_code=201)
def create_job(data: dict, db: DB, user: FIN, warehouse: WAREHOUSE):
    kind = data.get("kind")
    if kind not in {"insights", "pdf", "import"}:
        raise HTTPException(422, "Choose insights, pdf, or import")
    # A read-only company reaches this route only so it can still print PDFs (deps.READ_ONLY_ALLOWED).
    if kind != "pdf" and (reason := billing.read_only_reason(db, user.tenant_id)):
        raise HTTPException(402, reason)
    if kind in ("insights", "import"):
        billing.require_feature(db, user.tenant_id, "insights" if kind == "insights" else "imports")
    if kind == "pdf":
        sc.readable(db, user, data.get("document_id"))
    if kind == "import":
        require(user, FINANCE)
        a.owned(db, m.ImportBatch, data.get("batch_id"), user.tenant_id)
    payload = {k: data[k] for k in ["document_id", "batch_id"] if k in data}
    if kind == "insights" and warehouse:
        payload["warehouse_id"] = warehouse  # the worker also re-applies a staff member's own warehouse
    job = m.Job(tenant_id=user.tenant_id, created_by=user.id, kind=kind, payload=payload)
    db.add(job)
    db.flush()
    return {"id": job.id, "status": job.status}


@router.get("/api/v1/jobs/{job_id}")
def job_status(job_id: str, db: DB, user: FIN):
    job = a.owned(db, m.Job, job_id, user.tenant_id)
    if sc.assigned(user) and job.created_by != user.id:
        raise HTTPException(404, "Record was not found in your company")
    if job.kind == "pdf" and job.payload.get("document_id"):
        # Its result is the whole PDF: only for someone who may still see the document.
        sc.readable(db, user, job.payload["document_id"])
    own = sc.assigned(user)
    if job.kind == "insights" and own and job.result and job.result.get("warehouse_id") != own:
        # Worked out for another warehouse (or the whole company) before they were moved here.
        raise HTTPException(404, "Record was not found in your company")
    return {"id": job.id, "kind": job.kind, "status": job.status, "result": job.result, "attempts": job.attempts}
