"""Chart of accounts, journals, period locks and bank statements."""

from datetime import date
import hashlib
import json

from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from .. import accounting as a, imports, models as m, schemas as s
from .. import scope as sc
from ..calendar import today
from ..deps import DB, FIN, USER, WAREHOUSE
from ..security import FINANCE, require

router = APIRouter()


@router.get("/api/v1/accounts")
def accounts(db: DB, user: FIN):
    advanced = db.get(m.Tenant, user.tenant_id).advanced_accounting
    return [
        {"code": code, "name": value[0], "type": value[1]}
        for code, value in a.ACCOUNTS.items()
        if advanced or code != "1900"
    ]


@router.get("/api/v1/journals")
def journals(db: DB, user: FIN, warehouse: WAREHOUSE):
    result = []
    query = select(m.Journal).where(m.Journal.tenant_id == user.tenant_id)
    if warehouse:
        # Only journals with a line in this warehouse's books, and only those lines.
        query = query.where(
            select(m.LedgerLine.id)
            .where(m.LedgerLine.journal_id == m.Journal.id, m.LedgerLine.warehouse_id == warehouse)
            .exists()
        )
    for journal in db.scalars(query.order_by(m.Journal.date.desc()).limit(1000)):
        line_query = select(m.LedgerLine).where(
            m.LedgerLine.tenant_id == user.tenant_id, m.LedgerLine.journal_id == journal.id
        )
        lines = db.scalars(line_query.where(m.LedgerLine.warehouse_id == warehouse) if warehouse else line_query).all()
        result.append(
            {
                "id": journal.id,
                "document_id": journal.document_id,
                "date": str(journal.date),
                "description": journal.description,
                "entries": [
                    {
                        "account": x.account,
                        "name": a.ACCOUNTS[x.account][0],
                        "debit": str(x.debit),
                        "credit": str(x.credit),
                        "contact_id": x.contact_id,
                    }
                    for x in lines
                ],
            }
        )
    return result


@router.post("/api/v1/periods/lock")
def lock_period(data: s.LockIn, db: DB, user: USER):
    require(user, FINANCE)
    tenant = a.tenant_lock(db, user.tenant_id)
    if data.through > today() or (tenant.locked_through and data.through < tenant.locked_through):
        raise HTTPException(422, "Period locks can only advance through today")
    tenant.locked_through = data.through
    a.audit(db, user, "period.locked", tenant.id, {"through": str(data.through)})
    return {"locked_through": str(data.through)}


@router.get("/api/v1/bank-statements")
def bank_rows(db: DB, user: FIN, warehouse: WAREHOUSE):
    query = select(m.BankRow).where(m.BankRow.tenant_id == user.tenant_id)
    if warehouse:
        # A statement row belongs to a warehouse through the transaction it is matched to; unmatched rows belong to none.
        query = query.join(m.Document, m.BankRow.document_id == m.Document.id).where(
            m.Document.tenant_id == user.tenant_id, sc.document_filter(warehouse)
        )
    return [
        {
            "id": x.id,
            "account": x.account,
            "date": str(x.date),
            "description": x.description,
            "amount": str(x.amount),
            "document_id": x.document_id,
        }
        for x in db.scalars(query.order_by(m.BankRow.date.desc()))
    ]


@router.post("/api/v1/bank-statements", status_code=201)
def bank_import(data: s.BankImport, db: DB, user: USER):
    require(user, FINANCE)
    a.tenant_lock(db, user.tenant_id)
    result = []
    for index, row in enumerate(imports.parse_csv(data.csv)):
        try:
            day, amount, description = (
                date.fromisoformat(row["date"]),
                a.money(row["amount"]),
                row["description"][:300],
            )
            if not amount.is_finite() or amount == 0 or abs(amount) > 99999999999:
                raise ValueError("Invalid amount")
        except (KeyError, ValueError, ArithmeticError):
            raise HTTPException(422, f"Invalid bank statement row {index + 2}; use date,description,amount headers")
        fingerprint = hashlib.sha256(
            json.dumps([str(day), str(amount), description, data.account, row.get("reference", "")]).encode()
        ).hexdigest()
        record = m.BankRow(
            tenant_id=user.tenant_id,
            account=data.account,
            date=day,
            description=description,
            amount=amount,
            fingerprint=fingerprint,
        )
        db.add(record)
        db.flush()
        result.append({"id": record.id, "date": str(day), "description": description, "amount": str(amount)})
    a.audit(db, user, "bank.imported", user.tenant_id, {"rows": len(result)})
    return result


@router.post("/api/v1/bank-statements/{row_id}/match")
def bank_match(row_id: str, data: s.MatchIn, db: DB, user: USER):
    require(user, FINANCE)
    a.tenant_lock(db, user.tenant_id)
    row = a.owned(db, m.BankRow, row_id, user.tenant_id)
    doc = a.owned(db, m.Document, data.document_id, user.tenant_id)
    if row.document_id:
        raise HTTPException(409, "This statement transaction is already matched")
    if doc.status != "posted" or doc.date != row.date:
        raise HTTPException(422, "Match a posted transaction on the same date")
    journal = db.scalar(select(m.Journal).where(m.Journal.tenant_id == user.tenant_id, m.Journal.document_id == doc.id))
    amount = sum(
        (
            x.debit - x.credit
            for x in db.scalars(
                select(m.LedgerLine).where(
                    m.LedgerLine.tenant_id == user.tenant_id,
                    m.LedgerLine.journal_id == (journal.id if journal else ""),
                    m.LedgerLine.account == row.account,
                )
            )
        ),
        a.ZERO,
    )
    if amount != row.amount:
        raise HTTPException(422, "The account and exact signed amount must match")
    row.document_id = doc.id
    a.audit(db, user, "bank.matched", row.id, {"document_id": doc.id})
    return {"matched": True}
