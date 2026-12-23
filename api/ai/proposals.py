"""Proposals: what the assistant would like to record, checked and priced in code, waiting for a person.

build_* validate a proposal the way saving would (role, warehouse, contact type, VAT, period lock)
and work out its lines and totals with the accounting engine's draft preview, without writing to
the books. approve() is the only path from a proposal to a record: it runs the same route code the
forms call, as the person who clicked, after checking everything again.
"""

import hashlib
import json
from datetime import timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select

from .. import accounting as a
from .. import models as m
from .. import schemas as s
from .. import scope as sc
from ..calendar import calendar_info, today
from ..config import settings
from ..security import FINANCE, OPERATIONS, allow_document, require

# What the assistant may propose. Journals, opening balances, stock counts and cash moves stay manual.
AGENT_KINDS = [
    "sale",
    "quotation",
    "receipt",
    "sale_return",
    "purchase_order",
    "goods_receipt",
    "purchase_bill",
    "purchase_return",
    "payment",
    "expense",
    "transfer",
]
EXPENSE_ACCOUNTS = {"general": "6000", "rent_utilities": "6100", "transport": "6200"}
PURCHASE_KINDS = {"purchase_order", "goods_receipt", "purchase_bill"}
# Stock change per kind as seen from the document's warehouse (transfers also add at the destination).
STOCK_SIGN = {"sale": -1, "goods_receipt": 1, "sale_return": 1, "purchase_return": -1, "transfer": -1}
EXPIRES = timedelta(hours=24)


def kinds_for(user):
    allowed = OPERATIONS[user.role]
    return [k for k in AGENT_KINDS if allowed is None or k in allowed]


def can_add_contact(user, kind="customer"):
    return user.role in FINANCE or (user.role == "Sales" and kind == "customer")


def can_add_product(user):
    return user.role in FINANCE | {"Warehouse"}


def digest(payload):
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode()).hexdigest()


class ProposalError(Exception):
    """A proposal that can't be made as asked; the message goes back to the model and the person."""


def problem(error):
    if isinstance(error, HTTPException):
        return str(error.detail)
    if isinstance(error, ValidationError):
        return a.draft_problem(error.errors()[0])
    return str(error)


def last_purchase_price(db, tenant_id, product_id):
    """The rate on the latest purchase order, goods receipt or bill for this product, or None."""
    docs = db.scalars(
        select(m.Document)
        .where(m.Document.tenant_id == tenant_id, m.Document.kind.in_(PURCHASE_KINDS))
        .order_by(m.Document.date.desc(), m.Document.created_at.desc())
        .limit(60)
    )
    for doc in docs:
        for line in doc.payload.get("lines") or []:
            if line.get("product_id") == product_id and Decimal(str(line.get("unit_price") or 0)) > 0:
                return Decimal(str(line["unit_price"]))
    return None


def document_payload(db, user, args):
    """The DocumentIn the person would have typed, from the model's arguments. Prices left out are
    filled from the product (sales) or the last purchase (purchases), never guessed by the model."""
    kind = args["kind"]
    if kind not in kinds_for(user):
        raise ProposalError(f"Your role can't record a {kind.replace('_', ' ')}.")
    on = args.get("date") or today().isoformat()
    warehouse = sc.scope(user, args.get("warehouse_id") or "", db) or a.first_warehouse(db, user.tenant_id)
    payload = {"kind": kind, "date": on, "warehouse_id": warehouse, "notes": (args.get("notes") or "")[:500]}
    if args.get("contact_id"):
        payload["contact_id"] = args["contact_id"]
    if args.get("reference_id"):
        payload["reference_id"] = args["reference_id"]
    if kind == "transfer":
        if not args.get("destination_warehouse_id"):
            raise ProposalError("Say which warehouse the goods go to.")
        payload["destination_id"] = a.owned(db, m.Warehouse, args["destination_warehouse_id"], user.tenant_id).id
    if kind in {"receipt", "payment", "expense"}:
        payload["amount"] = str(args.get("amount") or "0")
        payload["account"] = "1010" if args.get("paid_by") == "bank" else "1000"
        if kind == "expense":
            payload["expense_account"] = EXPENSE_ACCOUNTS.get(args.get("expense_category") or "general", "6000")
        if args.get("invoice_id") and kind in {"receipt", "payment"}:
            payload["allocations"] = [{"document_id": args["invoice_id"], "amount": payload["amount"]}]
    if kind == "sale":
        payload["cash_sale"] = bool(args.get("cash_sale", not args.get("contact_id")))
        if payload["cash_sale"]:
            payload["account"] = "1010" if args.get("paid_by") == "bank" else "1000"
    if kind == "sale" and not payload.get("contact_id"):
        from ..routes.contacts import is_walk_in

        walk_in = next(
            (
                c
                for c in db.scalars(select(m.Contact).where(m.Contact.tenant_id == user.tenant_id))
                if is_walk_in(c.name)
            ),
            None,
        )
        if walk_in:
            payload["contact_id"] = walk_in.id
        else:
            # Like the sales form, the shared walk-in customer is made on first use: here, at approval.
            payload["walk_in"] = True
    lines = []
    for line in args.get("lines") or []:
        product = a.owned(db, m.Product, line["product_id"], user.tenant_id)
        price = line.get("unit_price")
        if price in (None, "", 0, "0") and kind in {"sale", "quotation"}:
            price = product.sale_price
        if price in (None, "", 0, "0") and kind in PURCHASE_KINDS:
            price = last_purchase_price(db, user.tenant_id, product.id)
            if price is None:
                raise ProposalError(
                    f"Ask the person for the purchase rate of {product.name}; there is no earlier purchase."
                )
        lines.append(
            {
                "product_id": product.id,
                "quantity": str(line["quantity"]),
                "unit_price": str(price or 0),
                "discount": str(line.get("discount") or 0),
            }
        )
    if lines:
        payload["lines"] = lines
    return payload


def check_document(db, user, payload):
    """Every check saving and posting would make that can be made without writing. Returns DocumentIn."""
    walk_in = bool(payload.get("walk_in"))
    data = s.DocumentIn.model_validate({k: v for k, v in payload.items() if k != "walk_in"})
    allow_document(user, data.kind)
    tenant = db.get(m.Tenant, user.tenant_id)
    calendar_info(data.date.isoformat())
    if data.date > today():
        raise ProposalError("The date is in the future. Records are dated today or earlier.")
    if (
        tenant.locked_through
        and data.date <= tenant.locked_through
        and data.kind not in {"quotation", "purchase_order"}
    ):
        raise ProposalError(f"Books are locked through {tenant.locked_through}. Use a later date.")
    sc.check_input(db, user, data)
    a.validate_refs(db, user, data)
    a.check_vat(tenant, data, settings.tax_billing_enabled)
    if (
        data.kind
        in {
            "sale",
            "quotation",
            "sale_return",
            "purchase_order",
            "goods_receipt",
            "purchase_bill",
            "purchase_return",
            "transfer",
        }
        and not data.lines
    ):
        raise ProposalError("Add at least one product line.")
    if data.kind in {"receipt", "payment", "expense"} and data.amount <= 0:
        raise ProposalError("Give a positive amount.")
    if data.kind not in {"expense", "transfer"} and not data.contact_id and not (walk_in and data.kind == "sale"):
        raise ProposalError("Say which customer or supplier this is for.")
    return data


def document_preview(db, user, data, payload):
    from ..routes.contacts import WALK_IN

    doc = SimpleNamespace(
        kind=data.kind,
        payload=payload,
        reference_id=data.reference_id,
        total=data.amount,
        number=None,
        date=data.date,
        due_date=data.due_date,
        delivery_date=None,
        job_status=None,
        status="proposal",
    )
    shown = a.draft_preview(db, user.tenant_id, doc)
    contact = db.get(m.Contact, data.contact_id) if data.contact_id else None
    names = a.warehouse_names(db, [data.warehouse_id, data.destination_id])
    stock = []
    sign = STOCK_SIGN.get(data.kind)
    for line in shown.payload.get("lines") or []:
        product = db.get(m.Product, line["product_id"])
        if not sign or not product or not product.track_stock:
            continue
        have = db.scalar(
            select(m.Stock.quantity).where(
                m.Stock.tenant_id == user.tenant_id,
                m.Stock.product_id == product.id,
                m.Stock.warehouse_id == data.warehouse_id,
            )
        ) or Decimal("0")
        change = Decimal(line["quantity"]) * sign
        stock.append({"product": product.name, "unit": product.unit, "before": str(have), "after": str(have + change)})
    financial = user.role != "Warehouse"
    lines = [
        {
            "product_id": x["product_id"],
            "name": x["name"],
            "unit": x["unit"],
            "quantity": x["quantity"],
            **({"unit_price": x["unit_price"], "discount": x["discount"], "total": x["total"]} if financial else {}),
        }
        for x in shown.payload.get("lines") or []
    ]
    return {
        "kind": data.kind,
        "date": data.date.isoformat(),
        "contact": {"id": contact.id, "name": contact.name}
        if contact
        else {"id": None, "name": WALK_IN}
        if payload.get("walk_in")
        else None,
        "warehouse": names.get(data.warehouse_id),
        "destination": names.get(data.destination_id),
        "lines": lines,
        "net": shown.payload.get("net") if financial else None,
        "tax": shown.payload.get("tax") if financial else None,
        "total": str(shown.total) if financial else None,
        "account": {"1000": "cash", "1010": "bank"}.get(payload.get("account", ""))
        if data.kind in {"receipt", "payment", "expense"} or data.cash_sale
        else None,
        "expense_category": next((k for k, v in EXPENSE_ACCOUNTS.items() if v == data.expense_account), None)
        if data.kind == "expense"
        else None,
        "cash_sale": data.cash_sale if data.kind == "sale" else None,
        "notes": data.notes,
        "stock": stock,
    }


def build_document(db, user, args):
    try:
        payload = document_payload(db, user, args)
        data = check_document(db, user, payload)
    except (ProposalError, HTTPException, ValidationError, KeyError, ValueError) as error:
        raise ProposalError(problem(error)) from error
    stored = data.model_dump(mode="json")
    if payload.get("walk_in"):
        stored["walk_in"] = True
    return "document", data.kind, stored, document_preview(db, user, data, stored)


def build_contact(db, user, args):
    try:
        data = s.ContactIn.model_validate(
            {k: v for k, v in args.items() if k in {"name", "kind", "phone", "credit_days"} and v not in (None, "")}
        )
    except ValidationError as error:
        raise ProposalError(problem(error)) from error
    if not can_add_contact(user, data.kind):
        raise ProposalError("Your role can't add this kind of contact.")
    from ..routes.contacts import is_walk_in

    if is_walk_in(data.name):
        raise ProposalError("That name is kept for counter sales. Choose another.")
    same = db.scalar(select(m.Contact).where(m.Contact.tenant_id == user.tenant_id, m.Contact.name == data.name))
    if same:
        raise ProposalError(f"A contact named {data.name} already exists (id {same.id}). Use it instead.")
    stored = data.model_dump(mode="json")
    return (
        "contact",
        data.kind,
        stored,
        {"name": data.name, "kind": data.kind, "phone": data.phone, "credit_days": data.credit_days},
    )


def build_product(db, user, args):
    try:
        data = s.ProductIn.model_validate(
            {
                k: v
                for k, v in args.items()
                if k in {"name", "unit", "category", "sale_price", "reorder_level", "track_stock"}
                and v not in (None, "")
            }
        )
    except ValidationError as error:
        raise ProposalError(problem(error)) from error
    if not can_add_product(user):
        raise ProposalError("Your role can't add products.")
    same = db.scalar(select(m.Product).where(m.Product.tenant_id == user.tenant_id, m.Product.name == data.name))
    if same:
        raise ProposalError(f"A product named {data.name} already exists (id {same.id}). Use it instead.")
    tenant = db.get(m.Tenant, user.tenant_id)
    if data.unit and data.unit not in (tenant.units or []):
        raise ProposalError(f"Unit '{data.unit}' isn't one of the company's units: {', '.join(tenant.units or [])}.")
    stored = data.model_dump(mode="json")
    preview = {k: stored[k] for k in ["name", "unit", "category", "sale_price", "reorder_level", "track_stock"]}
    preview["unit"] = preview["unit"] or tenant.default_unit
    return "product", "", stored, preview


def build_reversal(db, user, args):
    if user.role not in FINANCE:
        raise ProposalError("Only the owner or an accountant can undo a receipt or payment.")
    try:
        original = sc.readable(db, user, args.get("document_id") or "")
    except HTTPException as error:
        raise ProposalError(problem(error)) from error
    if original.kind not in a.REVERSIBLE or original.status != "posted":
        raise ProposalError("Only a posted receipt, payment, money move or stock transfer can be undone.")
    if a.reversal_of(db, original):
        raise ProposalError("This has already been reversed.")
    contact = db.get(m.Contact, original.contact_id) if original.contact_id else None
    return (
        "reversal",
        original.kind,
        {"document_id": original.id},
        {
            "number": original.number,
            "kind": original.kind,
            "total": str(a.money(original.total)),
            "contact": contact.name if contact else None,
            "date": today().isoformat(),
        },
    )


BUILDERS = {
    "propose_document": build_document,
    "propose_contact": build_contact,
    "propose_product": build_product,
    "propose_reversal": build_reversal,
}


def propose(db, user, conversation_id, tool, args):
    """Check the request, store it as a pending proposal, and return what the model may see."""
    action, kind, payload, preview = BUILDERS[tool](db, user, args)
    row = m.AIProposal(
        tenant_id=user.tenant_id,
        conversation_id=conversation_id,
        requested_by=user.id,
        action=action,
        kind=kind,
        payload=payload,
        payload_hash=digest(payload),
        preview=preview,
    )
    db.add(row)
    db.flush()
    return row


def expired(row):
    created = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=timezone.utc)
    return row.status == "pending" and m.now() - created > EXPIRES


def refresh(db, user, row):
    """Mark old proposals expired, and recompute a pending document's preview from today's data."""
    if expired(row):
        row.status = "expired"
        return row
    if row.status == "pending" and row.action == "document":
        try:
            data = check_document(db, user, row.payload)
            row.preview = document_preview(db, user, data, row.payload)
        except (ProposalError, HTTPException, ValidationError) as error:
            row.preview = {**row.preview, "problem": problem(error)}
    return row


def can_decide(user, row):
    """The person who asked decides; an owner or accountant may decide anyone's."""
    return row.requested_by == user.id or user.role in FINANCE


def approve(db, user, proposal_id, post=True, expected_total=None):
    """The one path from a proposal to the books. Runs the ordinary route code as this person."""
    from ..routes import contacts, documents, inventory

    a.tenant_lock(db, user.tenant_id)
    row = a.owned(db, m.AIProposal, proposal_id, user.tenant_id)
    if not can_decide(user, row):
        raise HTTPException(404, "Record was not found in your company")
    if row.status == "approved":
        return row  # a second click: the first approval already made the record
    if row.status != "pending":
        raise HTTPException(409, f"This proposal is {row.status}")
    if expired(row):
        row.status = "expired"
        raise HTTPException(409, "This proposal is more than a day old. Ask again for a fresh one.")
    if digest(row.payload) != row.payload_hash:
        raise HTTPException(409, "This proposal was changed after it was made. Ask again.")
    key = f"ai-{row.id}"
    if row.action == "document":
        try:
            data = check_document(db, user, row.payload)
        except (ProposalError, ValidationError) as error:
            raise HTTPException(422, problem(error)) from error
        current = document_preview(db, user, data, row.payload)
        if expected_total is not None and current["total"] is not None and str(expected_total) != current["total"]:
            row.preview = current
            raise HTTPException(
                409, f"The total is now {current['total']}, not {expected_total}. Review it and approve again."
            )
        if row.payload.get("walk_in"):
            data = data.model_copy(update={"contact_id": contacts.walk_in_contact(db, user)["id"]})
        made = documents.add_document(data, db, user, idempotency_key=key)
        result_id = made["id"]
        if post:
            documents.post_document(result_id, db, user, idempotency_key=f"{key}-post")
        row.posted = post
    elif row.action == "contact":
        result_id = contacts.add_contact(s.ContactIn.model_validate(row.payload), db, user)["id"]
    elif row.action == "product":
        result_id = inventory.add_product(s.ProductIn.model_validate(row.payload), db, user)["id"]
    elif row.action == "reversal":
        require(user, FINANCE)
        result_id = documents.reverse_payment(row.payload["document_id"], db, user, idempotency_key=key)["id"]
        row.posted = True
    else:
        raise HTTPException(422, "Unknown proposal")
    row.status, row.decided_by, row.decided_at, row.result_id = "approved", user.id, m.now(), result_id
    a.audit(
        db,
        user,
        "ai.proposal.approved",
        result_id,
        {"proposal_id": row.id, "action": row.action, "kind": row.kind, "posted": row.posted},
    )
    return row


def reject(db, user, proposal_id, reason=""):
    row = a.owned(db, m.AIProposal, proposal_id, user.tenant_id)
    if not can_decide(user, row):
        raise HTTPException(404, "Record was not found in your company")
    if row.status == "rejected":
        return row
    if row.status != "pending":
        raise HTTPException(409, f"This proposal is {row.status}")
    row.status, row.decided_by, row.decided_at, row.reason = "rejected", user.id, m.now(), (reason or "")[:300]
    a.audit(db, user, "ai.proposal.rejected", row.id, {"action": row.action, "kind": row.kind})
    return row
