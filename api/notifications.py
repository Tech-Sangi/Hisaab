"""The bell: what needs attention right now. Worked out fresh on every request, so an item
disappears by itself once it is dealt with (stock received, money collected, draft posted)."""

from collections import defaultdict
from datetime import timedelta
from decimal import Decimal
from sqlalchemy import select
from . import models as m
from .accounting import ZERO, converted_invoice
from .calendar import today
from .reports import aging
from .scope import document_filter
from .security import OPERATIONS, READ_COSTS


def rs(value):
    text = f"{Decimal(str(value)):,.2f}"
    return "Rs " + (text[:-3] if text.endswith(".00") else text)


def plural(n, word, many=None):
    return f"{n} {word if n == 1 else many or word + 's'}"


# What the Sales and Purchases pages list (web/transactions.tsx).
SALES_LIST = {"sale", "quotation", "receipt", "sale_return"}
PURCHASES_LIST = {"purchase_order", "goods_receipt", "purchase_bill", "payment", "purchase_return"}


def notifications(db, user, warehouse_id=None):
    role, now = user.role, today()
    sales_side = role in READ_COSTS or role == "Sales"
    items = []

    def add(kind, severity, title, detail, href, count, title_ne):
        items.append(
            {
                "kind": kind,
                "severity": severity,
                "title": title,
                "title_ne": title_ne,
                "detail": detail,
                "href": href,
                "count": count,
            }
        )

    if sales_side:
        late = [x for x in aging(db, user.tenant_id, "sale", now, warehouse_id=warehouse_id) if x["days_overdue"] > 0]
        if late:
            total = sum((Decimal(x["amount"]) for x in late), ZERO)
            people = {x["contact_id"] for x in late}
            worst = max(late, key=lambda x: Decimal(x["amount"]))
            add(
                "overdue_receivables",
                "high",
                f"{rs(total)} overdue from {plural(len(people), 'customer')}",
                f"Largest: {worst['contact_name'] or 'Unknown'}, {rs(worst['amount'])}, {plural(worst['days_overdue'], 'day')} late.",
                # Sales staff can't open Reports; Contacts lists who owes most.
                "/reports?tab=receivables" if role in READ_COSTS else "/contacts",
                len(late),
                f"{rs(total)} भाका नाघेको",
            )
    if role in READ_COSTS:
        soon = now + timedelta(days=7)
        bills = [
            x
            for x in aging(db, user.tenant_id, "purchase_bill", now, warehouse_id=warehouse_id)
            if x["due_date"] <= str(soon)
        ]
        if bills:
            total = sum((Decimal(x["amount"]) for x in bills), ZERO)
            first = min(bills, key=lambda x: x["due_date"])
            overdue = any(x["days_overdue"] > 0 for x in bills)
            add(
                "bills_due",
                "high" if overdue else "normal",
                f"{rs(total)} of supplier bills {'overdue or ' if overdue else ''}due this week",
                f"First: {first['contact_name'] or 'Unknown'}, {rs(first['amount'])}, due {first['due_date']}.",
                "/reports?tab=payables",
                len(bills),
                f"{rs(total)} आपूर्तिकर्तालाई तिर्न बाँकी",
            )

    # Products at or below their reorder level, in the warehouse being viewed.
    stock_query = select(m.Stock).where(m.Stock.tenant_id == user.tenant_id)
    on_hand = defaultdict(lambda: ZERO)
    for stock in db.scalars(stock_query.where(m.Stock.warehouse_id == warehouse_id) if warehouse_id else stock_query):
        on_hand[stock.product_id] += stock.quantity
    low = [
        p
        for p in db.scalars(
            select(m.Product)
            .where(m.Product.tenant_id == user.tenant_id, m.Product.reorder_level > 0)
            .order_by(m.Product.name)
        )
        if (not warehouse_id or p.id in on_hand) and on_hand.get(p.id, ZERO) <= p.reorder_level
    ]
    if low:
        names = ", ".join(p.name for p in low[:3]) + (f" and {len(low) - 3} more" if len(low) > 3 else "")
        add(
            "low_stock",
            "high" if any(on_hand.get(p.id, ZERO) <= 0 for p in low) else "normal",
            f"{plural(len(low), 'product')} at or below reorder level",
            names + ".",
            "/inventory?low=true",
            len(low),
            f"{len(low)} वस्तु पुनः अर्डर तहमा",
        )

    def documents(*conditions):
        query = select(m.Document).where(m.Document.tenant_id == user.tenant_id, *conditions)
        return db.scalars(query.where(document_filter(warehouse_id)) if warehouse_id else query).all()

    if role != "Viewer":
        allowed = OPERATIONS[role]
        drafts = [d for d in documents(m.Document.status == "draft") if allowed is None or d.kind in allowed]
        if drafts:
            # Sales and Purchases list their own drafts; nothing lists stock moves, expenses or journals,
            # so for those (or a mix) the reminder opens the oldest draft itself.
            first = min(drafts, key=lambda d: (d.date, d.created_at, d.id))
            kinds = {d.kind for d in drafts}
            area = (
                "/sales?status=draft"
                if kinds <= SALES_LIST
                else "/purchases?status=draft"
                if kinds <= PURCHASES_LIST
                else f"/documents/{first.id}"
            )
            oldest = first.date
            add(
                "drafts",
                "normal",
                f"{plural(len(drafts), 'draft')} not posted yet",
                f"Oldest from {oldest.isoformat()}. Drafts are not in the books until posted.",
                area,
                len(drafts),
                f"{len(drafts)} मस्यौदा प्रविष्ट बाँकी",
            )
    if sales_side:
        jobs = [
            d
            for d in documents(
                m.Document.kind.in_(["sale", "quotation"]),
                m.Document.status != "void",
                m.Document.job_status.is_not(None),
                m.Document.job_status.not_in(["delivered", "cancelled"]),
                m.Document.delivery_date <= now,
            )
        ]
        if jobs:
            late = [d for d in jobs if d.delivery_date < now]
            add(
                "jobs_due",
                "high" if late else "normal",
                f"{plural(len(jobs), 'job')} due today or late",
                ", ".join(d.number or "Draft" for d in sorted(jobs, key=lambda d: d.delivery_date)[:4]) + ".",
                "/jobs",
                len(jobs),
                f"{len(jobs)} काम आज वा ढिला",
            )
        week_ago = now - timedelta(days=7)
        quotes = [
            d
            for d in documents(
                m.Document.kind == "quotation", m.Document.status == "posted", m.Document.date <= week_ago
            )
            if d.job_status != "cancelled" and not converted_invoice(db, d)
        ]
        if quotes:
            add(
                "open_quotations",
                "normal",
                f"{plural(len(quotes), 'quotation')} waiting over a week",
                "Follow up, or convert them to invoices.",
                "/sales?kind=quotation",
                len(quotes),
                f"{len(quotes)} कोटेसन एक हप्ताभन्दा पुरानो",
            )
    order = {"high": 0, "normal": 1}
    return sorted(items, key=lambda x: order[x["severity"]])
