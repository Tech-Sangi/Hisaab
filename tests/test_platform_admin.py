"""The Tech Sangi super admin panel: who gets in, what it can do, and that every action is recorded."""

import hashlib
from datetime import date, timedelta

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import select, text

from api import billing, models as m, totp
from api.admin import CompanyExists, grant_superadmin, revoke_superadmin
from api.routes import admin_team, platform
from billing_helpers import (
    PASSWORD,
    audit_count,
    current_code,
    db_of,
    make_admin,
    other_company,
    step_up,
    submitted,
    tenant_id,
)

ADMIN_ROUTES = [r for r in platform.router.routes + admin_team.router.routes if isinstance(r, APIRoute)]


def concrete(path):
    for name in ("tenant_id", "request_id", "user_id", "invite_id"):
        path = path.replace("{" + name + "}", "x")
    return path


@pytest.fixture
def admin(client):
    """The fixture's Owner is also a super admin, past the authenticator step. A separate company pays."""
    secret, codes = make_admin(client)
    step_up(client, secret)
    shop = other_company(client, "shop@test.np", "Bhaktapur Hardware")
    return {"client": client, "secret": secret, "codes": codes, "shop": shop}


# ---- Getting in ------------------------------------------------------------------------------------------------


def test_the_panel_is_invisible_to_everyone_else(client):
    for route in ADMIN_ROUTES:
        for method in route.methods - {"HEAD"}:
            r = client.request(method, concrete(route.path), json={})
            assert r.status_code == 404, (method, route.path, r.status_code)
    anonymous = TestClient(client.app)
    assert anonymous.get("/api/v1/admin/overview").status_code == 404
    assert client.get("/api/v1/me").json()["is_superadmin"] is False


def test_an_admin_must_enter_an_authenticator_code_first(client):
    make_admin(client)
    assert client.get("/api/v1/me").json()["is_superadmin"] is True
    assert client.get("/api/v1/admin/session").json()["verified"] is False
    gated = [r for r in ADMIN_ROUTES if r.path not in ("/api/v1/admin/session", "/api/v1/admin/step-up")]
    assert len(gated) >= 14
    for route in gated:
        for method in route.methods - {"HEAD"}:
            r = client.request(method, concrete(route.path), json={})
            assert r.status_code == 403 and r.json()["detail"] == "step_up_required", (method, route.path)


def test_a_phone_app_token_never_opens_the_panel(client):
    secret, _ = make_admin(client)
    phone = TestClient(client.app)
    token = phone.post(
        "/api/v1/auth/login",
        json={"email": "owner@test.np", "password": PASSWORD},
        headers={"X-Hisaab-Client": "mobile"},
    ).json()["session_token"]
    bearer = TestClient(client.app)
    headers = {"Authorization": f"Bearer {token}"}
    assert bearer.get("/api/v1/me", headers=headers).status_code == 200
    assert bearer.post("/api/v1/admin/step-up", json={"code": current_code(secret)}, headers=headers).status_code == 404
    assert bearer.get("/api/v1/admin/overview", headers=headers).status_code == 404


def test_a_code_works_once_and_wrong_codes_are_limited(client):
    secret, _ = make_admin(client)
    code = current_code(secret)
    assert client.post("/api/v1/admin/step-up", json={"code": code}).status_code == 200
    assert client.post("/api/v1/admin/step-up", json={"code": code}).status_code == 422  # replayed
    for _ in range(4):
        assert client.post("/api/v1/admin/step-up", json={"code": "000000"}).status_code == 422
    assert client.post("/api/v1/admin/step-up", json={"code": current_code(secret, 1)}).status_code == 429
    with db_of(client)() as db:
        failed = db.scalars(select(m.PlatformAudit).where(m.PlatformAudit.action == "admin.step_up_failed")).all()
        assert len(failed) == 5


def test_every_code_attempt_is_counted_before_it_is_checked(client, monkeypatch):
    """Parallel guesses queue on the admin row lock; each must already see the ones before it."""
    secret, _ = make_admin(client)
    user_id = client.get("/api/v1/me").json()["id"]
    limits = client.app.state.limits
    seen = []
    real = totp.matching_step
    monkeypatch.setattr(
        totp, "matching_step", lambda *a, **k: seen.append(limits["totp"].count(user_id)) or real(*a, **k)
    )
    client.post("/api/v1/admin/step-up", json={"code": "000000"})
    client.post("/api/v1/admin/step-up", json={"code": "000000"})
    assert seen == [1, 2]


def test_wrong_codes_are_capped_per_day(client):
    secret, _ = make_admin(client)
    user_id = client.get("/api/v1/me").json()["id"]
    for _ in range(20):
        client.app.state.limits["totp_day"].fail(user_id)
    r = client.post("/api/v1/admin/step-up", json={"code": current_code(secret)})
    assert r.status_code == 429 and "tomorrow" in r.json()["detail"]
    assert int(r.headers["Retry-After"]) > 0


def test_a_recovery_code_works_once(client):
    _, codes = make_admin(client)
    r = client.post("/api/v1/admin/step-up", json={"code": codes[0].upper()})
    assert r.status_code == 200 and r.json()["recovery_left"] == 9
    assert client.post("/api/v1/admin/step-up", json={"code": codes[0]}).status_code == 422


def test_the_step_up_lasts_twelve_hours_and_belongs_to_one_session(client):
    secret, _ = make_admin(client)
    step_up(client, secret)
    assert client.get("/api/v1/admin/overview").status_code == 200
    second = TestClient(client.app)
    second.post("/api/v1/auth/login", json={"email": "owner@test.np", "password": PASSWORD})
    assert second.get("/api/v1/admin/overview").status_code == 403  # another browser enters its own code
    token = client.cookies.get("hisaab_session")
    with db_of(client).begin() as db:
        row = db.get(m.AuthSession, hashlib.sha256(token.encode()).hexdigest())
        row.admin_verified_at = billing.now() - timedelta(hours=12, minutes=1)
    assert client.get("/api/v1/admin/overview").status_code == 403


def test_revoking_ends_access_at_once(admin):
    client = admin["client"]
    with db_of(client).begin() as db:
        revoke_superadmin(db, "owner@test.np")
    assert client.get("/api/v1/admin/overview").status_code == 404
    assert client.get("/api/v1/me").json()["is_superadmin"] is False


def test_only_an_existing_active_account_can_be_granted(client):
    with db_of(client).begin() as db:
        with pytest.raises(CompanyExists):
            grant_superadmin(db, "nobody@test.np")


def test_rfc_6238_reference_codes():
    key = b"12345678901234567890"
    for at, expected in [(59, "94287082"), (1111111109, "07081804"), (1234567890, "89005924")]:
        assert totp.code_at("", at // 30, digits=8, key=key) == expected
    secret = totp.new_secret()
    step = int(1_700_000_000 // 30)
    assert totp.matching_step(secret, totp.code_at(secret, step), 0, at=1_700_000_000) == step
    assert totp.matching_step(secret, totp.code_at(secret, step), step, at=1_700_000_000) is None  # used
    assert totp.matching_step(secret, totp.code_at(secret, step - 3), 0, at=1_700_000_000) is None  # too old


# ---- Checking payments -----------------------------------------------------------------------------------------


def test_approving_a_payment_switches_the_plan_on_and_emails_the_owner(admin):
    client, shop = admin["client"], admin["shop"]
    paid = submitted(shop, "pro", "year")
    queue = client.get("/api/v1/admin/requests").json()
    assert [x["id"] for x in queue] == [paid["id"]] and queue[0]["company"] == "Bhaktapur Hardware"
    detail = client.get(f"/api/v1/admin/requests/{paid['id']}").json()
    assert detail["has_proof"] and detail["current_plan"]["plan"] == "trial"
    link = client.get(f"/api/v1/admin/requests/{paid['id']}/proof-link").json()["url"]
    assert client.get(link).status_code == 200
    assert shop.get(link).status_code == 404  # made for the admin, not for the company
    client.app.state.outbox.clear()
    r = client.post(f"/api/v1/admin/requests/{paid['id']}/approve", json={"note": "Matched in Fonepay"})
    assert r.status_code == 200 and r.json()["status"] == "approved"
    plan = shop.get("/api/v1/me").json()["plan"]
    assert plan["plan"] == "pro" and plan["status"] == "active" and plan["days_left"] >= 364
    assert any(mail["to"] == "shop@test.np" and "Pro plan is on" in mail["subject"] for mail in client.app.state.outbox)
    log = shop.get("/api/v1/audit").json()
    assert any(x["action"] == "plan.activated" for x in log)
    again = client.post(f"/api/v1/admin/requests/{paid['id']}/approve", json={})
    assert again.status_code == 409
    with db_of(client)() as db:
        row = db.scalar(select(m.PlatformAudit).where(m.PlatformAudit.action == "request.approved"))
        assert row.details["before"]["plan"] == "trial" and row.details["after"]["plan"] == "pro"
        assert row.details["note"] == "Matched in Fonepay"


def test_rejecting_needs_a_reason_the_company_can_read(admin):
    client, shop = admin["client"], admin["shop"]
    paid = submitted(shop)
    assert client.post(f"/api/v1/admin/requests/{paid['id']}/reject", json={"reason": "no"}).status_code == 422
    client.app.state.outbox.clear()
    reason = "No payment of NPR 3,500 reached the account on that date"
    r = client.post(f"/api/v1/admin/requests/{paid['id']}/reject", json={"reason": reason})
    assert r.status_code == 200
    history = shop.get("/api/v1/billing").json()
    assert history["history"][0]["reject_reason"] == reason and history["open_request"] is None
    assert history["plan"]["plan"] == "trial"
    assert any("couldn't confirm" in mail["subject"] for mail in client.app.state.outbox)


def test_the_same_screenshot_from_two_companies_is_flagged(admin):
    client, shop = admin["client"], admin["shop"]
    third = other_company(client, "third@test.np", "Third Traders")
    first, second = submitted(shop), submitted(third)
    queue = {x["id"]: x for x in client.get("/api/v1/admin/requests").json()}
    assert queue[second["id"]]["possible_duplicate_of"] == [first["reference"]]
    assert queue[first["id"]]["possible_duplicate_of"] == [second["reference"]]


# ---- Companies and plan changes --------------------------------------------------------------------------------


def test_companies_can_be_searched_and_opened(admin):
    client = admin["client"]
    found = client.get("/api/v1/admin/orgs", params={"q": "bhaktapur"}).json()
    assert found["total"] == 1 and found["items"][0]["owner_email"] == "shop@test.np"
    assert client.get("/api/v1/admin/orgs", params={"q": "shop@test"}).json()["total"] == 1
    assert client.get("/api/v1/admin/orgs", params={"status": "trial"}).json()["total"] == 2
    detail = client.get(f"/api/v1/admin/orgs/{found['items'][0]['id']}").json()
    assert detail["users"][0]["email"] == "shop@test.np" and detail["usage"]["warehouses"] == 1


def test_suspend_extend_and_change_plan_each_need_a_reason_and_take_effect(admin):
    client, shop = admin["client"], admin["shop"]
    tid = tenant_id(shop)
    assert client.post(f"/api/v1/admin/orgs/{tid}/suspend", json={}).status_code == 422
    r = client.post(f"/api/v1/admin/orgs/{tid}/suspend", json={"reason": "Chargeback on the last payment"})
    assert r.status_code == 200 and r.json()["status"] == "suspended"
    assert shop.post("/api/v1/contacts", json={"name": "A Shop", "kind": "customer"}).status_code == 402
    client.post(f"/api/v1/admin/orgs/{tid}/unsuspend", json={"reason": "Bank confirmed the payment"})
    assert shop.post("/api/v1/contacts", json={"name": "A Shop", "kind": "customer"}).status_code == 201
    before = shop.get("/api/v1/me").json()["plan"]["days_left"]
    client.post(f"/api/v1/admin/orgs/{tid}/extend", json={"days": 14, "reason": "Setup took two weeks"})
    assert shop.get("/api/v1/me").json()["plan"]["days_left"] == before + 14
    last_day = date.today() + timedelta(days=60)
    r = client.post(
        f"/api/v1/admin/orgs/{tid}/plan", json={"plan": "basic", "ends_on": str(last_day), "reason": "Paid in cash"}
    )
    assert r.status_code == 200 and r.json()["plan"] == "basic"
    r = client.post(f"/api/v1/admin/orgs/{tid}/plan", json={"plan": "complimentary", "reason": "Pilot partner"})
    assert r.json()["status"] == "complimentary" and r.json()["ends_at"] is None
    assert client.post(f"/api/v1/admin/orgs/{tid}/plan", json={"plan": "pro", "reason": "Upgrade"}).status_code == 422


def test_prices_and_support_details_are_set_in_the_panel(admin):
    client, shop = admin["client"], admin["shop"]
    value = client.get("/api/v1/admin/settings").json()
    value["prices"]["pro"]["month"] = 4000
    value["support_phone"] = "+977 9800000000"
    r = client.put("/api/v1/admin/settings", json={**value, "reason": "New price from January"})
    assert r.status_code == 200, r.text
    details = shop.get("/api/v1/billing/checkout").json()
    assert next(p for p in details["plans"] if p["id"] == "pro")["prices"]["month"] == 4000
    assert details["support_phone"] == "+977 9800000000"
    bad = client.put("/api/v1/admin/settings", json={**value, "support_email": "not an email", "reason": "Typo"})
    assert bad.status_code == 422


def test_the_merchant_and_qr_cannot_be_changed_from_the_panel(admin):
    client = admin["client"]
    value = client.get("/api/v1/admin/settings").json()
    r = client.put(
        "/api/v1/admin/settings", json={**value, "qr_image": "https://evil.example/qr.png", "reason": "x" * 6}
    )
    assert r.status_code == 422


# ---- The audit trail -------------------------------------------------------------------------------------------


def test_every_admin_route_writes_the_audit_trail(admin):
    client, shop = admin["client"], admin["shop"]
    tid = tenant_id(shop)
    approve_me = submitted(shop)["id"]
    calls = [
        ("GET", "/api/v1/admin/session", None),
        ("GET", "/api/v1/admin/overview", None),
        ("GET", "/api/v1/admin/orgs", None),
        ("GET", f"/api/v1/admin/orgs/{tid}", None),
        ("GET", "/api/v1/admin/requests", None),
        ("GET", f"/api/v1/admin/requests/{approve_me}", None),
        ("GET", f"/api/v1/admin/requests/{approve_me}/proof-link", None),
        ("POST", f"/api/v1/admin/requests/{approve_me}/approve", {}),
        ("POST", f"/api/v1/admin/orgs/{tid}/extend", {"days": 3, "reason": "Holiday closure"}),
        ("POST", f"/api/v1/admin/orgs/{tid}/suspend", {"reason": "Checking a dispute"}),
        ("POST", f"/api/v1/admin/orgs/{tid}/unsuspend", {"reason": "Dispute settled"}),
        ("POST", f"/api/v1/admin/orgs/{tid}/plan", {"plan": "complimentary", "reason": "Pilot partner"}),
        ("GET", "/api/v1/admin/audit", None),
        ("GET", "/api/v1/admin/settings", None),
        ("POST", "/api/v1/admin/step-up", {"code": current_code(admin["secret"], 1)}),
    ]
    later = [
        # Made once the first payment is approved: a company has one payment open at a time.
        lambda: ("POST", f"/api/v1/admin/requests/{submitted(shop)['id']}/reject", {"reason": "Amount did not match"}),
        lambda: (
            "PUT",
            "/api/v1/admin/settings",
            {**client.get("/api/v1/admin/settings").json(), "reason": "Same values, saved again"},
        ),
        # The admin team: a second admin to reset and remove, and an invitation to send and cancel.
        lambda: ("GET", "/api/v1/admin/team", None),
        lambda: (
            "POST",
            "/api/v1/admin/team/invites",
            {"email": "asha@test.np", "name": "Asha Gurung", "reason": "Joins the desk", "code": admin["codes"][1]},
        ),
        lambda: ("POST", f"/api/v1/admin/team/invites/{team_ids['invite']}/cancel", {"reason": "Wrong person"}),
        lambda: (
            "POST",
            f"/api/v1/admin/team/{team_ids['shop']}/reset-two-factor",
            {"reason": "Lost the phone", "code": admin["codes"][2]},
        ),
        lambda: (
            "POST",
            f"/api/v1/admin/team/{team_ids['shop']}/remove",
            {"reason": "Left Tech Sangi", "code": admin["codes"][3]},
        ),
        lambda: ("POST", "/api/v1/admin/two-factor/off", {"code": admin["codes"][0]}),
        lambda: ("POST", "/api/v1/admin/two-factor/new", None),
        lambda: (
            "POST",
            "/api/v1/admin/two-factor/on",
            {
                "secret": (fresh := client.post("/api/v1/admin/two-factor/new").json()["secret"]),
                "code": current_code(fresh),
            },
        ),
    ]
    make_admin(client, "shop@test.np")
    with db_of(client)() as db:
        team_ids = {"shop": db.scalar(select(m.User.id).where(m.User.email == "shop@test.np"))}
    covered = set()
    for call in calls + later:
        method, path, body = call() if callable(call) else call
        before = audit_count(client)
        r = client.request(method, path, json=body)
        assert r.status_code in (200, 201), (path, r.text)
        if path.endswith("/team/invites"):
            team_ids["invite"] = r.json()["id"]
        assert audit_count(client) == before + 1, path
        covered.add((method, next(x.path for x in ADMIN_ROUTES if x.path_regex.match(path) and method in x.methods)))
    every = {(meth, r.path) for r in ADMIN_ROUTES for meth in r.methods - {"HEAD"}}
    assert covered == every, every - covered  # a new admin route must be added here, with its audit row
    trail = client.get("/api/v1/admin/audit", params={"tenant_id": tid}).json()
    assert {"request.approved", "org.suspended", "proof.viewed"} <= {x["action"] for x in trail}


def test_the_trail_cannot_be_edited_on_postgresql(admin):
    client = admin["client"]
    with db_of(client)() as db:
        if db.get_bind().dialect.name != "postgresql":
            pytest.skip("PostgreSQL trigger")
    with db_of(client)() as db:
        with pytest.raises(Exception, match="append-only"):
            db.execute(text("UPDATE platform_audit SET action = 'edited'"))
            db.commit()
    with db_of(client)() as db:
        with pytest.raises(Exception, match="append-only"):
            db.execute(text("DELETE FROM platform_audit"))
            db.commit()


def test_an_admin_without_an_authenticator_gets_in_after_signing_in(client):
    with db_of(client).begin() as db:
        grant_superadmin(db, "owner@test.np", "test", two_factor=False)
    session = client.get("/api/v1/admin/session").json()
    assert session["verified"] is True and session["two_factor"] is False
    assert client.get("/api/v1/admin/overview").status_code == 200
    assert client.post("/api/v1/admin/step-up", json={"code": "000000"}).status_code == 409


def test_an_admin_sets_up_and_turns_off_the_authenticator_inside_the_panel(client):
    with db_of(client).begin() as db:
        grant_superadmin(db, "owner@test.np", "test", two_factor=False)
    started = client.post("/api/v1/admin/two-factor/new").json()
    secret = started["secret"]
    assert started["uri"].startswith("otpauth://")
    assert client.post("/api/v1/admin/two-factor/on", json={"secret": secret, "code": "000000"}).status_code == 422
    on = client.post("/api/v1/admin/two-factor/on", json={"secret": secret, "code": current_code(secret)})
    assert on.status_code == 200 and len(on.json()["recovery_codes"]) == 10
    assert client.get("/api/v1/admin/session").json()["two_factor"] is True
    assert client.get("/api/v1/admin/overview").status_code == 200  # this browser just entered a code
    second = TestClient(client.app)
    second.post("/api/v1/auth/login", json={"email": "owner@test.np", "password": PASSWORD})
    assert second.get("/api/v1/admin/overview").status_code == 403  # another browser must enter one
    assert client.post("/api/v1/admin/two-factor/new").status_code == 409
    assert client.post("/api/v1/admin/two-factor/off", json={"code": "000000"}).status_code == 422
    off = client.post("/api/v1/admin/two-factor/off", json={"code": on.json()["recovery_codes"][0]})
    assert off.status_code == 200
    assert second.get("/api/v1/admin/overview").status_code == 200
    with db_of(client).begin() as db:
        actions = set(db.scalars(select(m.PlatformAudit.action)).all())
    assert {"admin.two_factor_on", "admin.two_factor_off"} <= actions
