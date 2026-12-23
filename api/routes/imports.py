"""CSV import templates, previews and commits."""

from fastapi import APIRouter, Header, HTTPException, Response

from .. import accounting as a, billing, imports, schemas as s
from ..deps import DB, USER
from ..security import FINANCE, require

router = APIRouter()


@router.get("/api/v1/imports/templates/{kind}")
def import_template(kind: str, db: DB, user: USER):
    require(user, FINANCE)
    if kind not in imports.TEMPLATES:
        raise HTTPException(404, "Unknown template")
    return Response(
        imports.TEMPLATES[kind],
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{kind}-template.csv"'},
    )


@router.post("/api/v1/imports/preview")
def import_preview(data: s.ImportIn, db: DB, user: USER):
    require(user, FINANCE)
    billing.require_feature(db, user.tenant_id, "imports")
    batch = imports.preview(db, user, data)
    names = (
        a.warehouse_names(db, [batch.rows[0].get("warehouse_id")])
        if batch.kind == "opening_balances" and batch.rows
        else {}
    )
    warehouse_id = next(iter(names), None)
    return {
        "id": batch.id,
        "valid": not batch.errors,
        "rows": batch.rows[:100],
        "row_count": len(batch.rows),
        "errors": batch.errors,
        "warehouse_id": warehouse_id,
        "warehouse": names.get(warehouse_id),
    }


@router.post("/api/v1/imports/{batch_id}/commit")
def import_commit(batch_id: str, db: DB, user: USER, idempotency_key: str = Header(default="")):
    require(user, FINANCE)
    billing.require_feature(db, user.tenant_id, "imports")
    batch = imports.commit(db, user, batch_id, idempotency_key)
    return {"id": batch.id, "committed": batch.committed, "rows": len(batch.rows)}
