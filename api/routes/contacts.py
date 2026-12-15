"""Customers and suppliers, the walk-in customer and statements."""

from decimal import Decimal

from fastapi import APIRouter, HTTPException
from sqlalchemy import func, select

from .. import accounting as a, models as m, reports, schemas as s
from .. import scope as sc
from ..calendar import today
from ..deps import DB, USER, WAREHOUSE
from ..security import READ_COSTS, require

router = APIRouter()


@router.get("/api/v1/contacts")
def contacts(db: DB, user: USER, warehouse: WAREHOUSE):
    result = []
    # Scoped to a warehouse, a balance is what the contact owes (or is owed by) that warehouse.
    owed = reports.contact_balances(db, user.tenant_id, warehouse_id=warehouse) if user.role != "Warehouse" else {}
    for row in db.scalars(select(m.Contact).where(m.Contact.tenant_id == user.tenant_id).order_by(m.Contact.name)):
        if user.role == "Sales" and row.kind == "supplier":
            continue
        value = {"id": row.id, **{key: getattr(row, key) for key in s.ContactIn.model_fields}}
        if user.role != "Warehouse":
            value["balance"] = str(owed.get(row.id, a.money(a.ZERO)))
        result.append(value)
    return result


@router.post("/api/v1/contacts", status_code=201)
def add_contact(data: s.ContactIn, db: DB, user: USER):
    require(user, {"Owner", "Accountant", "Sales"})
    if user.role == "Sales" and data.kind != "customer":
        raise HTTPException(403, "Sales staff may create customer contacts only")
    reserved_name(data.name)
    row = m.Contact(tenant_id=user.tenant_id, **data.model_dump())
    db.add(row)
    db.flush()
    a.audit(db, user, "contact.created", row.id)
    return {"id": row.id, **data.model_dump(mode="json")}


WALK_IN = "Walk-in customer"


def is_walk_in(name: str) -> bool:
    return " ".join(name.split()).casefold() == WALK_IN.casefold()


def reserved_name(name: str) -> None:
    # Counter sales find the shared walk-in customer by this name, so no other contact may take it.
    if is_walk_in(name):
        raise HTTPException(422, "“Walk-in customer” is kept for counter sales. Choose another name for this contact.")


@router.put("/api/v1/contacts/{contact_id}")
def update_contact(contact_id: str, data: s.ContactIn, db: DB, user: USER):
    require(user, {"Owner", "Accountant", "Sales"})
    row = a.owned(db, m.Contact, contact_id, user.tenant_id)
    if user.role == "Sales" and (row.kind != "customer" or data.kind != "customer"):
        raise HTTPException(403, "Sales staff may edit customer contacts only")
    if row.name == WALK_IN and row.kind == "customer":
        if data.name != WALK_IN or data.kind != "customer":
            raise HTTPException(
                422, "The walk-in customer is shared by counter sales, so its name and type stay as they are."
            )
    else:
        reserved_name(data.name)
    # Once a contact has transactions, a narrower type would no longer fit some of them.
    if (
        data.kind != row.kind
        and data.kind != "both"
        and db.scalar(
            select(m.Document.id)
            .where(m.Document.tenant_id == user.tenant_id, m.Document.contact_id == row.id)
            .limit(1)
        )
    ):
        raise HTTPException(
            422, "This contact already has transactions, so its type can only change to Customer and supplier."
        )
    changed = sorted(key for key, value in data.model_dump().items() if getattr(row, key) != value)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    db.flush()
    if changed:
        a.audit(db, user, "contact.updated", row.id, {"fields": changed})
    return {"id": row.id, **data.model_dump(mode="json")}


@router.post("/api/v1/contacts/walk-in")
def walk_in_contact(db: DB, user: USER):
    """The shared customer for counter sales where the buyer gives no name. Created on first use."""
    require(user, {"Owner", "Accountant", "Sales"})
    # Should a company already hold a second contact with this name (renamed before the name was reserved),
    # the real walk-in customer is the one never renamed into it, then the one created first.
    matches = db.scalars(
        select(m.Contact).where(
            m.Contact.tenant_id == user.tenant_id, m.Contact.name == WALK_IN, m.Contact.kind == "customer"
        )
    ).all()
    if len(matches) > 1:
        ids = [x.id for x in matches]
        history = db.scalars(
            select(m.Audit).where(
                m.Audit.tenant_id == user.tenant_id,
                m.Audit.record_id.in_(ids),
                m.Audit.action.in_(["contact.created", "contact.updated"]),
            )
        ).all()
        renamed = {
            x.record_id
            for x in history
            if x.action == "contact.updated" and "name" in ((x.details or {}).get("fields") or [])
        }
        created = {}
        for x in history:
            if x.action == "contact.created":
                created[x.record_id] = min(created.get(x.record_id, x.created_at), x.created_at)
        matches.sort(key=lambda x: (x.id in renamed, x.id not in created, created.get(x.id) or 0, x.id))
    row = matches[0] if matches else None
    if row is None:
        row = m.Contact(tenant_id=user.tenant_id, name=WALK_IN, kind="customer", credit_days=0)
        db.add(row)
        db.flush()
        a.audit(db, user, "contact.created", row.id)
        db.commit()
    return {
        "id": row.id,
        "name": row.name,
        "kind": row.kind,
        "pan": row.pan,
        "phone": row.phone,
        "email": row.email,
        "address": row.address,
        "credit_days": row.credit_days,
    }


@router.get("/api/v1/contacts/{contact_id}/statement")
def statement(contact_id: str, db: DB, user: USER, warehouse: WAREHOUSE):
    require(user, READ_COSTS | {"Sales"})
    contact = a.owned(db, m.Contact, contact_id, user.tenant_id)
    if user.role == "Sales" and contact.kind != "customer":
        raise HTTPException(403, "Supplier statements are restricted")
    doc_query = select(m.Document).where(m.Document.tenant_id == user.tenant_id, m.Document.contact_id == contact.id)
    docs = db.scalars(
        (doc_query.where(sc.document_filter(warehouse)) if warehouse else doc_query).order_by(
            m.Document.date.desc(), m.Document.created_at.desc()
        )
    ).all()
    # Money received or paid that isn't yet set against an invoice. Refunds and reversed payments don't count.
    payments = [
        doc
        for doc in docs
        if doc.status == "posted" and doc.kind in {"receipt", "payment"} and not doc.payload.get("refund")
    ]
    unallocated = a.ZERO
    if payments:
        ids = [doc.id for doc in payments]
        used = dict(
            db.execute(
                select(m.Allocation.payment_id, func.sum(m.Allocation.amount))
                .where(m.Allocation.tenant_id == user.tenant_id, m.Allocation.payment_id.in_(ids))
                .group_by(m.Allocation.payment_id)
            ).all()
        )
        reversed_ids = set(db.scalars(a.reversal_query(user.tenant_id).where(m.Document.reference_id.in_(ids))))
        unallocated = sum(
            (doc.total - Decimal(str(used.get(doc.id, 0))) for doc in payments if doc.id not in reversed_ids),
            a.ZERO,
        )
    running, history = a.ZERO, []
    line_query = (
        select(m.LedgerLine, m.Journal)
        .join(m.Journal, m.LedgerLine.journal_id == m.Journal.id)
        .where(m.LedgerLine.tenant_id == user.tenant_id, m.LedgerLine.contact_id == contact.id)
    )
    if warehouse:
        line_query = line_query.where(m.LedgerLine.warehouse_id == warehouse)
    rows = db.execute(line_query.order_by(m.Journal.date, m.Journal.id)).all()
    for line, journal in rows:
        running += (line.credit - line.debit) if line.account == "2000" else (line.debit - line.credit)
        history.append(
            {
                "date": str(journal.date),
                "description": journal.description,
                "debit": str(line.debit),
                "credit": str(line.credit),
                "balance": str(a.money(running)),
                "document_id": journal.document_id,
            }
        )
    invoices = [
        doc
        for doc in docs
        if doc.status == "posted" and doc.kind == ("purchase_bill" if contact.kind == "supplier" else "sale")
    ]
    owed = a.outstanding_many(db, user.tenant_id, invoices)
    today_ = today()
    aging = []
    for doc in sorted(invoices, key=lambda x: x.due_date or x.date):
        if owed[doc.id] <= 0:
            continue
        overdue = max(0, (today_ - (doc.due_date or doc.date)).days)
        bucket = (
            "current"
            if not overdue
            else "1–30"
            if overdue <= 30
            else "31–60"
            if overdue <= 60
            else "61–90"
            if overdue <= 90
            else "90+"
        )
        aging.append(
            {
                "id": doc.id,
                "number": doc.number,
                "contact_id": contact.id,
                "contact_name": contact.name,
                "date": str(doc.date),
                "due_date": str(doc.due_date or doc.date),
                "amount": str(owed[doc.id]),
                "days_overdue": overdue,
                "bucket": bucket,
                "href": f"/documents/{doc.id}",
            }
        )
    return {
        "contact": {"id": contact.id, **{key: getattr(contact, key) for key in s.ContactIn.model_fields}},
        "balance": str(a.money(running)),
        "unallocated": str(a.money(unallocated)),
        "documents": a.serialize_docs(db, docs, user),
        "ledger": history,
        "aging": aging,
    }
