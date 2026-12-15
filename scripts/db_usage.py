"""How much database space Hisaab uses, per company, and how fast it grows.

Run nightly by .github/workflows/backup.yml against the live database, or by hand:

    DATABASE_URL=postgresql://... python scripts/db_usage.py --limit-mb 500

It prints a Markdown report (the workflow puts it in the run summary) and, with --json, writes the
same numbers to a file. Companies are shown by the first 8 characters of their id, never by name,
so the report can sit in workflow logs. It only reads: no table is changed.

The per-company size is an estimate: each table's size is shared out by that company's share of
the table's rows. Postgres keeps no per-row size, and this is close enough to plan with.
"""

import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys

import psycopg
from sqlalchemy.engine import make_url

MB = 1024 * 1024


def connection_url(url):
    return make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)


def tenant_tables(connection):
    """Every table in the public schema with a tenant_id column."""
    rows = connection.execute(
        "SELECT table_name FROM information_schema.columns "
        "WHERE table_schema = 'public' AND column_name = 'tenant_id' ORDER BY table_name"
    ).fetchall()
    return [name for (name,) in rows]


def measure(connection, now=None):
    now = now or datetime.now(timezone.utc)
    database_bytes = connection.execute("SELECT pg_database_size(current_database())").fetchone()[0]
    tables = {}
    for name, size, rows in connection.execute(
        "SELECT c.relname, pg_total_relation_size(c.oid), "
        "(xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', c.relname), false, true, '')))[1]::text::bigint "
        "FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY 2 DESC"
    ).fetchall():
        tables[name] = {"bytes": size, "rows": rows}

    companies = {
        tenant_id: {"bytes": 0.0, "rows": 0} for (tenant_id,) in connection.execute("SELECT id FROM tenants").fetchall()
    }
    for name in tenant_tables(connection):
        table = tables.get(name)
        if not table or not table["rows"]:
            continue
        per_row = table["bytes"] / table["rows"]
        for tenant_id, rows in connection.execute(
            f'SELECT tenant_id, count(*) FROM public."{name}" GROUP BY tenant_id'
        ).fetchall():
            company = companies.setdefault(tenant_id, {"bytes": 0.0, "rows": 0})
            company["bytes"] += rows * per_row
            company["rows"] += rows

    since = now - timedelta(days=30)
    recent = dict(
        connection.execute(
            "SELECT tenant_id, count(*) FROM documents WHERE created_at >= %s GROUP BY tenant_id", (since,)
        ).fetchall()
    )
    total_documents = dict(
        connection.execute("SELECT tenant_id, count(*) FROM documents GROUP BY tenant_id").fetchall()
    )
    for tenant_id, company in companies.items():
        documents = total_documents.get(tenant_id, 0)
        company["documents"] = documents
        company["documents_last_30_days"] = recent.get(tenant_id, 0)
        # Space one more document costs, with its lines, ledger rows and stock moves.
        company["bytes_per_document"] = company["bytes"] / documents if documents else None
        company["growth_bytes_per_month"] = (company["bytes_per_document"] or 0) * company["documents_last_30_days"]

    app_bytes = sum(table["bytes"] for table in tables.values())
    return {
        "measured_at": now.isoformat(timespec="seconds"),
        "database_bytes": database_bytes,
        "app_tables_bytes": app_bytes,
        "tables": tables,
        "companies": companies,
        "growth_bytes_per_month": sum(company["growth_bytes_per_month"] for company in companies.values()),
    }


def assess(usage, limit_mb, warn_percent):
    limit = limit_mb * MB
    used = usage["database_bytes"]
    growth = usage["growth_bytes_per_month"]
    months_to = lambda target: None if growth <= 0 else max(0.0, (target - used) / growth)
    return {
        "limit_bytes": limit,
        "used_percent": 100 * used / limit,
        "warn": used >= limit * warn_percent / 100,
        "warn_percent": warn_percent,
        "months_to_warning": months_to(limit * warn_percent / 100),
        "months_to_full": months_to(limit),
    }


def mb(value):
    return f"{value / MB:,.2f} MB"


def months(value):
    if value is None:
        return "not growing in the last 30 days"
    if value > 120:
        return "more than 10 years"
    return f"about {value:,.1f} months"


def report(usage, verdict):
    active = [c for c in usage["companies"].values() if c["documents_last_30_days"]]
    lines = [
        "## Database usage",
        "",
        f"**{mb(usage['database_bytes'])} of {mb(verdict['limit_bytes'])} ({verdict['used_percent']:.1f}%)**"
        + (" ⚠️ over the warning level" if verdict["warn"] else ""),
        "",
        f"- Hisaab's own tables: {mb(usage['app_tables_bytes'])}. The rest is Postgres and the host's own system data.",
        f"- Growth: {mb(usage['growth_bytes_per_month'])} a month, from the documents entered in the last 30 days.",
        f"- {verdict['warn_percent']}% warning level reached in: {months(verdict['months_to_warning'])}. Full in: {months(verdict['months_to_full'])}.",
        f"- Companies: {len(usage['companies'])}, of which {len(active)} entered documents in the last 30 days.",
        "",
        "| Company | Size | Documents | Last 30 days | Per document | Growth a month |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for tenant_id, c in sorted(usage["companies"].items(), key=lambda item: -item[1]["bytes"]):
        per_doc = f"{c['bytes_per_document'] / 1024:,.1f} KB" if c["bytes_per_document"] else "-"
        lines.append(
            f"| `{tenant_id[:8]}` | {mb(c['bytes'])} | {c['documents']:,} | {c['documents_last_30_days']:,} | {per_doc} | {mb(c['growth_bytes_per_month'])} |"
        )
    lines += ["", "<details><summary>Largest tables</summary>", "", "| Table | Size | Rows |", "|---|---:|---:|"]
    for name, table in list(usage["tables"].items())[:12]:
        lines.append(f"| {name} | {mb(table['bytes'])} | {table['rows']:,} |")
    lines += ["", "</details>", ""]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--limit-mb",
        type=float,
        default=float(os.environ.get("DB_SIZE_LIMIT_MB") or 500),
        help="the plan's database size limit (Supabase Free: 500)",
    )
    parser.add_argument("--warn-percent", type=float, default=70)
    parser.add_argument("--json", type=Path, help="also write the numbers to this file")
    args = parser.parse_args(argv)
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("Set DATABASE_URL to the database to measure.")
    with psycopg.connect(connection_url(url), connect_timeout=30) as connection:
        connection.read_only = True
        usage = measure(connection)
    verdict = assess(usage, args.limit_mb, args.warn_percent)
    print(report(usage, verdict))
    if args.json:
        args.json.write_text(json.dumps({**usage, **verdict}, indent=2, default=str), encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            out.write(f"warn={'true' if verdict['warn'] else 'false'}\nused_percent={verdict['used_percent']:.1f}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
