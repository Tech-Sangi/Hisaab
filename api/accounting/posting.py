"""Creating and posting documents: validation, VAT checks and the posting engine."""

from datetime import timedelta
from decimal import ROUND_HALF_UP
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select, func
from .. import models as m
from ..calendar import fiscal_year, today, calendar_info
from ..schemas import DocumentIn
from ..security import allow_document, FINANCE
from ..vat import ALLOWED_RATES, split_vat
from .core import (
    ACCOUNTS,
    D,
    MAX_BILL,
    PREFIX,
    QTY,
    STOCK_KINDS,
    ZERO,
    audit,
    check_cash_floor,
    check_warehouse_balance,
    money,
    owned,
    require_warehouse,
    tenant_lock,
    warehouse_names,
)
from .stock import change_stock, stock_cost
from .balances import allocate, apply_advances, converted_invoice, reversal_of, settle_warehouse
from .serialize import draft_problem


def validate_refs(db, user, data):
    if data.refund:
        if data.kind not in {"receipt", "payment"}:
            raise HTTPException(422, "Only a receipt or a payment can be a refund")
        if user.role not in FINANCE:
            raise HTTPException(403, "Only the owner or an accountant can record a refund")
        if data.allocations or data.reference_id:
            raise HTTPException(422, "A refund isn't set against an invoice. Remove the invoice link.")
    if data.contact_id:
        c = owned(db, m.Contact, data.contact_id, user.tenant_id)
        # A refund turns the money round: a payment back to a customer, or a receipt back from a supplier.
        refund = data.kind in {"receipt", "payment"} and data.refund
        customer_kinds = {"sale", "quotation", "sale_return"} | ({"payment"} if refund else {"receipt"})
        supplier_kinds = {"purchase_order", "goods_receipt", "purchase_bill", "purchase_return"} | (
            {"receipt"} if refund else {"payment"}
        )
        if (data.kind in customer_kinds and c.kind == "supplier") or (
            data.kind in supplier_kinds and c.kind == "customer"
        ):
            raise HTTPException(422, "Select a contact of the correct type for this transaction")
    for warehouse_id in [data.warehouse_id, data.destination_id]:
        if warehouse_id:
            owned(db, m.Warehouse, warehouse_id, user.tenant_id)
    if data.reference_id:
        owned(db, m.Document, data.reference_id, user.tenant_id)
    for line in data.lines:
        if line.charge_name and not line.product_id:
            line.product_id = charge_product(db, user.tenant_id).id
        product = owned(db, m.Product, line.product_id, user.tenant_id)
        if (line.charge_name or line.pieces) and data.kind not in {"sale", "quotation", "sale_return"}:
            raise HTTPException(
                422, "Service charges and kinds of a product can be entered on sales and quotations only"
            )
        if line.charge_name and product.builtin != CHARGE:
            raise HTTPException(422, f"{product.name} keeps its own name. Add a service charge as its own line.")
        if line.pieces and (product.pricing or {}).get("method") == "area":
            raise HTTPException(422, f"{product.name} is priced by size. Enter its sizes instead of kinds.")
        if line.sizes:
            from ..sizes import FAMILY

            rule = product.pricing or {}
            if data.kind not in {"sale", "quotation"}:
                raise HTTPException(422, "Sizes can be entered on sales and quotations only")
            if rule.get("method") != "area":
                raise HTTPException(
                    422, f"{product.name} is not priced by size. Remove its sizes or set it to price by size."
                )
            if FAMILY[line.sizes[0].dim] != rule.get("area_unit", "sqft"):
                raise HTTPException(
                    422,
                    f"{product.name} is priced per {'sq m' if rule.get('area_unit') == 'sqm' else 'sq ft'}. Measure its sizes in {'metres or centimetres' if rule.get('area_unit') == 'sqm' else 'feet or inches'}.",
                )
    for line in data.entries:
        if line.contact_id:
            owned(db, m.Contact, line.contact_id, user.tenant_id)
        if line.warehouse_id:
            owned(db, m.Warehouse, line.warehouse_id, user.tenant_id)
    for allocation in data.allocations:
        owned(db, m.Document, allocation.document_id, user.tenant_id)


CHARGE, CHARGE_SKU = "service_charge", "SERVICE-CHARGE"


def same_line(stored, item):
    """A stored line and an incoming one are for the same thing: the same product, and for a service charge the same name."""
    return stored["product_id"] == item.product_id and (stored.get("charge_name") or "") == item.charge_name


def charge_product(db, tenant_id):
    """The company's built-in item that service charges typed on an invoice are kept on. Made the first time one is used,
    so anyone who can make a sale can add a charge without the right to create products."""
    find = select(m.Product).where(m.Product.tenant_id == tenant_id, m.Product.builtin == CHARGE)
    found = db.scalar(find)
    if found:
        return found
    tenant_lock(db, tenant_id)  # two invoices adding the first charge together make it once
    found = db.scalar(find)
    if not found:
        # The company may already sell something of its own with SKU SERVICE-CHARGE: leave it be.
        taken = set(db.scalars(select(m.Product.sku).where(m.Product.tenant_id == tenant_id)))
        sku = next(x for x in (CHARGE_SKU, *(f"{CHARGE_SKU}-{n}" for n in range(2, 1000))) if x not in taken)
        found = m.Product(
            tenant_id=tenant_id,
            name="Service charge",
            builtin=CHARGE,
            sku=sku,
            category="Services",
            unit="job",
            track_stock=False,
        )
        db.add(found)
        db.flush()
    return found


def check_vat(tenant, data: DocumentIn, tax_enabled):
    """Tax invoices stay behind the IRD gate. Internal 13% VAT is allowed for VAT-registered companies on sales and quotations."""
    if data.tax_invoice:
        if not tax_enabled:
            raise HTTPException(
                403,
                "Tax invoice issuance is disabled pending IRD verification. Save an internal transaction without VAT.",
            )
        if not tenant.vat_registered or tenant.demo:
            raise HTTPException(403, "This company cannot issue VAT invoices")
    rates = {line.tax_rate for line in data.lines} - {D("0")}
    if not rates or data.kind == "sale_return":
        return  # Returns take their VAT from the original sale.
    if data.kind not in {"sale", "quotation"}:
        raise HTTPException(422, "VAT applies to sales and quotations only.")
    if not tenant.vat_registered:
        raise HTTPException(422, "Turn on 'Company is VAT registered' in Settings to add VAT.")
    if not rates <= ALLOWED_RATES:
        raise HTTPException(422, "VAT can only be 0% or 13%.")


def create_document(db, user, data: DocumentIn, tax_enabled=False):
    allow_document(user, data.kind)
    check_vat(db.get(m.Tenant, user.tenant_id), data, tax_enabled)
    calendar_info(data.date.isoformat())
    validate_refs(db, user, data)
    contact = owned(db, m.Contact, data.contact_id, user.tenant_id) if data.contact_id else None
    doc = m.Document(
        tenant_id=user.tenant_id,
        kind=data.kind,
        date=data.date,
        due_date=data.due_date
        or (
            data.date + timedelta(days=contact.credit_days)
            if contact and data.kind in {"sale", "purchase_bill"}
            else None
        ),
        contact_id=data.contact_id,
        warehouse_id=data.warehouse_id,
        reference_id=data.reference_id,
        created_by=user.id,
        payload=data.model_dump(mode="json"),
    )
    db.add(doc)
    db.flush()
    audit(db, user, "draft.created", doc.id, {"kind": data.kind})
    return doc


def check_transfer_reversal(db, tenant_id, doc, data, original):
    """A transfer linked to another one sends the same goods back: from where they went to where
    they came from, in the same quantities, once. Moving them back still needs the stock there."""
    if original.kind != "transfer" or original.status != "posted":
        raise HTTPException(422, "Only a posted stock transfer can be sent back")
    if original.reference_id:
        raise HTTPException(422, "This transfer already sends goods back. Make a new transfer instead.")
    if reversal_of(db, original):
        raise HTTPException(409, "This has already been reversed")
    sent = original.payload.get("lines", [])
    back = {(x.product_id, x.unit, x.quantity) for x in data.lines}
    if (
        doc.warehouse_id != original.payload.get("destination_id")
        or data.destination_id != original.warehouse_id
        or back != {(x["product_id"], "base", D(x["quantity"])) for x in sent}
        or len(data.lines) != len(sent)
    ):
        raise HTTPException(422, "A reversal must send exactly the same goods back to where they came from")


def post_document(db, user, doc_id, key, tax_enabled=False):
    tenant = tenant_lock(db, user.tenant_id)
    doc = owned(db, m.Document, doc_id, tenant.id)
    allow_document(user, doc.kind)
    if not key or not 8 <= len(key) <= 128:
        raise HTTPException(422, "An Idempotency-Key of 8–128 characters is required")
    operation = f"post:{doc_id}"
    prior = db.scalar(select(m.Idempotency).where(m.Idempotency.tenant_id == tenant.id, m.Idempotency.key == key))
    if prior:
        if prior.operation != operation:
            raise HTTPException(409, "This idempotency key belongs to a different operation")
        return owned(db, m.Document, prior.result_id, tenant.id)
    if doc.status != "draft":
        raise HTTPException(409, "This transaction is already posted")
    if tenant.locked_through and doc.date <= tenant.locked_through:
        raise HTTPException(409, "This fiscal period is locked")
    if doc.date > today():
        raise HTTPException(422, "Future transactions cannot be posted")
    try:
        data = DocumentIn.model_validate(doc.payload)
    except ValidationError as error:
        # A draft saved under older rules (for example sizes before the size limit) no longer passes today's checks.
        raise HTTPException(
            422,
            f"This draft can't be posted as it is: {draft_problem(error.errors()[0])}. Open it, correct it and save it again.",
        )
    validate_refs(db, user, data)
    check_vat(tenant, data, tax_enabled)
    # The warehouse whose books this goes in. Still a draft, so the document may be corrected here.
    if doc.kind in {"receipt", "payment"} and not data.refund:
        doc.warehouse_id = settle_warehouse(db, tenant.id, doc, data)
    elif doc.kind in {"purchase_bill", "journal"} and doc.reference_id:
        # A bill sits with its goods receipt; a reversal undoes the original where it was posted.
        doc.warehouse_id = owned(db, m.Document, doc.reference_id, tenant.id).warehouse_id or doc.warehouse_id
    elif doc.kind in {"sale_return", "purchase_return"} and doc.reference_id and not doc.warehouse_id:
        # Returns go back to the original's warehouse (a different one is refused further down).
        doc.warehouse_id = owned(db, m.Document, doc.reference_id, tenant.id).warehouse_id
    if doc.kind not in {"quotation", "purchase_order"}:
        require_warehouse(db, tenant.id, doc)
    if doc.kind in STOCK_KINDS:
        if tenant.last_stock_date and doc.date < tenant.last_stock_date:
            raise HTTPException(
                409,
                f"Stock has already moved on {tenant.last_stock_date.isoformat()}, so this can't be dated earlier. "
                "Change its date to that day or later, then post it.",
            )
        tenant.last_stock_date = doc.date
    reference = owned(db, m.Document, doc.reference_id, tenant.id) if doc.reference_id else None
    if doc.kind == "sale" and reference:
        # An invoice converted from a quotation: same customer, and each quotation becomes one invoice.
        if reference.kind != "quotation" or reference.contact_id != doc.contact_id:
            raise HTTPException(422, "Convert only a quotation for the same customer")
        if converted_invoice(db, reference, exclude=doc.id):
            raise HTTPException(409, "This quotation has already been converted to an invoice")
    if doc.kind == "receipt" and reference:
        # An advance against a quotation, or a payment against an invoice.
        if reference.kind not in {"quotation", "sale"} or reference.contact_id != doc.contact_id:
            raise HTTPException(422, "Link a payment only to a quotation or invoice for the same customer")
        if reference.kind == "sale" and reference.status != "posted":
            # A part-paid sale's payment draft waits for its sale, so the money settles that sale.
            raise HTTPException(409, "Post the sale first, then post this payment")
    if doc.kind in {"sale_return", "purchase_return", "purchase_bill"}:
        expected = {"sale_return": "sale", "purchase_return": "goods_receipt", "purchase_bill": "goods_receipt"}[
            doc.kind
        ]
        if (
            not reference
            or reference.kind != expected
            or reference.status != "posted"
            or reference.contact_id != doc.contact_id
        ):
            raise HTTPException(422, f"Select the original posted {expected.replace('_', ' ')} for this contact")
        if doc.date < reference.date:
            raise HTTPException(422, "A correction cannot precede the original transaction")
        if doc.kind.endswith("return") and doc.warehouse_id != reference.warehouse_id:
            raise HTTPException(422, "Return goods to/from the original warehouse")
    if doc.kind == "purchase_bill":
        if db.scalar(
            select(m.Document.id).where(
                m.Document.tenant_id == tenant.id,
                m.Document.reference_id == reference.id,
                m.Document.kind == "purchase_bill",
                m.Document.status == "posted",
            )
        ):
            raise HTTPException(409, "This goods receipt has already been billed")
        # Reject billing after an unbilled return; the remaining quantity needs a new receipt.
        if db.scalar(
            select(m.Document.id).where(
                m.Document.tenant_id == tenant.id,
                m.Document.reference_id == reference.id,
                m.Document.kind == "purchase_return",
                m.Document.status == "posted",
            )
        ):
            raise HTTPException(409, "This receipt has returns. Resolve with your accountant before billing.")
    if doc.kind == "transfer" and reference:
        check_transfer_reversal(db, tenant.id, doc, data, reference)
    financial_lines = []

    def entry(account, debit=ZERO, credit=ZERO, contact_id=None, warehouse_id=None):
        if money(debit) or money(credit):
            financial_lines.append(
                {
                    "account": account,
                    "debit": money(debit),
                    "credit": money(credit),
                    "contact_id": contact_id,
                    "warehouse_id": warehouse_id or doc.warehouse_id,
                }
            )

    lines, net, tax, cost_total = [], ZERO, ZERO, ZERO
    if doc.kind in STOCK_KINDS | {"quotation", "purchase_order"}:
        if not data.lines:
            raise HTTPException(422, "Add at least one product")
        # VAT is worked out on the bill total (like a paper VAT bill), then shared across lines.
        split = None
        if not doc.kind.endswith("return"):
            amounts = [money(x.quantity * x.unit_price - x.discount) for x in data.lines]
            if any(a < 0 for a in amounts):
                raise HTTPException(422, "Discount cannot exceed the line value")
            if sum(amounts, ZERO) * D("1.13") >= MAX_BILL:
                raise HTTPException(422, "This bill is too large to record. Split it into smaller bills.")
            split = split_vat(amounts, [x.tax_rate for x in data.lines], data.prices_include_vat)
        previous_returns = (
            db.scalars(
                select(m.Document).where(
                    m.Document.tenant_id == tenant.id,
                    m.Document.reference_id == doc.reference_id,
                    m.Document.kind == doc.kind,
                    m.Document.status == "posted",
                )
            ).all()
            if doc.kind.endswith("return")
            else []
        )
        for index, item in enumerate(data.lines):
            product = db.scalar(
                select(m.Product).where(m.Product.id == item.product_id, m.Product.tenant_id == tenant.id)
            )
            if not product:
                # CAT-01: never post a line whose product is gone, and never let it fall back to another SKU.
                raise HTTPException(
                    422,
                    f"Line {index + 1}: its product can't be found in your company. Choose the product again, then post.",
                )
            qty = (item.quantity * (product.pack_size if item.unit == "pack" else 1)).quantize(
                QTY, rounding=ROUND_HALF_UP
            )
            if qty <= 0:
                raise HTTPException(
                    422,
                    f"{item.quantity} packs of {product.name} is less than 0.0001 {product.unit}. Enter a larger quantity.",
                )
            if qty > MAX_BILL:
                raise HTTPException(422, f"The quantity of {product.name} is too large to record")
            unit_price, discount, rate = item.unit_price, item.discount, item.tax_rate
            original = None
            if doc.kind.endswith("return"):
                original = next((x for x in reference.payload["lines"] if same_line(x, item)), None)
                if not original:
                    raise HTTPException(422, "This product is not in the original document")
                returned = sum(
                    (D(x["quantity"]) for d in previous_returns for x in d.payload["lines"] if same_line(x, item)),
                    ZERO,
                )
                if qty + returned > D(original["quantity"]):
                    raise HTTPException(
                        409, "Return quantity exceeds the quantity remaining from the original transaction"
                    )
                # Return net price and original stock cost, including any original line discount.
                line_net = money(D(original["net"]) * qty / D(original["quantity"]))
                line_tax = money(D(original["tax"]) * qty / D(original["quantity"]))
                if qty + returned == D(original["quantity"]):
                    old_net = sum(
                        (D(x["net"]) for d in previous_returns for x in d.payload["lines"] if same_line(x, item)),
                        ZERO,
                    )
                    old_tax = sum(
                        (D(x["tax"]) for d in previous_returns for x in d.payload["lines"] if same_line(x, item)),
                        ZERO,
                    )
                    line_net, line_tax = D(original["net"]) - old_net, D(original["tax"]) - old_tax
                unit_price = D(original["unit_price"])
            else:
                line_net, line_tax = split[index]
            cost = ZERO
            if not product.track_stock:
                # Services carry no stock: they can be sold, quoted, billed and returned, but never received or moved.
                if doc.kind in {"goods_receipt", "opening_stock", "stock_adjustment", "transfer", "purchase_return"}:
                    raise HTTPException(422, f"{product.name} is a service and holds no stock")
            elif doc.kind in {"goods_receipt", "opening_stock"} or (
                doc.kind == "stock_adjustment" and data.adjustment == "increase"
            ):
                cost = line_net
                if cost <= 0:
                    raise HTTPException(422, "Incoming stock must have a positive purchase cost")
                change_stock(db, tenant.id, doc, product.id, doc.warehouse_id, qty, cost)
            elif doc.kind in {"sale", "transfer"} or (doc.kind == "stock_adjustment" and data.adjustment == "decrease"):
                cost = stock_cost(db, tenant.id, product.id, doc.warehouse_id, qty)
                change_stock(db, tenant.id, doc, product.id, doc.warehouse_id, -qty, -cost)
                if doc.kind == "transfer":
                    if not data.destination_id or data.destination_id == doc.warehouse_id:
                        raise HTTPException(422, "Choose a different destination warehouse")
                    change_stock(db, tenant.id, doc, product.id, data.destination_id, qty, cost)
            elif doc.kind == "sale_return":
                cost = money(D(original["cost"]) * qty / D(original["quantity"]))
                if qty + returned == D(original["quantity"]):
                    cost = D(original["cost"]) - sum(
                        (D(x["cost"]) for d in previous_returns for x in d.payload["lines"] if same_line(x, item)),
                        ZERO,
                    )
                change_stock(db, tenant.id, doc, product.id, doc.warehouse_id, qty, cost)
            elif doc.kind == "purchase_return":
                # Return at the receipt's cost; recognize any difference from current average explicitly.
                cost = stock_cost(db, tenant.id, product.id, doc.warehouse_id, qty)
                change_stock(db, tenant.id, doc, product.id, doc.warehouse_id, -qty, -cost)
            lines.append(
                {
                    "description": item.description.strip(),
                    "product_id": product.id,
                    "name": item.charge_name or product.name,
                    "sku": product.sku,
                    "unit": product.unit,
                    "quantity": str(qty),
                    "unit_price": str(unit_price if item.unit == "base" else unit_price / product.pack_size),
                    "discount": str(discount),
                    "tax_rate": str(rate),
                    "net": str(line_net),
                    "tax": str(line_tax),
                    "total": str(line_net + line_tax),
                    "cost": str(cost),
                }
                | ({"sizes": [x.model_dump(mode="json") for x in item.sizes]} if item.sizes else {})
                | ({"pieces": [x.model_dump(mode="json") for x in item.pieces]} if item.pieces else {})
                | ({"charge_name": item.charge_name} if item.charge_name else {})
            )
            net += line_net
            tax += line_tax
            cost_total += cost
            db.flush()
    total = money(net + tax)
    contact_id = doc.contact_id
    if (
        doc.kind
        in {
            "sale",
            "quotation",
            "purchase_order",
            "goods_receipt",
            "purchase_bill",
            "sale_return",
            "purchase_return",
            "receipt",
            "payment",
        }
        and not contact_id
    ):
        raise HTTPException(422, "Choose a customer or supplier")
    if doc.kind == "sale":
        entry(data.account if data.cash_sale else "1100", total, contact_id=contact_id if not data.cash_sale else None)
        entry("4000", credit=net)
        entry("2200", credit=tax)
        entry("5000", cost_total)
        entry("1200", credit=cost_total)
    elif doc.kind == "goods_receipt":
        if tax:
            raise HTTPException(422, "Record supplier VAT on the supplier bill, not the goods receipt")
        entry("1200", net)
        entry("2100", credit=net)
    elif doc.kind == "purchase_bill":
        net = reference.total
        # v1 supplier bills settle one full goods receipt; VAT is a separately reviewed capability.
        if data.lines or data.amount or data.tax_invoice:
            raise HTTPException(422, "Supplier bills inherit the full receipt value; do not add lines, amounts, or VAT")
        total, lines = net, reference.payload["lines"]
        entry("2100", net)
        entry("2000", credit=net, contact_id=contact_id)
    elif doc.kind == "sale_return":
        entry("4000", net)
        entry("2200", tax)
        entry(
            reference.payload.get("account", "1000") if reference.payload.get("cash_sale") else "1100",
            credit=total,
            contact_id=contact_id if not reference.payload.get("cash_sale") else None,
        )
        entry("1200", cost_total)
        entry("5000", credit=cost_total)
    elif doc.kind == "purchase_return":
        bill = db.scalar(
            select(m.Document).where(
                m.Document.tenant_id == tenant.id,
                m.Document.reference_id == reference.id,
                m.Document.kind == "purchase_bill",
                m.Document.status == "posted",
            )
        )
        entry("2000" if bill else "2100", total, contact_id=contact_id if bill else None)
        entry("1200", credit=cost_total)
        difference = cost_total - total
        entry("6300", max(difference, ZERO), max(-difference, ZERO))
    elif doc.kind == "opening_stock":
        entry("1200", net)
        entry("3000", credit=net)
    elif doc.kind == "stock_adjustment":
        if data.adjustment == "increase":
            entry("1200", cost_total)
            entry("6300", credit=cost_total)
        else:
            entry("6300", cost_total)
            entry("1200", credit=cost_total)
        total = cost_total
    elif doc.kind == "transfer":
        # The stock's value leaves one warehouse's books and enters the other's, through 1900.
        entry("1200", credit=cost_total)
        entry("1900", cost_total)
        entry("1200", cost_total, warehouse_id=data.destination_id)
        entry("1900", credit=cost_total, warehouse_id=data.destination_id)
    elif doc.kind == "cash_transfer":
        total = money(data.amount)
        if total <= 0:
            raise HTTPException(422, "Enter a positive amount")
        destination = data.destination_id or doc.warehouse_id
        if destination == doc.warehouse_id:
            if data.from_account == data.to_account:
                raise HTTPException(
                    422, "Choose where the money goes: a different cash or bank account, or another warehouse."
                )
            entry(data.to_account, total)
            entry(data.from_account, credit=total)
        else:
            # Like a stock transfer: the money leaves one warehouse's books and enters the other's, through 1900.
            entry(data.from_account, credit=total)
            entry("1900", total)
            entry(data.to_account, total, warehouse_id=destination)
            entry("1900", credit=total, warehouse_id=destination)
    elif doc.kind in {"receipt", "payment", "expense"}:
        total = money(data.amount)
        if total <= 0:
            raise HTTPException(422, "Enter a positive amount")
        if data.refund and doc.kind in {"receipt", "payment"}:
            # A refund can only settle money already owed the other way round.
            account = "1100" if doc.kind == "payment" else "2000"
            # Only credit held in this warehouse's books: another warehouse's credit stays there until the money is moved.
            balance = (
                db.scalar(
                    select(func.coalesce(func.sum(m.LedgerLine.debit - m.LedgerLine.credit), 0)).where(
                        m.LedgerLine.tenant_id == tenant.id,
                        m.LedgerLine.account == account,
                        m.LedgerLine.contact_id == contact_id,
                        m.LedgerLine.warehouse_id == doc.warehouse_id,
                    )
                )
                or ZERO
            )
            available = money(-D(str(balance)) if account == "1100" else D(str(balance)))
            who = "this customer" if account == "1100" else "this supplier"
            where = warehouse_names(db, [doc.warehouse_id]).get(doc.warehouse_id, "this warehouse")
            if available <= 0:
                raise HTTPException(
                    422,
                    f"There is nothing to refund: {'you owe ' + who if account == '1100' else who + ' owes you'} nothing in {where}.",
                )
            if total > available:
                raise HTTPException(
                    422,
                    f"You can refund at most Rs. {available:,}, the amount {'you owe ' + who if account == '1100' else who + ' owes you'} in {where}.",
                )
        if doc.kind == "receipt":
            entry(data.account, total)
            entry("2000" if data.refund else "1100", credit=total, contact_id=contact_id)
        elif doc.kind == "payment":
            entry("1100" if data.refund else "2000", total, contact_id=contact_id)
            entry(data.account, credit=total)
        else:
            entry(data.expense_account, total)
            entry(data.account, credit=total)
    elif doc.kind in {"journal", "opening_balance"}:
        if len(data.entries) < 2:
            raise HTTPException(422, "A journal needs at least two entries")
        # Undoing a money move between warehouses mirrors its 1900 lines; the exact-reversal check below holds it to that.
        mirrors_move = doc.kind == "journal" and reference is not None and reference.kind == "cash_transfer"
        for item in data.entries:
            # "Between warehouses" (1900) is only for the Advanced style; Simple users never see it.
            if (
                item.account not in ACCOUNTS
                or (item.debit and item.credit)
                or (item.account == "1900" and not tenant.advanced_accounting and not mirrors_move)
            ):
                raise HTTPException(422, "Choose a valid account and a debit or credit per line")
            if item.account == "1200":
                raise HTTPException(422, "Use stock documents to change inventory, preserving ledger reconciliation")
            if item.account in {"1100", "2000"} and not item.contact_id:
                raise HTTPException(422, "Receivable and payable entries need a contact")
            entry(item.account, item.debit, item.credit, item.contact_id, item.warehouse_id)
        total = sum((x["debit"] for x in financial_lines), ZERO)
        if doc.kind == "journal" and reference:
            if reference.kind not in {"journal", "receipt", "payment", "cash_transfer"} or reference.status != "posted":
                raise HTTPException(
                    422, "Only a posted journal, receipt, payment or money move can be reversed with a linked journal"
                )
            old_journal = db.scalar(
                select(m.Journal).where(m.Journal.document_id == reference.id, m.Journal.tenant_id == tenant.id)
            )
            old_lines = db.scalars(
                select(m.LedgerLine).where(
                    m.LedgerLine.journal_id == old_journal.id, m.LedgerLine.tenant_id == tenant.id
                )
            ).all()
            normalize = lambda rows: sorted(
                (x["account"], str(money(x["debit"])), str(money(x["credit"])), x.get("contact_id") or "") for x in rows
            )
            reversed_lines = [
                {"account": x.account, "debit": x.credit, "credit": x.debit, "contact_id": x.contact_id}
                for x in old_lines
            ]
            if normalize(financial_lines) != normalize(reversed_lines):
                raise HTTPException(422, "A reversal must exactly reverse the original journal")
            # Undo each line in the warehouse it was posted in.
            financial_lines[:] = [
                {**x, "debit": money(x["debit"]), "credit": money(x["credit"]), "warehouse_id": old.warehouse_id}
                for x, old in zip(reversed_lines, old_lines)
            ]
            if db.scalar(
                select(m.Document.id).where(
                    m.Document.tenant_id == tenant.id,
                    m.Document.reference_id == reference.id,
                    m.Document.status == "posted",
                    m.Document.kind == "journal",
                )
            ):
                raise HTTPException(409, "This has already been reversed")
    if sum((x["debit"] for x in financial_lines), ZERO) != sum((x["credit"] for x in financial_lines), ZERO):
        raise HTTPException(422, "Journal debits must equal credits")
    check_warehouse_balance(financial_lines, db)
    if doc.kind == "cash_transfer" or (doc.kind == "journal" and reference and reference.kind == "cash_transfer"):
        check_cash_floor(db, tenant.id, financial_lines)
    if doc.kind not in {"quotation", "purchase_order", "transfer"} and not financial_lines:
        raise HTTPException(422, "This transaction has no financial value")
    fy = fiscal_year(doc.date)
    sequence_key = f"{fy}:{doc.kind}"
    seq = dict(tenant.sequences)
    seq[sequence_key] = seq.get(sequence_key, 0) + 1
    tenant.sequences = seq
    doc.number = f"{PREFIX[doc.kind]}-{fy}-{seq[sequence_key]:05d}"
    doc.total = total
    doc.payload = {
        **doc.payload,
        "warehouse_id": doc.warehouse_id,
        "lines": lines,
        "net": str(net),
        "tax": str(tax),
        "cost_total": str(cost_total),
    }
    if financial_lines:
        description = f"{doc.number} {data.notes}"
        if doc.kind == "transfer":
            # Same wording as migration 011, whose downgrade finds transfer journals by this prefix.
            names = warehouse_names(db, [doc.warehouse_id, data.destination_id])
            description = f"Stock moved {doc.number} from {names.get(doc.warehouse_id, '')} to {names.get(data.destination_id, '')}"
        journal = m.Journal(tenant_id=tenant.id, document_id=doc.id, date=doc.date, description=description[:300])
        db.add(journal)
        db.flush()
        for line in financial_lines:
            db.add(m.LedgerLine(tenant_id=tenant.id, journal_id=journal.id, **line))
    # Flush all content while draft, then freeze it. Posted-document DB triggers reject later edits.
    db.flush()
    if doc.kind in {"receipt", "payment"}:
        allocate(db, user, doc, data.allocations)
    doc.status = "posted"
    doc.posted_at = m.now()
    doc.version += 1
    db.add(m.Idempotency(tenant_id=tenant.id, key=key, operation=operation, result_id=doc.id))
    audit(db, user, "transaction.posted", doc.id, {"number": doc.number, "total": str(total)})
    db.flush()
    # Only after the posted record is final: advances touch allocations, never the document itself.
    apply_advances(db, user, doc)
    return doc
