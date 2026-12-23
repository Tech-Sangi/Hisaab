"""The assistant's tools: short typed schemas the model may call, and the code that answers them.

Read tools return a few fields the person could already see on screen: ids, names, balances and
quantities, never phone numbers, emails, PAN or addresses. Proposal tools only store a pending
proposal (api/ai/proposals.py). Each person gets the tools their role allows; the company, user
and warehouse always come from the session, never from the model.
"""

import json
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, or_, select

from .. import accounting as a
from .. import models as m
from .. import reports
from .. import scope as sc
from ..calendar import today
from ..security import FINANCE, READ_COSTS, can_read_document
from . import proposals as p

LIMIT = 8


def fn(name, description, properties=None, required=()):
    return {
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": {
                "type": "object",
                "properties": properties or {},
                "required": list(required),
                "additionalProperties": False,
            },
        },
    }


STR = {"type": "string"}
NUM = {"type": "number"}
LINE = {
    "type": "object",
    "properties": {"product_id": STR, "quantity": NUM, "unit_price": NUM, "discount": NUM},
    "required": ["product_id", "quantity"],
    "additionalProperties": False,
}


def schemas(user):
    """The tools this person may use, always in the same order so the provider can cache the prefix."""
    tools = [
        fn(
            "find_contacts",
            "Search customers/suppliers by name. Returns id, name, kind, balance.",
            {"query": STR, "kind": {"type": "string", "enum": ["customer", "supplier"]}},
            ["query"],
        ),
        fn(
            "find_products",
            "Search products by name or SKU. Returns id, name, unit, sale_price, stock.",
            {"query": STR},
            ["query"],
        ),
        fn("low_stock", "Products at or below reorder level, with suggested quantity and last supplier."),
        fn(
            "recent_documents",
            "Latest records, optionally of one kind or one contact.",
            {"kind": STR, "contact_id": STR},
        ),
        fn("list_warehouses", "The company's warehouses (id, name)."),
    ]
    if user.role != "Warehouse":
        tools.append(fn("receivables", "Unpaid sales invoices, oldest first.", {"min_days_overdue": NUM}))
    if user.role in READ_COSTS:
        tools.append(fn("business_summary", "This month's cash, sales, profit, overdue, stock value."))
    kinds = p.kinds_for(user)
    if kinds:
        tools.append(
            fn(
                "propose_document",
                "Propose a record for the person to approve. Never claims it is saved. Use ids from find_*. "
                "Omit unit_price to use the product price (sales) or last purchase rate (purchases). "
                "A sale with no named customer: omit contact_id; it is a cash counter sale to the walk-in customer.",
                {
                    "kind": {"type": "string", "enum": kinds},
                    "contact_id": STR,
                    "lines": {"type": "array", "items": LINE, "maxItems": 30},
                    "amount": NUM,
                    "paid_by": {"type": "string", "enum": ["cash", "bank"]},
                    "cash_sale": {"type": "boolean"},
                    "expense_category": {"type": "string", "enum": list(p.EXPENSE_ACCOUNTS)},
                    "invoice_id": STR,
                    "reference_id": STR,
                    "warehouse_id": STR,
                    "destination_warehouse_id": STR,
                    "date": {"type": "string", "description": "YYYY-MM-DD, default today"},
                    "notes": STR,
                },
                ["kind"],
            )
        )
    if p.can_add_contact(user):
        tools.append(
            fn(
                "propose_contact",
                "Propose a new customer or supplier.",
                {
                    "name": STR,
                    "kind": {"type": "string", "enum": ["customer", "supplier", "both"]},
                    "phone": STR,
                    "credit_days": NUM,
                },
                ["name", "kind"],
            )
        )
    if p.can_add_product(user):
        tools.append(
            fn(
                "propose_product",
                "Propose a new product.",
                {
                    "name": STR,
                    "unit": STR,
                    "category": STR,
                    "sale_price": NUM,
                    "reorder_level": NUM,
                    "track_stock": {"type": "boolean"},
                },
                ["name"],
            )
        )
    if user.role in {"Owner", "Accountant"}:
        tools.append(
            fn(
                "propose_reversal",
                "Propose undoing a posted receipt, payment or transfer.",
                {"document_id": STR},
                ["document_id"],
            )
        )
    return tools


def allowed(user):
    return {t["function"]["name"] for t in schemas(user)}


def money_visible(user):
    return user.role != "Warehouse"


def find_contacts(db, user, warehouse, args):
    query = f"%{(args.get('query') or '').strip()[:60]}%"
    rows = db.scalars(
        select(m.Contact)
        .where(m.Contact.tenant_id == user.tenant_id, m.Contact.name.ilike(query))
        .order_by(m.Contact.name)
        .limit(LIMIT * 2)
    ).all()
    kind = args.get("kind")
    rows = [
        r
        for r in rows
        if (not kind or r.kind in {kind, "both"}) and not (user.role == "Sales" and r.kind == "supplier")
    ][:LIMIT]
    owed = reports.contact_balances(db, user.tenant_id, warehouse_id=warehouse) if money_visible(user) else {}
    return [
        {
            "id": r.id,
            "name": r.name,
            "kind": r.kind,
            **({"balance": str(owed.get(r.id, a.money(a.ZERO)))} if money_visible(user) else {}),
        }
        for r in rows
    ]


def stock_in(db, user, warehouse, ids):
    query = select(m.Stock.product_id, func.sum(m.Stock.quantity)).where(
        m.Stock.tenant_id == user.tenant_id, m.Stock.product_id.in_(ids)
    )
    if warehouse:
        query = query.where(m.Stock.warehouse_id == warehouse)
    return dict(db.execute(query.group_by(m.Stock.product_id)).all()) if ids else {}


def find_products(db, user, warehouse, args):
    query = f"%{(args.get('query') or '').strip()[:60]}%"
    rows = db.scalars(
        select(m.Product)
        .where(m.Product.tenant_id == user.tenant_id, or_(m.Product.name.ilike(query), m.Product.sku.ilike(query)))
        .order_by(m.Product.name)
        .limit(LIMIT)
    ).all()
    stock = stock_in(db, user, warehouse, [r.id for r in rows])
    return [
        {
            "id": r.id,
            "name": r.name,
            "sku": r.sku,
            "unit": r.unit,
            **({"sale_price": str(r.sale_price)} if money_visible(user) else {}),
            "stock": str(stock.get(r.id, Decimal("0"))) if r.track_stock else "not tracked",
        }
        for r in rows
    ]


def last_supplier(db, tenant_id, product_id):
    docs = db.scalars(
        select(m.Document)
        .where(
            m.Document.tenant_id == tenant_id, m.Document.kind.in_(p.PURCHASE_KINDS), m.Document.contact_id.is_not(None)
        )
        .order_by(m.Document.date.desc(), m.Document.created_at.desc())
        .limit(60)
    )
    for doc in docs:
        if any(x.get("product_id") == product_id for x in doc.payload.get("lines") or []):
            return doc.contact_id
    return None


def low_stock(db, user, warehouse, args):
    alerts = reports.summary(db, user.tenant_id, warehouse_id=warehouse)["stock_alerts"][:20]
    names = dict(db.execute(select(m.Contact.id, m.Contact.name).where(m.Contact.tenant_id == user.tenant_id)).all())
    result = []
    for x in alerts:
        # Suppliers and purchases are for the finance roles, as on the purchase pages.
        supplier = last_supplier(db, user.tenant_id, x["id"]) if user.role in FINANCE else None
        level, have = Decimal(x["reorder_level"]), Decimal(x["quantity"])
        result.append(
            {
                "product_id": x["id"],
                "name": x["name"],
                "unit": x["unit"],
                "stock": x["quantity"],
                "reorder_level": x["reorder_level"],
                # Enough to reach twice the reorder level: one level for safety, one to sell.
                "suggested_quantity": str(max(level * 2 - have, level)),
                "last_supplier": {"id": supplier, "name": names.get(supplier)} if supplier else None,
            }
        )
    return result


def recent_documents(db, user, warehouse, args):
    query = select(m.Document).where(m.Document.tenant_id == user.tenant_id)
    if warehouse:
        query = query.where(sc.document_filter(warehouse))
    if args.get("kind"):
        query = query.where(m.Document.kind == args["kind"])
    if args.get("contact_id"):
        query = query.where(m.Document.contact_id == args["contact_id"])
    docs = [
        d
        for d in db.scalars(query.order_by(m.Document.date.desc(), m.Document.created_at.desc()).limit(30))
        if can_read_document(user, d.kind) and sc.visible(user, d)
    ][:LIMIT]
    names = dict(db.execute(select(m.Contact.id, m.Contact.name).where(m.Contact.tenant_id == user.tenant_id)).all())
    return [
        {
            "id": d.id,
            "number": d.number,
            "kind": d.kind,
            "date": d.date.isoformat(),
            "status": d.status,
            "contact": names.get(d.contact_id),
            **({"total": str(a.money(d.total))} if money_visible(user) else {}),
        }
        for d in docs
    ]


def list_warehouses(db, user, warehouse, args):
    rows = sc.warehouse_list(db, user.tenant_id)
    own = sc.assigned(user)
    return [{"id": w["id"], "name": w["name"]} for w in rows if not own or w["id"] == own]


def receivables(db, user, warehouse, args):
    days = int(args.get("min_days_overdue") or 0)
    rows = reports.aging(db, user.tenant_id, "sale", today(), warehouse_id=warehouse)
    rows = sorted((x for x in rows if x["days_overdue"] >= days), key=lambda x: -x["days_overdue"])[:20]
    return [
        {
            "invoice_id": x["id"],
            "number": x["number"],
            "contact_id": x["contact_id"],
            "contact": x["contact_name"],
            "amount": x["amount"],
            "days_overdue": x["days_overdue"],
        }
        for x in rows
    ]


def business_summary(db, user, warehouse, args):
    data = reports.summary(db, user.tenant_id, warehouse_id=warehouse)
    keys = ["cash", "sales", "gross_profit", "net_profit", "overdue", "inventory_value", "receivables", "payables"]
    return {"period": data["period"], **{k: data[k] for k in keys}}


READERS = {
    "find_contacts": find_contacts,
    "find_products": find_products,
    "low_stock": low_stock,
    "recent_documents": recent_documents,
    "list_warehouses": list_warehouses,
    "receivables": receivables,
    "business_summary": business_summary,
}


def run(db, user, warehouse, conversation_id, name, raw_args):
    """Run one tool call. Returns (result for the model, proposal or None). Never raises for bad input."""
    if name not in allowed(user):
        return {"error": f"Tool {name} is not available to this person."}, None
    try:
        args = json.loads(raw_args or "{}") if isinstance(raw_args, str) else dict(raw_args or {})
        if not isinstance(args, dict):
            raise ValueError
    except ValueError:
        return {"error": "Arguments were not valid JSON."}, None
    if name in READERS:
        try:
            with db.begin_nested():  # a failed read leaves nothing behind
                return {"data": READERS[name](db, user, warehouse, args)}, None
        except HTTPException as error:
            return {"error": str(error.detail)}, None
    try:
        with db.begin_nested():
            row = p.propose(db, user, conversation_id, name, args)
    except p.ProposalError as error:
        return {"error": str(error)}, None
    return {
        "proposal_id": row.id,
        "status": "waiting for the person's approval; nothing is saved yet",
        "summary": row.preview,
    }, row
