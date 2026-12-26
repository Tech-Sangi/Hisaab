import pytest
from fastapi.testclient import TestClient
from api import admin, models as m
from api.main import create_app
from api.schemas import Register
from tests.signup import code_for

OWNER = {
    "company": "Closed Traders",
    "name": "Closed Owner",
    "email": "closed@test.np",
    "password": "Closed-password-2026!",
}


def test_registration_is_closed_by_default(tmp_path):
    with TestClient(create_app(f"sqlite:///{tmp_path / 'db'}", testing=True)) as client:
        options = client.get("/api/v1/auth/options").json()
        assert options["registration_enabled"] is False
        assert options["trial_signup"] is False
        r = client.post("/api/v1/auth/register", json=OWNER)
        assert r.status_code == 403
        assert "administrator" in r.json()["detail"]
        assert (
            client.post("/api/v1/auth/login", json={"email": OWNER["email"], "password": OWNER["password"]}).status_code
            == 401
        )


def test_options_report_open_registration(client):
    options = client.get("/api/v1/auth/options").json()
    assert options["registration_enabled"] is True
    assert set(options) == {"registration_enabled", "demo_mode", "google_enabled", "trial_signup", "trial_days"}
    assert options["trial_signup"] is True
    assert options["trial_days"] == 30


def test_taken_email_gets_the_same_reply_and_a_heads_up_instead_of_a_code(client):
    client.post("/api/v1/auth/logout")
    client.app.state.outbox.clear()
    r = client.post("/api/v1/auth/register", json={**OWNER, "email": "OWNER@test.np"})
    assert r.status_code == 202
    assert r.json() == {"email": "owner@test.np", "minutes": 15}
    [message] = client.app.state.outbox
    assert message["To"] == "owner@test.np" and message["Subject"] == "Someone tried to sign up with your email"
    assert code_for(client, "owner@test.np") is None


def test_nothing_is_created_until_the_emailed_code_comes_back(client):
    client.post("/api/v1/auth/logout")
    new = {**OWNER, "email": "Nima@Shop.np"}
    r = client.post("/api/v1/auth/register", json=new)
    assert r.status_code == 202, r.text
    assert client.get("/api/v1/me").status_code == 401
    assert (
        client.post("/api/v1/auth/login", json={"email": "nima@shop.np", "password": OWNER["password"]}).status_code
        == 401
    )
    code = code_for(client, "nima@shop.np")
    r = client.post("/api/v1/auth/register/confirm", json={"email": "nima@shop.np", "code": code})
    assert r.status_code == 201, r.text
    me = client.get("/api/v1/me").json()
    assert me["company"]["name"] == OWNER["company"] and me["plan"]["status"] == "trial"
    # The code works once.
    again = client.post("/api/v1/auth/register/confirm", json={"email": "nima@shop.np", "code": code})
    assert again.status_code == 400


def test_wrong_codes_count_down_and_a_new_code_replaces_the_old(client):
    client.post("/api/v1/auth/logout")
    new = {**OWNER, "email": "guess@shop.np"}
    client.post("/api/v1/auth/register", json=new)
    code = code_for(client, "guess@shop.np")
    wrong = "000000" if code != "000000" else "111111"
    confirm = lambda c: client.post("/api/v1/auth/register/confirm", json={"email": "guess@shop.np", "code": c})
    r = confirm(wrong)
    assert r.status_code == 400 and "4 tries left" in r.json()["detail"]
    for _ in range(4):
        r = confirm(wrong)
    assert "can't be tried again" in r.json()["detail"]
    # Even the right code is refused once the tries are used up.
    assert confirm(code).status_code == 400
    client.post("/api/v1/auth/register", json=new)
    fresh = code_for(client, "guess@shop.np")
    if fresh != code:
        assert confirm(code).status_code == 400
    assert confirm(fresh).status_code == 201


def test_code_expires(client):
    from datetime import datetime, timedelta, timezone
    from api import models as m

    client.post("/api/v1/auth/logout")
    client.post("/api/v1/auth/register", json={**OWNER, "email": "late@shop.np"})
    code = code_for(client, "late@shop.np")
    with client.app.state.session_factory() as db:
        row = db.get(m.PendingSignup, "late@shop.np")
        row.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()
    r = client.post("/api/v1/auth/register/confirm", json={"email": "late@shop.np", "code": code})
    assert r.status_code == 400 and "expired" in r.json()["detail"]


def test_code_requests_for_one_address_are_limited(client):
    client.post("/api/v1/auth/logout")
    new = {**OWNER, "email": "flood@shop.np"}
    assert [client.post("/api/v1/auth/register", json=new).status_code for _ in range(4)] == [202, 202, 202, 429]


def test_admin_creates_company_that_can_sign_in(tmp_path):
    url = f"sqlite:///{tmp_path / 'db'}"
    with TestClient(create_app(url, testing=True)) as client:
        with client.app.state.session_factory.begin() as db:
            owner = admin.create_company(db, Register(**OWNER))
            assert owner.role == "Owner"
        with client.app.state.session_factory.begin() as db:
            with pytest.raises(admin.CompanyExists):
                admin.create_company(db, Register(**{**OWNER, "email": "Closed@Test.np"}))
        r = client.post("/api/v1/auth/login", json={"email": OWNER["email"], "password": OWNER["password"]})
        assert r.status_code == 200
        assert r.json()["company"]["name"] == "Closed Traders"
        assert [w["name"] for w in client.get("/api/v1/warehouses").json()] == ["Main warehouse"]


def test_admin_command_reads_password_from_environment(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'db'}"
    with TestClient(create_app(url, testing=True)):
        pass  # creates the schema
    monkeypatch.setattr(admin.settings, "database_url", url)
    monkeypatch.setenv("HISAAB_OWNER_PASSWORD", OWNER["password"])
    args = ["create-company", "--company", OWNER["company"], "--name", OWNER["name"], "--email", OWNER["email"]]
    assert admin.main([*args, "--first-only"]) == 0
    second = [*args[:-1], "second@test.np"]
    assert admin.main([*second, "--first-only"]) == 1
    assert admin.main(second) == 0
    assert admin.main(args) == 1  # same email again is refused
    engine, factory = m.database(url)
    with factory() as db:
        assert db.query(m.User).filter_by(email=OWNER["email"], role="Owner").count() == 1
    engine.dispose()
