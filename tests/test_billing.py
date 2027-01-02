"""Plans, paying by QR with a screenshot, and what a plan allows."""

import io
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import delete, select

from api import billing, deps, models as m, proofs
from billing_helpers import (
    PASSWORD,
    db_of,
    expire,
    other_company,
    screenshot,
    set_subscription,
    start,
    submitted,
    tenant_id,
)


# ---- Trial and plan summary ----------------------------------------------------------------------------------


def test_a_new_company_starts_a_14_day_trial_with_pro_features(client):
    plan = client.get("/api/v1/me").json()["plan"]
    assert plan["plan"] == "trial" and plan["status"] == "trial" and not plan["read_only"]
    assert plan["days_left"] in (13, 14)
    assert set(plan["features"]) == {"jobs", "imports", "insights"}
    overview = client.get("/api/v1/billing").json()
    assert overview["can_pay"] and overview["open_request"] is None
    assert overview["usage"] == {"members": 1, "warehouses": 1}


def test_a_shorter_trial_setting_never_shortens_a_trial_already_given(client, monkeypatch):
    """Trials are 14 days from 2027-01-02. A company that signed up on the old 30-day trial keeps its end date:
    the end is stored when the trial starts, and nothing recomputes it from the setting."""
    from api.config import settings

    monkeypatch.setattr(settings, "billing_trial_days", 30)
    earlier = other_company(client, "thirty@test.np", "Signed Up Earlier")
    before = earlier.get("/api/v1/me").json()["plan"]
    monkeypatch.setattr(settings, "billing_trial_days", 14)
    after = earlier.get("/api/v1/me").json()["plan"]
    assert after["ends_at"] == before["ends_at"]
    assert after["days_left"] in (29, 30) and after["status"] == "trial"
    # A company signing up now gets the new length.
    fresh = other_company(client, "fourteen@test.np", "Signed Up Now").get("/api/v1/me").json()["plan"]
    assert fresh["days_left"] in (13, 14)


def test_checkout_details_come_from_settings_not_the_page(client):
    details = client.get("/api/v1/billing/checkout").json()
    assert details["merchant_name"] and details["qr_image"].endswith(".webp")
    prices = {p["id"]: p["prices"] for p in details["plans"]}
    assert prices == {"basic": {"month": 1500, "year": 15000}, "pro": {"month": 3500, "year": 35000}}
    assert details["support_phone"] == "" and details["ready"]


# ---- Paying ----------------------------------------------------------------------------------------------------


def test_owner_pays_sends_proof_and_waits_for_a_person(client):
    done = submitted(client, "basic", "year")
    assert done["status"] == "submitted" and done["amount_npr"] == 15000 and done["has_proof"]
    assert done["reference"].startswith("HSB-")
    overview = client.get("/api/v1/billing").json()
    assert overview["open_request"]["id"] == done["id"]
    # Nothing switches on by itself.
    assert overview["plan"]["plan"] == "trial"
    # A second click on submit changes nothing.
    again = client.post(
        f"/api/v1/billing/requests/{done['id']}/submit",
        json={"payer_name": "Someone Else", "payer_phone": "9800000000"},
    )
    assert again.status_code == 200 and again.json()["payer_name"] == "Ram Bahadur"


def test_the_same_idempotency_key_returns_the_same_payment(client):
    first = start(client, key="key-12345678")
    second = start(client, key="key-12345678")
    assert first.status_code == 201 and second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    # A new key for the same plan returns the one already open; a different plan is refused.
    assert start(client).json()["id"] == first.json()["id"]
    other = start(client, plan="basic")
    assert other.status_code == 409 and first.json()["reference"] in other.json()["detail"]
    with db_of(client)() as db:
        assert len(db.scalars(select(m.PaymentRequest.id)).all()) == 1


def test_a_cancelled_payment_frees_the_company_to_choose_again(client):
    rid = start(client).json()["id"]
    assert client.post(f"/api/v1/billing/requests/{rid}/cancel").json()["status"] == "cancelled"
    assert start(client, plan="basic").status_code == 201


def test_submit_needs_a_screenshot_and_real_contact_details(client):
    rid = start(client).json()["id"]
    r = client.post(f"/api/v1/billing/requests/{rid}/submit", json={"payer_name": "Ram", "payer_phone": "9841000000"})
    assert r.status_code == 422 and "screenshot" in r.json()["detail"]
    client.put(f"/api/v1/billing/requests/{rid}/proof", content=screenshot())
    bad = client.post(f"/api/v1/billing/requests/{rid}/submit", json={"payer_name": "Ram", "payer_phone": "call me"})
    assert bad.status_code == 422


def test_only_an_owner_can_pay(client):
    client.post(
        "/api/v1/users",
        json={"name": "Sita", "email": "sita@test.np", "password": PASSWORD, "role": "Accountant"},
    )
    staff = TestClient(client.app)
    assert staff.post("/api/v1/auth/login", json={"email": "sita@test.np", "password": PASSWORD}).status_code == 200
    assert staff.get("/api/v1/billing").json()["can_pay"] is False
    assert staff.get("/api/v1/billing").json()["history"] == []
    assert start(staff).status_code == 403


def test_starting_payments_is_rate_limited(client):
    for _ in range(6):
        rid = start(client).json()["id"]
        client.post(f"/api/v1/billing/requests/{rid}/cancel")
    assert start(client).status_code == 429


# ---- Screenshot checks -----------------------------------------------------------------------------------------


@pytest.fixture
def open_request(client):
    return start(client).json()["id"]


def upload(client, rid, data):
    return client.put(f"/api/v1/billing/requests/{rid}/proof", content=data)


@pytest.mark.parametrize(
    "data",
    [
        b"%PDF-1.7\n" + b"0" * 500,  # a PDF named payment.png
        b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' + b" " * 200,
        b"<html><script>alert(1)</script></html>" + b" " * 200,
        b"GIF89a" + b"\x00" * 500,
        b"\x89PNG\r\n\x1a\n" + b"<?php system($_GET['c']); ?>" * 20,  # PNG magic, not a picture
        b"\x00\x00\x00\x18ftypheic" + b"\x00" * 500,
    ],
)
def test_anything_but_a_real_png_jpeg_or_webp_is_refused(client, open_request, data):
    assert upload(client, open_request, data).status_code == 415


def test_an_oversized_file_is_refused_before_it_is_read(client, open_request):
    r = upload(client, open_request, b"\x89PNG\r\n\x1a\n" + b"0" * (proofs.MAX_BYTES + 10))
    assert r.status_code == 413


def test_a_decompression_bomb_is_refused(client, open_request):
    out = io.BytesIO()
    Image.new("L", (12000, 12000)).save(out, "PNG")  # a few hundred KB that would decode to 144 MP
    assert len(out.getvalue()) < proofs.MAX_BYTES
    assert upload(client, open_request, out.getvalue()).status_code == 413


def test_an_animation_is_refused(client, open_request):
    frames = [Image.new("RGB", (200, 200), c) for c in ("red", "blue")]
    out = io.BytesIO()
    frames[0].save(out, "WEBP", save_all=True, append_images=frames[1:])
    assert upload(client, open_request, out.getvalue()).status_code == 415


def test_location_and_camera_details_are_removed_and_the_file_is_encrypted(client, open_request):
    exif = Image.Exif()
    exif[0x010F] = "PhoneMaker"  # camera make
    exif[0x8825] = {1: "N", 2: (27.0, 42.0, 0.0), 3: "E", 4: (85.0, 19.0, 0.0)}  # GPS: Kathmandu
    original = screenshot(fmt="JPEG", size=(2400, 3000), exif=exif.tobytes())
    assert b"PhoneMaker" in original
    assert upload(client, open_request, original).status_code == 200
    with db_of(client)() as db:
        proof = db.get(m.PaymentProof, open_request)
        assert b"WEBP" not in bytes(proof.ciphertext) and b"PhoneMaker" not in bytes(proof.ciphertext)
        assert max(proof.width, proof.height) == proofs.LONGEST_SIDE
    link = client.get(f"/api/v1/billing/requests/{open_request}/proof-link").json()
    image = client.get(link["url"])
    assert image.status_code == 200 and image.headers["content-type"] == "image/webp"
    assert "sandbox" in image.headers["content-security-policy"]
    assert image.headers["cache-control"] == "no-store"
    assert image.content[:4] == b"RIFF" and b"PhoneMaker" not in image.content and b"Exif" not in image.content
    with Image.open(io.BytesIO(image.content)) as cleaned:
        assert not cleaned.getexif() and "icc_profile" not in cleaned.info


def test_uploads_are_rate_limited(client, open_request):
    for _ in range(10):
        assert upload(client, open_request, screenshot()).status_code == 200
    assert upload(client, open_request, screenshot()).status_code == 429


# ---- One company can't see another's payments -----------------------------------------------------------------


def test_another_company_cannot_see_or_touch_a_payment(client):
    mine = submitted(client)
    rid = mine["id"]
    other = other_company(client)
    for method, path in [
        ("post", f"/api/v1/billing/requests/{rid}/paid"),
        ("post", f"/api/v1/billing/requests/{rid}/cancel"),
        ("put", f"/api/v1/billing/requests/{rid}/proof"),
        ("get", f"/api/v1/billing/requests/{rid}/proof-link"),
    ]:
        assert getattr(other, method)(path).status_code == 404, path
    assert other.get("/api/v1/billing").json()["history"] == []
    # Even a valid link, made for the owner, doesn't work for someone else.
    url = client.get(f"/api/v1/billing/requests/{rid}/proof-link").json()["url"]
    assert other.get(url).status_code == 404
    other_id = other.get("/api/v1/me").json()["id"]
    forged = f"/api/v1/billing/proof/{rid}?t={billing.proof_token(rid, other_id)}"
    assert other.get(forged).status_code == 404
    assert client.get(url).status_code == 200


def test_screenshot_links_expire_and_cannot_be_altered(client, monkeypatch):
    rid = submitted(client)["id"]
    me = client.get("/api/v1/me").json()["id"]
    old = billing.proof_token(rid, me, at=time.time() - billing.LINK_SECONDS - 1)
    assert client.get(f"/api/v1/billing/proof/{rid}?t={old}").status_code == 404
    good = billing.proof_token(rid, me)
    expires, signature = good.split(".")
    stretched = f"{int(expires) + 3600}.{signature}"
    assert client.get(f"/api/v1/billing/proof/{rid}?t={stretched}").status_code == 404
    assert client.get(f"/api/v1/billing/proof/{rid}").status_code == 404
    assert client.get(f"/api/v1/billing/proof/{rid}?t={good}").status_code == 200


def test_cross_site_uploads_are_refused(client, open_request):
    r = client.put(
        f"/api/v1/billing/requests/{open_request}/proof",
        content=screenshot(),
        headers={"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"},
    )
    assert r.status_code == 403


# ---- Read-only after the plan ends -----------------------------------------------------------------------------


def uses_current_user(dependant):
    return any(d.call is deps.current_user or uses_current_user(d) for d in dependant.dependencies)


def api_routes():
    from api.routes import ROUTERS

    return [r for router in ROUTERS for r in router.routes if isinstance(r, APIRoute)]


def write_routes(app):
    for route in api_routes():
        if isinstance(route, APIRoute) and route.path.startswith("/api/v1") and uses_current_user(route.dependant):
            for method in route.methods & {"POST", "PUT", "PATCH", "DELETE"}:
                yield method, route.path


def test_every_write_is_refused_once_the_plan_has_ended(client):
    expire(client, tenant_id(client))
    allowed = [p for p in deps.READ_ONLY_ALLOWED]
    checked = 0
    for method, path in write_routes(client.app):
        concrete = path.replace("{", "").replace("}", "")
        if any(p.match(concrete) for p in allowed):
            continue
        r = client.request(method, concrete, json={})
        assert r.status_code == 402, (method, path, r.status_code, r.text)
        assert "renew" in r.json()["detail"]
        checked += 1
    assert checked >= 20  # documents, contacts, products, warehouses, imports, company settings...
    # Reading and exporting still work, and so does paying.
    assert client.get("/api/v1/documents").status_code == 200
    assert client.get("/api/v1/contacts").status_code == 200
    assert client.get("/api/v1/me").json()["plan"]["read_only"] is True
    assert start(client).status_code == 201


def test_a_suspended_company_is_read_only_with_its_own_message(client):
    set_subscription(client, tenant_id(client), suspended_at=billing.now(), suspended_reason="Disputed payment")
    r = client.post("/api/v1/contacts", json={"name": "New Shop", "kind": "customer"})
    assert r.status_code == 402 and "paused" in r.json()["detail"]


# ---- What each plan allows -------------------------------------------------------------------------------------


def basic(client):
    set_subscription(client, tenant_id(client), plan="basic", ends_at=billing.now() + timedelta(days=20))


def test_basic_allows_three_team_members_and_one_warehouse(client):
    basic(client)
    for n in (1, 2):
        r = client.post(
            "/api/v1/users",
            json={"name": f"Staff {n}", "email": f"s{n}@test.np", "password": PASSWORD, "role": "Sales"},
        )
        assert r.status_code == 201, r.text
    fourth = client.post(
        "/api/v1/users", json={"name": "Staff 3", "email": "s3@test.np", "password": PASSWORD, "role": "Sales"}
    )
    assert fourth.status_code == 403 and "3 team members" in fourth.json()["detail"]
    # Switching someone off frees a seat; switching them back on needs one.
    first = next(u for u in client.get("/api/v1/users").json() if u["email"] == "s1@test.np")
    assert client.patch(f"/api/v1/users/{first['id']}", json={"active": False}).status_code == 200
    assert (
        client.post(
            "/api/v1/users", json={"name": "Staff 3", "email": "s3@test.np", "password": PASSWORD, "role": "Sales"}
        ).status_code
        == 201
    )
    assert client.patch(f"/api/v1/users/{first['id']}", json={"active": True}).status_code == 403
    r = client.post("/api/v1/warehouses", json={"name": "Second godown", "branch": "Patan"})
    assert r.status_code == 403 and "warehouses" in r.json()["detail"]


def test_basic_has_no_job_board_imports_or_insights(client, trading):
    basic(client)
    assert client.get("/api/v1/insights").status_code == 403
    assert client.post("/api/v1/insights/ask", json={"question": "sales"}).status_code == 403
    r = client.post("/api/v1/imports/preview", json={"kind": "products", "csv": "name\nRice"})
    assert r.status_code == 403 and "Pro" in r.json()["detail"]
    assert client.post("/api/v1/jobs", json={"kind": "insights"}).status_code == 403
    # Bills, products and contacts are never capped.
    assert client.post("/api/v1/contacts", json={"name": "Another Shop", "kind": "customer"}).status_code == 201


def test_pro_and_the_trial_allow_more_warehouses(client):
    assert client.post("/api/v1/warehouses", json={"name": "Second godown", "branch": "Patan"}).status_code == 201


# ---- Periods ---------------------------------------------------------------------------------------------------


def test_a_month_is_a_calendar_month_in_nepal_time():
    nepal = billing.NEPAL
    jan31 = datetime(2027, 1, 31, 10, 0, tzinfo=nepal)
    assert billing.add_months(jan31, 1).astimezone(nepal).date().isoformat() == "2027-02-28"
    assert billing.add_months(jan31, 12).astimezone(nepal).date().isoformat() == "2028-01-31"
    dec = datetime(2026, 12, 15, tzinfo=nepal)
    assert billing.add_months(dec, 1).astimezone(nepal).date().isoformat() == "2027-01-15"


def test_paying_again_for_a_running_plan_adds_on_but_a_change_starts_now(client):
    at = datetime(2027, 3, 1, tzinfo=timezone.utc)
    with db_of(client).begin() as db:
        sub = billing.subscription(db, tenant_id(client))
        billing.extend(db, sub, "basic", "month", at)  # from the trial: starts now
        assert sub.ends_at == billing.add_months(at, 1)
        first_end = sub.ends_at
        billing.extend(db, sub, "basic", "month", at + timedelta(days=10))  # renewed early: stacks
        assert sub.ends_at == billing.add_months(first_end, 1)
        billing.extend(db, sub, "pro", "year", at + timedelta(days=12))  # upgrade: starts now
        assert sub.ends_at == billing.add_months(at + timedelta(days=12), 12)


# ---- Migration 016 ---------------------------------------------------------------------------------------------


def test_migration_keeps_existing_companies_free_and_writable_and_runs_twice_safely(client, monkeypatch):
    """A company already keeping its books (production's client) must never go read-only because plans
    arrived: 016 makes every existing company complimentary with no end. Only later sign-ups get the trial."""
    import importlib

    import sqlalchemy as sa
    from alembic.operations import Operations
    from alembic.runtime.migration import MigrationContext

    migration = importlib.import_module("migrations.versions.016_subscriptions")
    demo = other_company(client, "demo@test.np", "Demo Shop")
    demo_id = tenant_id(demo)
    engine = client.app.state.engine
    with engine.begin() as connection:
        for name in ["platform_settings", "platform_audit", "platform_admins", "payment_proofs", "payment_requests"]:
            connection.execute(sa.text(f"DROP TABLE {name}"))
        connection.execute(sa.text("DELETE FROM subscriptions"))
        connection.execute(sa.text("UPDATE tenants SET demo = :d WHERE id = :id"), {"d": True, "id": demo_id})
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            migration.upgrade()
            migration.upgrade()  # a second run finds nothing to do
            # The tables 016 rebuilt need the admin team's columns (020) before the app reads them again.
            importlib.import_module("migrations.versions.020_admin_team").upgrade()
        rows = {
            r[0]: (r[1], r[2])
            for r in connection.execute(sa.text("SELECT tenant_id, plan, ends_at FROM subscriptions")).all()
        }
        names = set(sa.inspect(connection).get_table_names())
    assert rows == {tenant_id(client): ("complimentary", None), demo_id: ("complimentary", None)}
    assert {"payment_requests", "payment_proofs", "platform_admins", "platform_audit", "platform_settings"} <= names

    plan = client.get("/api/v1/me").json()["plan"]
    assert plan["plan"] == "complimentary" and plan["status"] == "complimentary"
    assert plan["ends_at"] is None and plan["read_only"] is False and plan["days_left"] is None
    assert client.post("/api/v1/contacts", json={"name": "Still Writing", "kind": "customer"}).status_code == 201
    # Ten years on it is still writable: nothing about it runs out.
    later = billing.now() + timedelta(days=3650)
    monkeypatch.setattr(billing, "now", lambda: later)
    assert client.get("/api/v1/me").json()["plan"]["read_only"] is False
    assert client.post("/api/v1/contacts", json={"name": "Years Later", "kind": "customer"}).status_code == 201
    monkeypatch.undo()

    # A company created after the migration starts the 14-day trial.
    fresh = other_company(client, "new-after@test.np", "Opened Later")
    fresh_plan = fresh.get("/api/v1/me").json()["plan"]
    assert fresh_plan["plan"] == "trial" and fresh_plan["days_left"] in (13, 14)


def test_a_company_without_a_subscription_row_is_kept_free(client):
    """Every sign-up starts its trial explicitly, so a missing row means the company predates plans."""
    with db_of(client).begin() as db:
        db.execute(delete(m.Subscription).where(m.Subscription.tenant_id == tenant_id(client)))
    plan = client.get("/api/v1/me").json()["plan"]
    assert plan["plan"] == "complimentary" and plan["read_only"] is False and plan["ends_at"] is None


def test_a_read_only_company_cannot_import_through_a_background_job(client):
    """/jobs stays open to read-only companies only for PDFs: no import or insights job may be queued, and an
    import queued before the plan ended doesn't run either."""
    from api.worker import run_one

    preview = client.post("/api/v1/imports/preview", json={"kind": "products", "csv": "name\nRice"})
    assert preview.status_code == 200, preview.text
    batch_id = preview.json()["id"]
    queued = client.post("/api/v1/jobs", json={"kind": "import", "batch_id": batch_id})
    assert queued.status_code == 201, queued.text

    expire(client, tenant_id(client))
    refused = client.post("/api/v1/jobs", json={"kind": "import", "batch_id": batch_id})
    assert refused.status_code == 402 and "renew" in refused.json()["detail"]
    assert client.post("/api/v1/jobs", json={"kind": "insights"}).status_code == 402

    factory = client.app.state.session_factory
    assert run_one(factory)
    with factory() as db:
        assert db.get(m.Job, queued.json()["id"]).status == "failed"
        assert db.scalars(select(m.Product).where(m.Product.tenant_id == tenant_id(client))).all() == []


def test_two_first_requests_racing_to_keep_a_company_free_both_succeed(client):
    tid = tenant_id(client)
    with db_of(client).begin() as db:
        db.execute(delete(m.Subscription).where(m.Subscription.tenant_id == tid))
    with db_of(client).begin() as db:
        billing.keep_free(db, db.get(m.Tenant, tid))  # the first request's insert
        billing.keep_free(db, db.get(m.Tenant, tid))  # the second one loses and carries on
        rows = db.scalars(select(m.Subscription).where(m.Subscription.tenant_id == tid)).all()
        assert [r.plan for r in rows] == ["complimentary"]
    assert client.get("/api/v1/me").status_code == 200
