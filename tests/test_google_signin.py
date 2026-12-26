"""Sign in with Google: existing users, new companies only where sign-up is open, and the app's code swap."""

import time
from urllib.parse import parse_qs, urlsplit

import pytest

from api.config import settings
from api.routes import google


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "client-123.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "google_client_secret", "test-secret")
    claims = {}

    def fake_exchange(code, verifier):
        assert code == "good-code" and len(verifier) >= 43
        return dict(claims)

    monkeypatch.setattr(google, "exchange_code", fake_exchange)
    return claims


def start(test_client, **params):
    r = test_client.get("/api/v1/auth/google/start", params=params, follow_redirects=False)
    assert r.status_code == 303, r.text
    query = parse_qs(urlsplit(r.headers["location"]).query)
    assert query["code_challenge_method"] == ["S256"]
    return query["state"][0], query["nonce"][0]


def callback(client, state, code="good-code"):
    return client.get("/api/v1/auth/google/callback", params={"state": state, "code": code}, follow_redirects=False)


def google_claims(claims, expected_nonce, email, **extra):
    claims.clear()
    claims.update(
        {
            "iss": "https://accounts.google.com",
            "aud": settings.google_client_id,
            "exp": time.time() + 300,
            "nonce": expected_nonce,
            "email": email,
            "email_verified": True,
            "name": "Sita Sharma",
            **extra,
        }
    )


def test_options_say_whether_google_is_set_up(client, configured, monkeypatch):
    assert client.get("/api/v1/auth/options").json()["google_enabled"] is True
    monkeypatch.setattr(settings, "google_client_secret", "")
    assert client.get("/api/v1/auth/options").json()["google_enabled"] is False
    assert client.get("/api/v1/auth/google/start", follow_redirects=False).status_code == 404


def test_existing_user_signs_in(client, configured):
    email = client.get("/api/v1/me").json()["email"]
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, email.upper())
    r = callback(client, state)
    assert r.status_code == 200 and 'http-equiv="refresh"' in r.text
    assert client.get("/api/v1/me").json()["email"] == email


def test_new_email_goes_to_onboarding_then_gets_its_company(client, configured):
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "new.owner@example.com")
    r = callback(client, state)
    assert r.status_code == 200 and "url=/welcome" in r.text
    assert client.get("/api/v1/me").status_code == 401  # not signed in until the business is set up
    assert client.get("/api/v1/auth/google/pending").json() == {"email": "new.owner@example.com", "name": "Sita Sharma"}
    bad = client.post(
        "/api/v1/auth/google/onboard", json={"company": "Sita Traders", "name": "Sita", "cash_opening": "1e3"}
    )
    assert bad.status_code == 422 and "like 25000" in bad.text
    bad_pan = client.post(
        "/api/v1/auth/google/onboard", json={"company": "Sita Traders", "name": "Sita", "pan": "12345"}
    )
    assert bad_pan.status_code == 422 and "a PAN is 9 digits" in bad_pan.text
    r = client.post(
        "/api/v1/auth/google/onboard",
        json={
            "company": "Sita Traders",
            "name": "Sita Sharma",
            "pan": "123456789",
            "phone": "9800000000",
            "cash_opening": "5,000",
            "bank_opening": "20,000.50",
        },
    )
    assert r.status_code == 201, r.text
    me = client.get("/api/v1/me").json()
    assert me["email"] == "new.owner@example.com" and me["role"] == "Owner"
    assert me["company"]["name"] == "Sita Traders" and me["company"]["pan"] == "123456789"
    summary = client.get("/api/v1/reports/summary").json()
    assert float(summary["cash_in_hand"]) == 5000 and float(summary["bank"]) == 20000.5
    assert summary["checks"]["journal_balanced"] is True
    # The ticket is spent: the same browser can't make a second company with it.
    again = client.post("/api/v1/auth/google/onboard", json={"company": "Again", "name": "Sita Sharma"})
    assert again.status_code in {401, 409}


def test_onboarding_needs_a_google_ticket(client, configured):
    client.post("/api/v1/auth/logout")
    r = client.post("/api/v1/auth/google/onboard", json={"company": "Sneaky", "name": "Some One"})
    assert r.status_code == 401
    assert client.get("/api/v1/auth/google/pending").status_code == 404


def test_google_signup_setting_opens_onboarding_when_sign_up_is_closed(client, configured, monkeypatch):
    client.app.state.registration_open = False
    monkeypatch.setattr(settings, "google_signup_enabled", True)
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "invited.later@example.com")
    assert "url=/welcome" in callback(client, state).text


def test_phone_app_onboarding_is_bound_to_its_verifier(client, configured):
    client.post("/api/v1/auth/logout")
    verifier = "w" * 64
    state, nonce = start(client, client="mobile", challenge=google.challenge_of(verifier))
    google_claims(configured, nonce, "phone.owner@example.com")
    r = callback(client, state)
    assert r.headers["location"].startswith("hisaab://google?onboard=")
    ticket = parse_qs(urlsplit(r.headers["location"]).query)["onboard"][0]
    body = {"company": "Phone Shop", "name": "Ram Thapa", "ticket": ticket}
    mobile = {"X-Hisaab-Client": "mobile"}
    assert (
        client.post("/api/v1/auth/google/onboard", json={**body, "verifier": "z" * 64}, headers=mobile).status_code
        == 401
    )
    r = client.post("/api/v1/auth/google/onboard", json={**body, "verifier": verifier}, headers=mobile)
    assert r.status_code == 201 and r.json()["session_token"]


def test_new_email_refused_when_sign_up_is_closed(client, configured):
    client.app.state.registration_open = False
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "stranger@example.com")
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"] == "/login?google=no_account"
    assert client.get("/api/v1/me").status_code == 401


@pytest.mark.parametrize(
    "change",
    [{"email_verified": False}, {"aud": "someone-else"}, {"iss": "https://evil.example"}, {"nonce": "wrong"}],
)
def test_bad_claims_are_refused(client, configured, change):
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "new.owner@example.com", **change)
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"].startswith("/login?google=")
    assert client.get("/api/v1/me").status_code == 401


def test_wrong_state_is_refused(client, configured):
    client.post("/api/v1/auth/logout")
    start(client)
    r = callback(client, "not-the-state")
    assert r.headers["location"] == "/login?google=expired"


def test_phone_app_swaps_code_with_its_verifier(client, configured):
    email = client.get("/api/v1/me").json()["email"]
    client.post("/api/v1/auth/logout")
    verifier = "v" * 64
    state, nonce = start(client, client="mobile", challenge=google.challenge_of(verifier))
    google_claims(configured, nonce, email)
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"].startswith("hisaab://google?code=")
    code = parse_qs(urlsplit(r.headers["location"]).query)["code"][0]
    mobile = {"X-Hisaab-Client": "mobile"}
    assert (
        client.post(
            "/api/v1/auth/google/exchange", json={"code": code, "verifier": "x" * 64}, headers=mobile
        ).status_code
        == 401
    )
    r = client.post("/api/v1/auth/google/exchange", json={"code": code, "verifier": verifier}, headers=mobile)
    assert r.status_code == 200 and r.json()["session_token"]


def test_trial_signup_follows_google_sign_up_when_registration_is_closed(client, configured, monkeypatch):
    client.app.state.registration_open = False
    assert client.get("/api/v1/auth/options").json()["trial_signup"] is False
    monkeypatch.setattr(settings, "google_signup_enabled", True)
    assert client.get("/api/v1/auth/options").json()["trial_signup"] is True
    monkeypatch.setattr(settings, "google_client_secret", "")
    assert client.get("/api/v1/auth/options").json()["trial_signup"] is False
