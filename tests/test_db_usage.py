import os
import sys
from pathlib import Path
from uuid import uuid4

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import db_usage  # noqa: E402
from tests.signup import register

MB = db_usage.MB


def usage(database_mb, growth_mb_per_month, companies=None):
    return {
        "measured_at": "2026-12-15T00:00:00+00:00",
        "database_bytes": database_mb * MB,
        "app_tables_bytes": database_mb * MB / 2,
        "tables": {"documents": {"bytes": 1 * MB, "rows": 100}},
        "companies": companies or {},
        "growth_bytes_per_month": growth_mb_per_month * MB,
    }


def test_assess_warns_at_the_warning_level_and_projects_months():
    verdict = db_usage.assess(usage(100, 10), limit_mb=500, warn_percent=70)
    assert verdict["used_percent"] == pytest.approx(20)
    assert not verdict["warn"]
    assert verdict["months_to_warning"] == pytest.approx(25)  # (350 - 100) / 10
    assert verdict["months_to_full"] == pytest.approx(40)
    assert db_usage.assess(usage(350, 10), 500, 70)["warn"]


def test_assess_without_growth_gives_no_projection():
    verdict = db_usage.assess(usage(50, 0), 500, 70)
    assert verdict["months_to_full"] is None
    assert "not growing" in db_usage.months(verdict["months_to_full"])


def test_report_shows_companies_by_short_id_never_by_name():
    companies = {
        "0123456789abcdef": {
            "bytes": 2 * MB,
            "rows": 40,
            "documents": 10,
            "documents_last_30_days": 4,
            "bytes_per_document": 0.2 * MB,
            "growth_bytes_per_month": 0.8 * MB,
        }
    }
    text = db_usage.report(usage(30, 0.8, companies), db_usage.assess(usage(30, 0.8, companies), 500, 70))
    assert "`01234567`" in text and "0123456789abcdef" not in text
    assert "30.00 MB of 500.00 MB (6.0%)" in text
    assert "1 entered documents in the last 30 days" in text


@pytest.mark.skipif(
    not (os.getenv("HISAAB_TEST_DATABASE_URL") or "").startswith("postgresql"), reason="needs PostgreSQL"
)
def test_measure_on_a_real_database():
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    from api.main import create_app

    base = make_url(os.environ["HISAAB_TEST_DATABASE_URL"])
    name = "hisaab_usage_" + uuid4().hex
    admin = create_engine(base.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    url = base.set(database=name).render_as_string(hide_password=False)
    try:
        with TestClient(create_app(url, testing=True, registration_enabled=True)) as client:
            assert (
                register(
                    client,
                    {
                        "company": "Usage Traders",
                        "name": "Owner",
                        "email": "usage@test.np",
                        "password": "Test-password-2026!",
                    },
                ).status_code
                == 201
            )
            customer = client.post("/api/v1/contacts", json={"name": "Pokhara Stores", "kind": "customer"}).json()["id"]
            receipt = client.post(
                "/api/v1/documents",
                json={"kind": "receipt", "date": "2026-12-01", "contact_id": customer, "amount": "500"},
            )
            assert receipt.status_code == 201, receipt.text  # a draft is enough: it is a stored document
        import psycopg

        with psycopg.connect(db_usage.connection_url(url)) as connection:
            measured = db_usage.measure(connection)
        assert measured["database_bytes"] > 0
        assert measured["tables"]["documents"]["rows"] == 1
        (company,) = measured["companies"].values()
        assert company["documents"] == 1 and company["documents_last_30_days"] == 1
        assert company["bytes"] > 0 and company["growth_bytes_per_month"] > 0
    finally:
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
        admin.dispose()
