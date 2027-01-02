"""Transactions: drafts, posting, reversals, allocations, jobs and PDFs."""

from types import SimpleNamespace

from fastapi import APIRouter, Header, HTTPException, Query, Response
from sqlalchemy import delete, select

from .. import accounting as a, models as m, schemas as s
from .. import billing, scope as sc
from ..calendar import today
from ..config import settings
from ..deps import DB, USER, WAREHOUSE
from ..pdf import invoice_pdf
from ..security import FINANCE, allow_document, require

router = APIRouter()


def pdf_headers(filename, inline):
    headers = {"Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{filename}"'}
    if inline:  # Print (A4) and Job ticket load the PDF in a hidden frame on the app's own page.
        headers |= {"X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'"}
    return headers


@router.get("/api/v1/documents", response_model=list[s.DocumentOut])
def documents(
    db: DB,
    user: USER,
    warehouse: WAREHOUSE,
    kind: str | None = None,
    contact_id: str | None = None,
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    query = select(m.Document).where(m.Document.tenant_id == user.tenant_id)
    if warehouse:
        query = query.where(sc.document_filter(warehouse))
    if kind:
        query = query.where(m.Document.kind.in_(kind.split(",")))
    if contact_id:
        a.owned(db, m.Contact, contact_id, user.tenant_id)
        query = query.where(m.Document.contact_id == contact_id)
    return a.serialize_docs(
        db,
        db.scalars(
            query.order_by(m.Document.date.desc(), m.Document.created_at.desc()).offset(offset).limit(limit)
        ).all(),
        user,
    )


@router.post("/api/v1/documents", status_code=201, response_model=s.DocumentOut)
def add_document(data: s.DocumentIn, db: DB, user: USER, idempotency_key: str = Header(default="")):
    """Create a draft. An optional Idempotency-Key makes a retried create return the first draft
    instead of making a second one: the app's offline queue sends one, because a phone that loses
    its connection mid-request can't tell whether the server got the bill."""
    operation = f"create:{data.kind}"
    if idempotency_key:
        if not 8 <= len(idempotency_key) <= 128:
            raise HTTPException(422, "An Idempotency-Key must be 8–128 characters")
        a.tenant_lock(db, user.tenant_id)  # two retries arriving together wait for each other
        prior = db.scalar(
            select(m.Idempotency).where(m.Idempotency.tenant_id == user.tenant_id, m.Idempotency.key == idempotency_key)
        )
        if prior:
            if prior.operation != operation:
                raise HTTPException(409, "This idempotency key belongs to a different operation")
            return a.serialize_doc(db, a.owned(db, m.Document, prior.result_id, user.tenant_id), user)
    sc.check_input(db, user, data)
    doc = a.create_document(db, user, data, settings.tax_billing_enabled)
    if idempotency_key:
        db.add(m.Idempotency(tenant_id=user.tenant_id, key=idempotency_key, operation=operation, result_id=doc.id))
        db.flush()
    return a.serialize_doc(db, doc, user)


@router.get("/api/v1/documents/{doc_id}", response_model=s.DocumentOut)
def document(doc_id: str, db: DB, user: USER):
    return a.serialize_doc(db, sc.readable(db, user, doc_id), user)


@router.patch("/api/v1/documents/{doc_id}", response_model=s.DocumentOut)
def edit_document(doc_id: str, data: dict, db: DB, user: USER, if_match: str = Header(default="")):
    a.tenant_lock(db, user.tenant_id)
    doc = sc.workable(db, user, doc_id)
    allow_document(user, doc.kind)
    if doc.status != "draft":
        raise HTTPException(409, "Posted records cannot be edited. Create a linked correction.")
    if if_match != str(doc.version):
        raise HTTPException(412, "This draft changed. Reload before saving.")
    if "kind" in data and data["kind"] != doc.kind:
        raise HTTPException(422, "A draft's transaction type cannot change")
    if isinstance(data.get("lines"), list):
        data = {**data, "lines": a.without_display_fields(data["lines"])}
    try:
        value = s.DocumentIn.model_validate({**doc.payload, **data})
    except Exception as exc:
        raise HTTPException(422, "Draft changes are invalid") from exc
    sc.check_input(db, user, value)
    a.validate_refs(db, user, value)
    a.check_vat(db.get(m.Tenant, user.tenant_id), value, settings.tax_billing_enabled)
    for key in ["date", "due_date", "contact_id", "warehouse_id", "reference_id"]:
        setattr(doc, key, getattr(value, key))
    doc.payload = value.model_dump(mode="json")
    doc.version += 1
    a.audit(db, user, "draft.updated", doc.id)
    return a.serialize_doc(db, doc, user)


@router.delete("/api/v1/documents/{doc_id}", status_code=204)
def delete_draft(doc_id: str, db: DB, user: USER, if_match: str = Header(default="")):
    """Discard a draft. Drafts never reached the books, so nothing needs reversing; posted records stay forever."""
    a.tenant_lock(db, user.tenant_id)
    doc = sc.workable(db, user, doc_id)
    allow_document(user, doc.kind)
    if doc.status != "draft":
        raise HTTPException(409, "Posted records cannot be deleted. Create a linked correction.")
    if if_match != str(doc.version):
        raise HTTPException(412, "This draft changed. Reload before deleting.")
    linked = db.scalar(select(m.Document.id).where(m.Document.reference_id == doc.id).limit(1)) or db.scalar(
        select(m.BankRow.id).where(m.BankRow.document_id == doc.id).limit(1)
    )
    if linked:
        raise HTTPException(409, "Another record is linked to this draft. Remove that link first.")
    a.audit(
        db,
        user,
        "draft.deleted",
        doc.id,
        {"kind": doc.kind, "date": doc.date.isoformat(), "total": str(doc.total), "payload": doc.payload},
    )
    # A replayed create with the same Idempotency-Key must make a new draft, not point at this deleted one.
    db.execute(
        delete(m.Idempotency).where(m.Idempotency.tenant_id == user.tenant_id, m.Idempotency.result_id == doc.id)
    )
    db.delete(doc)
    return Response(status_code=204)


@router.post("/api/v1/documents/{doc_id}/post", response_model=s.DocumentOut)
def post_document(doc_id: str, db: DB, user: USER, idempotency_key: str = Header(default="")):
    a.tenant_lock(db, user.tenant_id)
    draft = sc.workable(db, user, doc_id)
    if sc.assigned(user) and draft.status == "draft":
        sc.check_input(db, user, s.DocumentIn.model_validate(draft.payload))
    done = a.post_document(db, user, doc_id, idempotency_key, settings.tax_billing_enabled)
    if not sc.visible(user, done):
        # Posting settled it into another warehouse's books; not this person's to record.
        raise HTTPException(404, "Record was not found in your company")
    return a.serialize_doc(db, done, user)


@router.post("/api/v1/documents/{doc_id}/reverse", response_model=s.DocumentOut)
def reverse_payment(doc_id: str, db: DB, user: USER, idempotency_key: str = Header(default="")):
    """Undo a posted receipt or payment (a bounced cheque, a payment entered twice), money move or
    stock transfer, dated today. Money is undone by a linked reversal journal, and any invoice the
    payment settled becomes due again. A stock transfer is undone by a linked transfer that sends
    the same goods back."""
    a.tenant_lock(db, user.tenant_id)
    original = sc.readable(db, user, doc_id)
    prior = (
        db.scalar(
            select(m.Idempotency).where(m.Idempotency.tenant_id == user.tenant_id, m.Idempotency.key == idempotency_key)
        )
        if idempotency_key
        else None
    )
    if prior:
        done = a.owned(db, m.Document, prior.result_id, user.tenant_id)
        if done.reference_id != original.id:
            raise HTTPException(409, "This idempotency key belongs to a different operation")
        return a.serialize_doc(db, done, user)
    if original.kind not in a.REVERSIBLE or original.status != "posted":
        raise HTTPException(422, "Only a posted receipt, payment, money move or stock transfer can be reversed here")
    if a.reversal_of(db, original):
        raise HTTPException(409, "This has already been reversed")
    if original.kind == "transfer":
        sent = original.payload.get("lines", [])
        data = s.DocumentIn(
            kind="transfer",
            date=today(),
            reference_id=original.id,
            warehouse_id=original.payload.get("destination_id"),
            destination_id=original.warehouse_id,
            notes=f"Reversal of {original.number}",
            lines=[s.Item(product_id=x["product_id"], quantity=x["quantity"]) for x in sent],
        )
        sc.check_input(db, user, data)  # the goods leave the destination: staff there may send them back
        draft = a.create_document(db, user, data, settings.tax_billing_enabled)
        db.flush()
        return a.serialize_doc(
            db, a.post_document(db, user, draft.id, idempotency_key, settings.tax_billing_enabled), user
        )
    sc.refuse_elsewhere(db, user, original.warehouse_id)
    journal = db.scalar(
        select(m.Journal).where(m.Journal.tenant_id == user.tenant_id, m.Journal.document_id == original.id)
    )
    lines = db.scalars(
        select(m.LedgerLine).where(m.LedgerLine.tenant_id == user.tenant_id, m.LedgerLine.journal_id == journal.id)
    ).all()
    data = s.DocumentIn(
        kind="journal",
        date=today(),
        reference_id=original.id,
        notes=f"Reversal of {original.number}",
        entries=[s.Entry(account=x.account, debit=x.credit, credit=x.debit, contact_id=x.contact_id) for x in lines],
    )
    draft = a.create_document(db, user, data, settings.tax_billing_enabled)
    db.flush()
    return a.serialize_doc(db, a.post_document(db, user, draft.id, idempotency_key, settings.tax_billing_enabled), user)


@router.post("/api/v1/payments/{doc_id}/allocate")
def allocate_payment(doc_id: str, data: s.AllocateIn, db: DB, user: USER):
    require(user, FINANCE | {"Sales"})
    a.tenant_lock(db, user.tenant_id)
    payment = sc.workable(db, user, doc_id)
    for item in data.allocations:
        sc.readable(db, user, item.document_id)
    allow_document(user, payment.kind)
    if payment.kind not in {"receipt", "payment"} or payment.status != "posted":
        raise HTTPException(422, "Select a posted payment or receipt")
    a.allocate(db, user, payment, data.allocations)
    a.audit(db, user, "payment.allocated", payment.id)
    return {"allocated": True}


@router.put("/api/v1/documents/{doc_id}/job", response_model=s.DocumentOut)
def set_job(doc_id: str, data: s.JobIn, db: DB, user: USER):
    if user.role == "Viewer":
        raise HTTPException(403, "Viewers cannot change job status")
    billing.require_feature(db, user.tenant_id, "jobs")
    doc = sc.workable(db, user, doc_id)
    allow_document(user, doc.kind)
    if doc.kind not in {"sale", "quotation"}:
        raise HTTPException(422, "Only sales invoices and quotations can be tracked as jobs")
    if doc.status == "void":
        raise HTTPException(409, "This record was voided")
    doc.job_status, doc.delivery_date = data.status, data.delivery_date if data.status else None
    a.audit(db, user, "job.updated", doc.id)
    return a.serialize_doc(db, doc, user)


@router.get("/api/v1/documents/{doc_id}/pdf")
def pdf(doc_id: str, db: DB, user: USER, inline: bool = False):
    doc = sc.readable(db, user, doc_id)
    a.serialize_doc(db, doc, user)
    if user.role == "Warehouse":
        raise HTTPException(403, "Financial PDFs are restricted")
    company = db.get(m.Tenant, user.tenant_id)
    contact = a.owned(db, m.Contact, doc.contact_id, user.tenant_id) if doc.contact_id else None
    filename = (doc.number or doc.id).replace("/", "-") + ".pdf"
    if doc.status == "draft":
        # A draft has no worked-out totals until it is posted; print what posting will record, marked as a draft.
        return Response(
            invoice_pdf(company, a.draft_preview(db, user.tenant_id, doc), contact),
            media_type="application/pdf",
            headers=pdf_headers("DRAFT-" + filename, inline),
        )
    return Response(
        invoice_pdf(
            company,
            doc,
            contact,
            a.outstanding(db, doc) if doc.kind in {"sale", "purchase_bill"} and doc.status == "posted" else None,
        ),
        media_type="application/pdf",
        headers=pdf_headers(filename, inline),
    )


@router.get("/api/v1/documents/{doc_id}/ticket")
def job_ticket(doc_id: str, db: DB, user: USER, inline: bool = False):
    """A job ticket for the production floor: items and job details, no prices."""
    doc = sc.readable(db, user, doc_id)
    a.serialize_doc(db, doc, user)
    if doc.kind not in {"sale", "quotation"}:
        raise HTTPException(422, "Job tickets are made from invoices and quotations")
    company = db.get(m.Tenant, user.tenant_id)
    contact = a.owned(db, m.Contact, doc.contact_id, user.tenant_id) if doc.contact_id else None
    # Drafts store product ids only; name and unit come from the product list.
    products = {x.id: x for x in db.scalars(select(m.Product).where(m.Product.tenant_id == user.tenant_id))}

    def readable(line):
        product = products.get(line.get("product_id"))
        if not product or line.get("name"):
            return line
        # A draft line keeps "base" or "pack"; show the product's own unit name.
        unit = product.pack_unit if line.get("unit") == "pack" else product.unit
        return {**line, "name": product.name, "unit": unit}

    lines = [readable(line) for line in doc.payload.get("lines", [])]
    view = SimpleNamespace(
        **{key: getattr(doc, key) for key in ["kind", "number", "date", "due_date", "delivery_date", "job_status"]},
        payload={**doc.payload, "lines": lines},
    )
    filename = "ticket-" + (doc.number or doc.id).replace("/", "-") + ".pdf"
    return Response(
        invoice_pdf(company, view, contact, ticket=True),
        media_type="application/pdf",
        headers=pdf_headers(filename, inline),
    )
