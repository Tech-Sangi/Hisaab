"""What is still owed: reversals, allocations, advances and outstanding amounts."""

from fastapi import HTTPException
from sqlalchemy import select, func
from .. import models as m
from ..calendar import today
from .core import D, ZERO, audit, money, owned, warehouse_names


def settle_warehouse(db, tenant_id, doc, data):
    """The warehouse whose books a receipt or payment belongs to: that of the invoice or bill it settles."""
    for allocation in data.allocations:
        target = owned(db, m.Document, allocation.document_id, tenant_id)
        if target.warehouse_id:
            return target.warehouse_id
    if doc.reference_id:
        reference = owned(db, m.Document, doc.reference_id, tenant_id)
        if reference.warehouse_id:
            return reference.warehouse_id
        invoice = converted_invoice(db, reference) if reference.kind == "quotation" else None
        if invoice and invoice.warehouse_id:
            return invoice.warehouse_id
    return doc.warehouse_id


def reversal_query(tenant_id, as_of=None):
    """Ids of documents undone by a linked reversal journal, such as a receipt whose cheque bounced."""
    query = select(m.Document.reference_id).where(
        m.Document.tenant_id == tenant_id,
        m.Document.kind == "journal",
        m.Document.status == "posted",
        m.Document.reference_id.is_not(None),
    )
    return query.where(m.Document.date <= as_of) if as_of else query


REVERSIBLE = {"receipt", "payment", "cash_transfer", "transfer"}


def reversal_of(db, doc):
    """The posted document that undoes this one, if any: a linked reversal journal, or for a stock
    transfer, the transfer that sent the goods back."""
    kind = "transfer" if doc.kind == "transfer" else "journal"
    return db.scalar(
        select(m.Document.id).where(
            m.Document.tenant_id == doc.tenant_id,
            m.Document.kind == kind,
            m.Document.status == "posted",
            m.Document.reference_id == doc.id,
        )
    )


def reversals_of(db, tenant_id, docs):
    """reversal_of for many documents at once, keyed by the original's id."""
    found = {}
    for kind, originals in (
        ("journal", [d.id for d in docs if d.kind in REVERSIBLE - {"transfer"}]),
        ("transfer", [d.id for d in docs if d.kind == "transfer"]),
    ):
        if originals:
            found |= dict(
                db.execute(
                    select(m.Document.reference_id, m.Document.id).where(
                        m.Document.tenant_id == tenant_id,
                        m.Document.kind == kind,
                        m.Document.status == "posted",
                        m.Document.reference_id.in_(originals),
                    )
                ).all()
            )
    return found


def outstanding_many(db, tenant_id, docs, as_of=None):
    """What is still owed on each document, keyed by id: two grouped queries however many documents there are."""
    ids = [doc.id for doc in docs]
    if not ids:
        return {}
    allocation_query = (
        select(m.Allocation.document_id, func.sum(m.Allocation.amount))
        .join(m.Document, m.Allocation.payment_id == m.Document.id)
        .where(
            m.Allocation.tenant_id == tenant_id,
            m.Allocation.document_id.in_(ids),
            m.Allocation.payment_id.not_in(reversal_query(tenant_id, as_of)),
        )
        .group_by(m.Allocation.document_id)
    )
    # A supplier bill also drops by returns made against the goods receipt it bills.
    references = set(ids) | {doc.reference_id for doc in docs if doc.kind == "purchase_bill" and doc.reference_id}
    return_query = (
        select(m.Document.reference_id, func.sum(m.Document.total))
        .where(
            m.Document.tenant_id == tenant_id,
            m.Document.reference_id.in_(references),
            m.Document.status == "posted",
            m.Document.kind.in_(["sale_return", "purchase_return"]),
        )
        .group_by(m.Document.reference_id)
    )
    if as_of:
        allocation_query = allocation_query.where(m.Document.date <= as_of, m.Allocation.allocated_on <= as_of)
        return_query = return_query.where(m.Document.date <= as_of)
    allocated = {key: D(str(value)) for key, value in db.execute(allocation_query)}
    returned = {key: D(str(value)) for key, value in db.execute(return_query)}
    result = {}
    for doc in docs:
        # A quotation is an offer, not an invoice: nobody owes anything on it until it is converted (FIN-02).
        if doc.payload.get("cash_sale") or doc.kind == "quotation":
            result[doc.id] = money(ZERO)
            continue
        less = allocated.get(doc.id, ZERO) + returned.get(doc.id, ZERO)
        if doc.kind == "purchase_bill" and doc.reference_id:
            less += returned.get(doc.reference_id, ZERO)
        result[doc.id] = money(max(ZERO, doc.total - less))
    return result


def outstanding(db, doc, as_of=None):
    return outstanding_many(db, doc.tenant_id, [doc], as_of)[doc.id]


def allocate(db, user, payment, allocations):
    if allocations and payment.payload.get("refund"):
        raise HTTPException(422, "A refund isn't set against an invoice")
    if allocations and payment.status == "posted" and reversal_of(db, payment):
        raise HTTPException(409, "This payment was reversed, so it can't settle an invoice")
    already = (
        db.scalar(
            select(func.coalesce(func.sum(m.Allocation.amount), 0)).where(
                m.Allocation.tenant_id == user.tenant_id, m.Allocation.payment_id == payment.id
            )
        )
        or ZERO
    )
    if sum((a.amount for a in allocations), ZERO) + already > payment.total:
        raise HTTPException(422, "Allocations exceed the available payment amount")
    for a in allocations:
        target = owned(db, m.Document, a.document_id, user.tenant_id)
        if (
            target.status != "posted"
            or target.contact_id != payment.contact_id
            or target.kind != ("sale" if payment.kind == "receipt" else "purchase_bill")
        ):
            raise HTTPException(422, "Allocate only to a posted invoice for the same contact")
        if payment.warehouse_id and target.warehouse_id and target.warehouse_id != payment.warehouse_id:
            # Each warehouse's receivables and payables stay its own: money moves, debts don't.
            name = warehouse_names(db, [payment.warehouse_id]).get(payment.warehouse_id, "another warehouse")
            short = name[: -len(" warehouse")] if name.lower().endswith(" warehouse") else name
            verb, bill = ("received", "invoice") if payment.kind == "receipt" else ("paid", "bill")
            raise HTTPException(
                409,
                f"This advance was {verb} in {name}. Move it with Move money between warehouses, or allocate it to a {short} {bill}.",
            )
        effective_date = payment.date if payment.status == "draft" else today()
        if target.date > effective_date:
            raise HTTPException(422, "An allocation cannot precede the invoice date")
        if a.amount > outstanding(db, target):
            raise HTTPException(422, "Allocation exceeds the invoice's remaining balance")
        db.add(
            m.Allocation(
                tenant_id=user.tenant_id,
                payment_id=payment.id,
                document_id=target.id,
                amount=money(a.amount),
                allocated_on=effective_date,
            )
        )
        db.flush()


def converted_invoice(db, quotation, exclude=None):
    """The posted or draft invoice made from this quotation, if any."""
    query = select(m.Document).where(
        m.Document.tenant_id == quotation.tenant_id, m.Document.kind == "sale", m.Document.reference_id == quotation.id
    )
    if exclude:
        query = query.where(m.Document.id != exclude)
    return db.scalars(query.order_by(m.Document.created_at)).first()


def unallocated(db, receipt):
    if receipt.status == "posted" and reversal_of(db, receipt):
        return ZERO
    used = (
        db.scalar(
            select(func.coalesce(func.sum(m.Allocation.amount), 0)).where(
                m.Allocation.tenant_id == receipt.tenant_id, m.Allocation.payment_id == receipt.id
            )
        )
        or ZERO
    )
    return money(receipt.total - used)


def advances_for(db, quotation):
    """Posted receipts taken as advances against a quotation."""
    return list(
        db.scalars(
            select(m.Document)
            .where(
                m.Document.tenant_id == quotation.tenant_id,
                m.Document.kind == "receipt",
                m.Document.status == "posted",
                m.Document.reference_id == quotation.id,
                m.Document.id.not_in(reversal_query(quotation.tenant_id)),
            )
            .order_by(m.Document.date, m.Document.created_at)
        )
    )


def apply_advances(db, user, doc):
    """Settle an invoice from advances paid on its quotation, oldest first.

    Runs when the invoice is posted (advances taken earlier) and when an advance is posted
    against a quotation that has already become an invoice.
    """
    if doc.kind == "sale" and doc.reference_id:
        invoice, receipts = doc, advances_for(db, owned(db, m.Document, doc.reference_id, doc.tenant_id))
    elif doc.kind == "receipt" and doc.reference_id:
        target = owned(db, m.Document, doc.reference_id, doc.tenant_id)
        invoice = target if target.kind == "sale" else converted_invoice(db, target)
        receipts = [doc]
        # A payment made straight against an invoice with no explicit split goes to that invoice.
        if target.kind == "sale" and db.scalar(
            select(func.count()).select_from(m.Allocation).where(m.Allocation.payment_id == doc.id)
        ):
            return
    else:
        return
    if not invoice or invoice.status != "posted":
        return
    for receipt in receipts:
        if receipt.warehouse_id and invoice.warehouse_id and receipt.warehouse_id != invoice.warehouse_id:
            continue  # An advance taken in another warehouse stays there until the money is moved.
        due, free = outstanding(db, invoice), unallocated(db, receipt)
        amount = min(due, free)
        if amount <= 0:
            continue
        on = max(receipt.date, invoice.date)
        db.add(
            m.Allocation(
                tenant_id=doc.tenant_id, payment_id=receipt.id, document_id=invoice.id, amount=amount, allocated_on=on
            )
        )
        db.flush()
        audit(db, user, "advance.applied", invoice.id, {"receipt": receipt.number, "amount": str(amount)})
