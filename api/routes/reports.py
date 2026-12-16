"""Reports, CSV and Excel exports, and the calendar."""

from datetime import date
from decimal import Decimal
import csv
import io
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Response

from .. import accounting as a, models as m, reports, workbook
from ..calendar import calendar_info, calendar_range, today
from ..deps import DB, FIN, USER, WAREHOUSE
from ..security import FINANCE, READ_COSTS, require

router = APIRouter()


def csv_safe(value):
    """Stop spreadsheet formula injection without turning negative numbers into text."""
    text_value = str(value)
    if not text_value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return value
    try:
        Decimal(text_value)
        return value
    except ArithmeticError:
        return "'" + text_value


def dates(start, end):
    if start and end and start > end:
        raise HTTPException(422, "Start date must not follow end date")


@router.get("/api/v1/reports/summary")
def summary(db: DB, user: FIN, warehouse: WAREHOUSE, start: date | None = None, end: date | None = None):
    dates(start, end)
    return reports.summary(db, user.tenant_id, start, end, warehouse_id=warehouse)


@router.get("/api/v1/reports/trial-balance")
def trial(db: DB, user: FIN, warehouse: WAREHOUSE, start: date | None = None, end: date | None = None):
    dates(start, end)
    return reports.trial_balance(db, user.tenant_id, end, start, warehouse_id=warehouse)


@router.get("/api/v1/reports/financial-statements")
def statements(db: DB, user: FIN, warehouse: WAREHOUSE, start: date | None = None, end: date | None = None):
    dates(start, end)
    return reports.financial_statements(db, user.tenant_id, start, end, warehouse_id=warehouse)


@router.get("/api/v1/reports/aging")
def report_aging(db: DB, user: USER, warehouse: WAREHOUSE, kind: str = "sale", end: date | None = None):
    require(user, READ_COSTS | ({"Sales"} if kind == "sale" else set()))
    if kind not in {"sale", "purchase_bill"}:
        raise HTTPException(422, "Choose sale or purchase_bill")
    return reports.aging(db, user.tenant_id, kind, end, warehouse_id=warehouse)


@router.get("/api/v1/reports/margins")
def margins(db: DB, user: FIN, warehouse: WAREHOUSE, start: date | None = None, end: date | None = None):
    dates(start, end)
    return reports.product_margins(db, user.tenant_id, start, end, warehouse_id=warehouse)


@router.get("/api/v1/reports/inventory")
def valuation(db: DB, user: FIN, warehouse: WAREHOUSE, end: date | None = None):
    return reports.inventory_valuation(db, user.tenant_id, end, warehouse_id=warehouse)


@router.get("/api/v1/reports/export")
def export(
    db: DB,
    user: FIN,
    warehouse: WAREHOUSE,
    kind: str = "trial-balance",
    start: date | None = None,
    end: date | None = None,
):
    dates(start, end)
    if kind == "trial-balance":
        values = reports.trial_balance(db, user.tenant_id, end, warehouse_id=warehouse)
    elif kind in {"receivables", "payables"}:
        values = reports.aging(
            db, user.tenant_id, "purchase_bill" if kind == "payables" else "sale", end, warehouse_id=warehouse
        )
    elif kind == "inventory":
        values = reports.inventory_valuation(db, user.tenant_id, end, warehouse_id=warehouse)
    elif kind == "margins":
        values = reports.product_margins(db, user.tenant_id, start, end, warehouse_id=warehouse)
    elif kind in {"profit", "balance", "cashflow"}:
        data = reports.financial_statements(db, user.tenant_id, start, end, warehouse_id=warehouse)
        if kind == "profit":
            values = [
                {"group": group, **row} for group in ["income", "expenses"] for row in data["profit_loss"][group]
            ] + [
                {
                    "group": "result",
                    "account": "",
                    "name": reports.net_result_label(data["profit_loss"]["net_profit"]),
                    "amount": data["profit_loss"]["net_profit"],
                }
            ]
        elif kind == "balance":
            values = [
                {"group": group, **row}
                for group in ["assets", "liabilities", "equity"]
                for row in data["balance_sheet"][group]
            ] + [
                {
                    "group": "equity",
                    "account": "",
                    "name": "Accumulated earnings",
                    "amount": data["balance_sheet"]["retained_earnings"],
                }
            ]
        else:
            values = [{"name": name, "amount": amount} for name, amount in data["cash_flow"].items()]
    else:
        raise HTTPException(422, "Unknown report export")
    content = io.StringIO()
    if values:
        writer = csv.DictWriter(content, fieldnames=values[0].keys())
        writer.writeheader()
        for value in values:
            writer.writerow({k: csv_safe(v) for k, v in value.items()})
    # One warehouse's report says so in its file name, so it is not mistaken for the whole company's.
    name = a.warehouse_names(db, [warehouse]).get(warehouse, "") if warehouse else ""
    full = " ".join("".join(c if c.isprintable() and c not in r'\/:*?"<>|' else " " for c in name).split())
    plain = " ".join("".join(c if c.isascii() and (c.isalnum() or c in " .&-") else " " for c in full).split()) or (
        "warehouse" if full else ""
    )
    file = lambda label: f"{kind} - {label}.csv" if label else f"{kind}.csv"
    disposition = f'attachment; filename="{file(plain)}"' + (
        f"; filename*=UTF-8''{quote(file(full))}" if full != plain else ""
    )
    return Response(
        content.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": disposition, "Access-Control-Expose-Headers": "Content-Disposition"},
    )


@router.get(
    "/api/v1/exports/workbook",
    response_class=Response,
    responses={200: {"content": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {}}}},
)
def export_workbook(db: DB, user: USER, warehouse: WAREHOUSE, company: str = ""):
    """Every record and the main reports as one Excel file, for the company's own backups.
    company: the account the browser means to back up. A file kept up to date in the background
    sends it, so it never receives another company's books after someone signs in elsewhere."""
    require(user, FINANCE)
    if company and company != user.tenant_id:
        raise HTTPException(
            409,
            "You are now signed in to a different company. Sign in to the company this backup belongs to, then try again.",
        )
    content = workbook.build(db, user.tenant_id, user.name, warehouse_id=warehouse)
    a.audit(
        db,
        user,
        "export.workbook",
        user.tenant_id,
        {"bytes": len(content), **({"warehouse_id": warehouse} if warehouse else {})},
    )
    # The company's own name, and the warehouse's for one warehouse's books, so different backups never share a file name.
    names = [db.get(m.Tenant, user.tenant_id).name] + ([db.get(m.Warehouse, warehouse).name] if warehouse else [])
    clean = lambda name, keep, fallback: (
        " ".join("".join(c if keep(c) or c in " .&-" else " " for c in name).split())[:80] or fallback
    )
    fallbacks = ["company", "warehouse"]
    file = "Hisaab backup - {} - " + today().isoformat() + ".xlsx"
    plain = file.format(
        " - ".join(
            clean(name, lambda c: c.isascii() and c.isalnum(), fallback) for name, fallback in zip(names, fallbacks)
        )
    )
    full = file.format(
        " - ".join(
            clean(name, lambda c: c.isprintable() and c not in r'\/:*?"<>|', fallback)
            for name, fallback in zip(names, fallbacks)
        )
    )
    disposition = f'attachment; filename="{plain}"' + (f"; filename*=UTF-8''{quote(full)}" if full != plain else "")
    return Response(
        content,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": disposition, "Access-Control-Expose-Headers": "Content-Disposition"},
    )


@router.get("/api/v1/calendar")
def calendar(db: DB, user: USER, date: str = "", calendar: str = "ad"):
    return calendar_info(date or str(today()), calendar)


@router.get("/api/v1/calendar/range")
def calendar_days(user: USER, start: str, end: str):
    return calendar_range(start, end)
