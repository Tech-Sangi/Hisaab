"""How documents are shown: draft previews, product names and the API's document shape."""

from decimal import ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select
from .. import models as m
from ..security import can_read_document, READ_COSTS
from ..vat import split_vat
from .core import D, QTY, ZERO, money, owned
from .balances import (
    REVERSIBLE,
    advances_for,
    converted_invoice,
    outstanding,
    outstanding_many,
    reversal_of,
    reversals_of,
)


FIELD_NAMES = {
    "quantity": "quantity",
    "unit_price": "rate",
    "discount": "discount",
    "amount": "amount",
    "debit": "debit",
    "credit": "credit",
}
TOO_LARGE = {"decimal_max_digits", "decimal_whole_digits", "less_than_equal", "less_than"}


def draft_problem(error):
    """One validation error from a stored draft, in words: "the quantity on line 1 is too large"."""
    loc = [x for x in error.get("loc", ()) if not isinstance(x, str) or x in FIELD_NAMES or x in {"lines", "entries"}]
    field = next((FIELD_NAMES[x] for x in reversed(loc) if isinstance(x, str) and x in FIELD_NAMES), None)
    row = next((x + 1 for x in loc if isinstance(x, int)), None)
    where = f" on line {row}" if row else ""
    if field and error.get("type") in TOO_LARGE:
        return f"the {field}{where} is too large to record"
    message = str(error.get("msg", "")).removeprefix("Value error, ")
    return f"{message[:1].lower()}{message[1:]}{where}" if message else "it no longer passes the checks"


def draft_preview(db, tenant_id, doc):
    """A draft as it will read once posted: priced lines, net, VAT and total, worked out the way
    posting does, without touching stock or the books. Used to print a draft for checking."""
    from types import SimpleNamespace

    payload = dict(doc.payload)
    raw = payload.get("lines") or []
    ids = {x.get("product_id") for x in raw if x.get("product_id")}
    products = (
        {p.id: p for p in db.scalars(select(m.Product).where(m.Product.tenant_id == tenant_id, m.Product.id.in_(ids)))}
        if ids
        else {}
    )
    reference = db.get(m.Document, doc.reference_id) if doc.reference_id else None
    original_lines = (
        {x["product_id"]: x for x in (reference.payload.get("lines") or [])}
        if reference and reference.tenant_id == tenant_id
        else {}
    )
    returning = doc.kind.endswith("return")
    split = None
    if raw and not returning:
        amounts = [
            money(D(str(x.get("quantity") or 0)) * D(str(x.get("unit_price") or 0)) - D(str(x.get("discount") or 0)))
            for x in raw
        ]
        split = split_vat(
            amounts, [D(str(x.get("tax_rate") or 0)) for x in raw], bool(payload.get("prices_include_vat"))
        )
    lines, net, tax = [], ZERO, ZERO
    for index, item in enumerate(raw):
        product = products.get(item.get("product_id"))
        pack = product and item.get("unit") == "pack"
        size = D(str(product.pack_size)) if pack and product.pack_size else D(1)
        qty = (D(str(item.get("quantity") or 0)) * size).quantize(QTY, rounding=ROUND_HALF_UP)
        unit_price = D(str(item.get("unit_price") or 0)) / size
        original = original_lines.get(item.get("product_id"))
        if returning and original and D(original["quantity"]):
            share = qty / D(original["quantity"])
            line_net, line_tax, unit_price = (
                money(D(original["net"]) * share),
                money(D(original["tax"]) * share),
                D(original["unit_price"]),
            )
        elif split:
            line_net, line_tax = split[index]
        else:
            line_net, line_tax = ZERO, ZERO
        lines.append(
            {
                **item,
                "name": product.name if product else item.get("name", ""),
                "unit": product.unit if product else item.get("unit", ""),
                "quantity": str(qty),
                "unit_price": str(money(unit_price)),
                "discount": str(item.get("discount") or 0),
                "net": str(line_net),
                "tax": str(line_tax),
                "total": str(line_net + line_tax),
            }
        )
        net += line_net
        tax += line_tax
    total = money(net + tax) if raw else money(D(str(payload.get("amount") or doc.total or 0)))
    if raw:
        payload.update(lines=lines, net=str(net), tax=str(tax))
    keys = ["kind", "number", "date", "due_date", "delivery_date", "job_status", "status"]
    return SimpleNamespace(**{key: getattr(doc, key, None) for key in keys}, total=total, payload=payload)


def unnamed_product_ids(docs):
    return {
        x["product_id"]
        for doc in docs
        for x in (doc.payload or {}).get("lines") or []
        if isinstance(x, dict) and x.get("product_id") and not x.get("name")
    }


def products_by_id(db, tenant_id, ids):
    return (
        {p.id: p for p in db.scalars(select(m.Product).where(m.Product.tenant_id == tenant_id, m.Product.id.in_(ids)))}
        if ids
        else {}
    )


# Fields name_lines() adds for display. A client that saves a draft back as it was loaded sends them too.
DISPLAY_ONLY = {"name", "sku", "unit_label", "missing_product"}


def without_display_fields(lines):
    return [{k: v for k, v in x.items() if k not in DISPLAY_ONLY} if isinstance(x, dict) else x for x in lines]


def name_lines(lines, products):
    """CAT-01: a draft stores only product ids; show each line with the product's current name, SKU and unit.
    A line whose product cannot be found is flagged, never matched to another SKU, and posting it is refused."""
    named = []
    for x in lines:
        if not isinstance(x, dict) or not x.get("product_id") or x.get("name"):
            named.append(x)
            continue
        product = products.get(x["product_id"])
        if not product:
            named.append({**x, "missing_product": True})
            continue
        named.append(
            {
                **x,
                "name": x.get("charge_name") or product.name,
                "sku": product.sku,
                "unit_label": product.pack_unit if x.get("unit") == "pack" else product.unit,
            }
        )
    return named


def serialize_docs(db, docs, user):
    """Serialize a list with batched lookups, so long lists don't run queries per row."""
    docs = [doc for doc in docs if can_read_document(user, doc.kind)]
    products = products_by_id(db, user.tenant_id, unnamed_product_ids(docs))
    owed = outstanding_many(db, user.tenant_id, docs)
    contact_ids = {doc.contact_id for doc in docs if doc.contact_id}
    contacts = (
        {
            c.id: c
            for c in db.scalars(
                select(m.Contact).where(m.Contact.tenant_id == user.tenant_id, m.Contact.id.in_(contact_ids))
            )
        }
        if contact_ids
        else {}
    )
    reversals = reversals_of(
        db, user.tenant_id, [doc for doc in docs if doc.kind in REVERSIBLE and doc.status == "posted"]
    )
    return [
        serialize_doc(db, doc, user, owed=owed[doc.id], contacts=contacts, reversals=reversals, products=products)
        for doc in docs
    ]


def serialize_doc(db, doc, user, owed=None, contacts=None, reversals=None, products=None):
    if not can_read_document(user, doc.kind):
        raise HTTPException(403, "This transaction is restricted to your accounting team")
    if doc.contact_id:
        contact = (
            contacts[doc.contact_id] if contacts is not None else owned(db, m.Contact, doc.contact_id, user.tenant_id)
        )
    else:
        contact = None
    payload = dict(doc.payload)
    missing = unnamed_product_ids([doc])
    if missing:
        payload["lines"] = name_lines(
            payload["lines"], products if products is not None else products_by_id(db, user.tenant_id, missing)
        )
    if user.role not in READ_COSTS:
        payload = {k: v for k, v in payload.items() if k not in {"entries", "cost_total"}}
        payload["lines"] = [
            {
                k: v
                for k, v in line.items()
                if k not in {"unit_cost", "cost", "inventory_cost"}
                and not (
                    doc.kind in {"goods_receipt", "purchase_return", "stock_adjustment", "transfer"}
                    and k in {"unit_price", "net", "tax", "total"}
                )
            }
            for line in payload.get("lines", [])
        ]
        if user.role == "Warehouse":
            payload.pop("net", None)
            payload.pop("tax", None)
            payload["amount"] = "0.00"
    financial = user.role != "Warehouse"
    links = {}
    if doc.kind == "quotation":
        invoice = converted_invoice(db, doc)
        links["converted_to"] = (
            {"id": invoice.id, "number": invoice.number, "status": invoice.status} if invoice else None
        )
        if financial:
            links["advance_paid"] = str(money(sum((r.total for r in advances_for(db, doc)), ZERO)))
    if doc.kind in REVERSIBLE and doc.status == "posted":
        links["reversed_by"] = reversals.get(doc.id) if reversals is not None else reversal_of(db, doc)
    return {
        **links,
        "id": doc.id,
        "kind": doc.kind,
        "date": doc.date.isoformat(),
        "due_date": doc.due_date.isoformat() if doc.due_date else None,
        "contact_id": doc.contact_id,
        "contact_name": contact.name if contact else None,
        "warehouse_id": doc.warehouse_id,
        "reference_id": doc.reference_id,
        "number": doc.number,
        "status": doc.status,
        "total": str(money(doc.total)) if financial else "0.00",
        "outstanding": str(owed if owed is not None else outstanding(db, doc)) if financial else "0.00",
        "payload": payload,
        "version": doc.version,
        "job_status": doc.job_status,
        "delivery_date": doc.delivery_date.isoformat() if doc.delivery_date else None,
        "created_at": doc.created_at.isoformat(),
        "posted_at": doc.posted_at.isoformat() if doc.posted_at else None,
    }
