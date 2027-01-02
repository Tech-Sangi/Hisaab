"""Fixes for the production QA round (QA_PRODUCTION_REPORT.md, 2 Jan 2027): BUG-P04, P07, P08, P15, P16, P17, P18."""

import uuid
from datetime import datetime, timedelta, timezone

from api import billing, models as m
from api.calendar import today
from api.config import settings
from api.ratelimit import FailureLimiter
from api.session import too_many
from tests.signup import register


def draft(client, t, **extra):
    body = {
        "kind": "sale",
        "date": t["date"],
        "warehouse_id": t["warehouse"],
        "contact_id": t["customer"],
        "lines": [{"product_id": t["product"], "quantity": "1", "unit_price": "100"}],
        **extra,
    }
    r = client.post("/api/v1/documents", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def delete(client, doc, version=None):
    return client.delete(f"/api/v1/documents/{doc['id']}", headers={"If-Match": str(version or doc["version"])})


# ---------------------------------------------------------------- BUG-P04: drafts can be deleted


def test_a_draft_can_be_deleted_and_is_audited(client, trading):
    doc = draft(client, trading)
    assert delete(client, doc).status_code == 204
    assert client.get(f"/api/v1/documents/{doc['id']}").status_code == 404
    with client.app.state.session_factory() as db:
        row = db.query(m.Audit).filter_by(action="draft.deleted", record_id=doc["id"]).one()
        assert row.details["kind"] == "sale" and row.details["payload"]["lines"]


def test_posted_records_cannot_be_deleted(client, trading):
    r = client.post(
        "/api/v1/documents",
        json={
            "kind": "expense",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "amount": "10",
            "account": "1000",
        },
    )
    posted = client.post(f"/api/v1/documents/{r.json()['id']}/post", headers={"Idempotency-Key": str(uuid.uuid4())})
    assert posted.status_code == 200, posted.text
    r = delete(client, posted.json())
    assert r.status_code == 409 and "cannot be deleted" in r.json()["detail"]


def test_deleting_needs_the_current_version(client, trading):
    doc = draft(client, trading)
    assert delete(client, doc, version=doc["version"] + 1).status_code == 412
    assert client.delete(f"/api/v1/documents/{doc['id']}").status_code == 412


def test_a_draft_another_record_points_at_is_kept(client, trading):
    doc = draft(client, trading)
    client.post(
        "/api/v1/documents",
        json={
            "kind": "receipt",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "reference_id": doc["id"],
            "amount": "50",
            "account": "1000",
        },
    )
    r = delete(client, doc)
    assert r.status_code == 409 and "linked" in r.json()["detail"]


def test_a_viewer_cannot_delete_drafts(client, trading):
    doc = draft(client, trading)
    r = client.post(
        "/api/v1/users",
        json={"name": "Viewer", "email": "viewer@test.np", "password": "Role-password-2026!", "role": "Viewer"},
    )
    assert r.status_code == 201, r.text
    client.post("/api/v1/auth/logout")
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": "viewer@test.np", "password": "Role-password-2026!"}
        ).status_code
        == 200
    )
    assert delete(client, doc).status_code in {403, 404}


def test_a_create_replayed_after_delete_makes_a_new_draft(client, trading):
    body = {
        "kind": "sale",
        "date": trading["date"],
        "warehouse_id": trading["warehouse"],
        "contact_id": trading["customer"],
        "lines": [{"product_id": trading["product"], "quantity": "1", "unit_price": "100"}],
    }
    key = {"Idempotency-Key": "create-then-delete-1"}
    first = client.post("/api/v1/documents", json=body, headers=key).json()
    assert delete(client, first).status_code == 204
    again = client.post("/api/v1/documents", json=body, headers=key)
    assert again.status_code == 201, again.text
    assert client.get(f"/api/v1/documents/{again.json()['id']}").status_code == 200


# ---------------------------------------------------------------- BUG-P07: rejected values are not echoed


def test_validation_errors_do_not_echo_passwords(client):
    r = client.post(
        "/api/v1/auth/register",
        json={"company": "X Traders", "name": "Xavier", "email": "x@test.np", "password": "Tiny-pw9"},
    )
    assert r.status_code == 422
    assert "Tiny-pw9" not in r.text and '"input"' not in r.text and "errors.pydantic.dev" not in r.text
    assert r.json()["detail"][0]["loc"][-1] == "password"


# ---------------------------------------------------------------- BUG-P08 and P15: honest messages


def test_the_lockout_message_gives_the_real_wait():
    assert too_many(455) == "Too many attempts. Try again in 8 minutes."
    assert too_many(30) == "Too many attempts. Try again in 1 minute."
    limiter = FailureLimiter(1, clock=lambda: 900 * 10 + 600)
    assert too_many(limiter.retry_after()) == "Too many attempts. Try again in 6 minutes."


def test_a_missing_proof_is_not_called_expired(client):
    client.app.state.challenge.update(enabled=True, secret="test-secret")
    missing = client.post("/api/v1/auth/login", json={"email": "a@test.np", "password": "wrong-password-123"})
    forged = client.post(
        "/api/v1/auth/login",
        json={"email": "a@test.np", "password": "wrong-password-123"},
        headers={"X-Hisaab-Proof": "nope:1"},
    )
    assert missing.status_code == forged.status_code == 428
    assert "missing" in missing.json()["detail"] and "expired" in forged.json()["detail"]


# ---------------------------------------------------------------- BUG-P16: trial days


def test_a_new_14_day_trial_has_14_days_left():
    started = datetime(2027, 1, 2, 17, 29, tzinfo=timezone.utc)
    ends = started + timedelta(days=14)
    assert billing.days_left(ends, at=started) == 14
    assert billing.days_left(ends, at=started + timedelta(minutes=30)) == 14  # still 2 Jan in Nepal
    assert billing.days_left(ends, at=started + timedelta(hours=1)) == 13  # 3 Jan in Nepal
    assert billing.days_left(ends, at=ends - timedelta(hours=1)) == 0  # the last day says "ends today"
    assert billing.days_left(ends, at=ends + timedelta(days=3)) == 0


def test_sign_up_reports_the_whole_trial(client):
    client.post("/api/v1/auth/logout")
    r = register(
        client,
        {"company": "Trial Traders", "name": "Tara", "email": "trial@test.np", "password": "Test-password-2026!"},
    )
    assert r.status_code == 201, r.text
    plan = client.get("/api/v1/me").json()["plan"]
    assert plan["status"] == "trial"
    assert plan["days_left"] == settings.billing_trial_days


# ---------------------------------------------------------------- BUG-P17 and P18: import preview


def preview(client, kind, csv):
    r = client.post("/api/v1/imports/preview", json={"kind": kind, "csv": csv})
    assert r.status_code == 200, r.text
    return r.json()


def test_import_errors_are_plain_words(client):
    batch = preview(
        client,
        "products",
        "name,sku,sale_price\nRice,R1,-5\n,R2,10\nOil,R3,1.234\nSalt,R4,abc\n",
    )
    messages = {e["row"]: e["message"] for e in batch["errors"]}
    assert messages[2] == "Sale price must be 0 or more"
    assert messages[3] == "Name is required"
    assert "decimal places" in messages[4]
    assert messages[5] == "Sale price must be a number"
    assert not any("pydantic" in x or "validation error" in x for x in messages.values())


def test_a_misspelt_column_is_reported_once(client):
    r = client.post("/api/v1/imports/preview", json={"kind": "products", "csv": "name,prise\nRice,10\nOil,20\n"})
    assert r.status_code == 422
    assert r.json()["detail"].startswith("Unknown column “prise”") and "sale_price" in r.json()["detail"]


def test_opening_balances_in_a_locked_period_fail_in_the_preview(client):
    locked = today() - timedelta(days=1)
    assert client.post("/api/v1/periods/lock", json={"through": str(locked)}).status_code == 200
    batch = preview(client, "opening_balances", f"date,account,debit,credit\n{locked},1000,10,0\n{locked},3000,0,10\n")
    assert not batch["valid"]
    assert all("locked period" in e["message"] for e in batch["errors"])
    ok = preview(client, "opening_balances", f"date,account,debit,credit\n{today()},1000,10,0\n{today()},3000,0,10\n")
    assert ok["valid"], ok["errors"]


def test_future_and_unreadable_dates_fail_in_the_preview(client):
    later = today() + timedelta(days=2)
    batch = preview(client, "opening_balances", f"date,account,debit,credit\n{later},1000,10,0\nsoon,3000,0,10\n")
    messages = [e["message"] for e in batch["errors"]]
    assert "in the future" in messages[0]
    assert messages[1] == "Date must be written like 2026-11-01"


def test_a_lock_added_after_the_preview_still_stops_the_commit(client):
    day = today() - timedelta(days=1)
    batch = preview(client, "opening_balances", f"date,account,debit,credit\n{day},1000,10,0\n{day},3000,0,10\n")
    assert batch["valid"]
    assert client.post("/api/v1/periods/lock", json={"through": str(day)}).status_code == 200
    r = client.post(f"/api/v1/imports/{batch['id']}/commit", headers={"Idempotency-Key": str(uuid.uuid4())})
    assert r.status_code == 409
