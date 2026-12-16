"""Constants, the chart of accounts, money rounding, tenant ownership, locks, audit and warehouse checks."""

from decimal import Decimal, ROUND_HALF_UP
from fastapi import HTTPException
from sqlalchemy import select, func, update
from .. import models as m


D = Decimal
ZERO = D("0")
CENT = D("0.01")
QTY = D("0.0001")  # stock quantities are stored to 4 decimals
# The largest bill one document may hold. Ledger and stock columns are NUMERIC(20,2), so this leaves room for totals to add up.
MAX_BILL = D("1000000000000000")
ACCOUNTS = {
    "1000": ("Cash in hand", "asset"),
    "1010": ("Bank account", "asset"),
    "1100": ("Accounts receivable", "asset"),
    "1200": ("Inventory", "asset"),
    "1300": ("Input VAT", "asset"),
    "1900": ("Between warehouses", "asset"),
    "2000": ("Accounts payable", "liability"),
    "2100": ("Goods received, not billed", "liability"),
    "2200": ("Output VAT", "liability"),
    "3000": ("Owner equity / opening balance", "equity"),
    "4000": ("Sales revenue", "income"),
    "5000": ("Cost of goods sold", "expense"),
    "6000": ("Operating expenses", "expense"),
    "6100": ("Rent and utilities", "expense"),
    "6200": ("Transport and delivery", "expense"),
    "6300": ("Stock adjustment expense", "expense"),
}
STOCK_KINDS = {
    "sale",
    "goods_receipt",
    "sale_return",
    "purchase_return",
    "opening_stock",
    "stock_adjustment",
    "transfer",
}
PREFIX = {
    "sale": "INV",
    "quotation": "QUO",
    "purchase_order": "PO",
    "goods_receipt": "GR",
    "purchase_bill": "BILL",
    "sale_return": "CN",
    "purchase_return": "PR",
    "receipt": "REC",
    "payment": "PAY",
    "expense": "EXP",
    "journal": "JV",
    "opening_balance": "OB",
    "opening_stock": "OS",
    "stock_adjustment": "ADJ",
    "transfer": "TR",
    "cash_transfer": "MV",
}


def money(value):
    return D(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def first_warehouse(db, tenant_id):
    """The company's first warehouse, in the order the warehouse list shows them."""
    return db.scalar(
        select(m.Warehouse.id).where(m.Warehouse.tenant_id == tenant_id).order_by(m.Warehouse.name).limit(1)
    )


def warehouse_names(db, ids):
    ids = {x for x in ids if x}
    return (
        dict(db.execute(select(m.Warehouse.id, m.Warehouse.name).where(m.Warehouse.id.in_(ids))).all()) if ids else {}
    )


def check_warehouse_balance(lines, db=None):
    """Every warehouse's share of an entry must balance on its own, so each warehouse's books balance."""
    difference = {}
    for line in lines:
        difference[line["warehouse_id"]] = (
            difference.get(line["warehouse_id"], ZERO) + money(line["debit"]) - money(line["credit"])
        )
    unbalanced = [warehouse_id for warehouse_id, value in difference.items() if value]
    if unbalanced:
        names = warehouse_names(db, unbalanced) if db is not None else {}
        raise HTTPException(422, f"This entry doesn't balance in {names.get(unbalanced[0], 'one warehouse')}.")


def require_warehouse(db, tenant_id, doc):
    """Fill in the only warehouse for one-warehouse companies; ask when there is a choice."""
    if doc.warehouse_id:
        return
    ids = db.scalars(select(m.Warehouse.id).where(m.Warehouse.tenant_id == tenant_id).limit(2)).all()
    if not ids:
        raise HTTPException(409, "Add a warehouse before recording transactions")
    if len(ids) > 1:
        raise HTTPException(422, "Choose a warehouse")
    doc.warehouse_id = ids[0]


def owned(db, model, record_id, tenant_id):
    record = db.scalar(select(model).where(model.id == record_id, model.tenant_id == tenant_id))
    if not record:
        raise HTTPException(404, "Record was not found in your company")
    return record


def tenant_lock(db, tenant_id):
    return db.scalar(
        select(m.Tenant).where(m.Tenant.id == tenant_id).with_for_update().execution_options(populate_existing=True)
    )


def audit(db, user, action, record_id, details=None):
    db.add(
        m.Audit(tenant_id=user.tenant_id, user_id=user.id, action=action, record_id=record_id, details=details or {})
    )
    # Every write is audited, so this is the one place that tells other devices something changed.
    db.execute(update(m.Tenant).where(m.Tenant.id == user.tenant_id).values(data_version=m.Tenant.data_version + 1))


def check_cash_floor(db, tenant_id, lines):
    """A warehouse can't hand over more cash than its books say it holds, just as it can't send out
    more stock than it has. Bank accounts may go overdrawn; only cash in hand is checked."""
    change = {}
    for x in lines:
        if x["account"] == "1000":
            change[x["warehouse_id"]] = change.get(x["warehouse_id"], ZERO) + money(x["debit"]) - money(x["credit"])
    for warehouse_id, delta in change.items():
        if delta >= 0:
            continue
        held = money(
            D(
                str(
                    db.scalar(
                        select(func.coalesce(func.sum(m.LedgerLine.debit - m.LedgerLine.credit), 0)).where(
                            m.LedgerLine.tenant_id == tenant_id,
                            m.LedgerLine.account == "1000",
                            m.LedgerLine.warehouse_id == warehouse_id,
                        )
                    )
                    or 0
                )
            )
        )
        if held + delta < 0:
            name = warehouse_names(db, [warehouse_id]).get(warehouse_id, "This warehouse")
            raise HTTPException(
                422,
                f"{name} has Rs {max(held, ZERO):,.2f} cash in hand in its books, so it can't hand over Rs {-delta:,.2f}. "
                "Record the cash it received first, or move less.",
            )
