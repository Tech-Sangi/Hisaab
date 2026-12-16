"""The mobile app: Bearer-token sessions, account deletion and the change counter."""

MOBILE = {"X-Hisaab-Client": "mobile"}
OWNER = {"email": "owner@test.np", "password": "Test-password-2026!"}


def mobile_login(client, creds=OWNER):
    client.cookies.clear()
    r = client.post("/api/v1/auth/login", json=creds, headers=MOBILE)
    assert r.status_code == 200, r.text
    assert "hisaab_session" not in r.cookies  # the app keeps the token itself
    token = r.json()["session_token"]
    return {"Authorization": f"Bearer {token}"}


def test_browser_login_gets_no_token_in_body(client):
    client.cookies.clear()
    r = client.post("/api/v1/auth/login", json=OWNER)
    assert r.status_code == 200
    assert "session_token" not in r.json()
    assert r.cookies.get("hisaab_session")


def test_bearer_token_signs_in_and_out(client):
    auth = mobile_login(client)
    assert client.get("/api/v1/me", headers=auth).json()["email"] == "owner@test.np"
    assert client.post("/api/v1/auth/logout", headers=auth).status_code == 200
    assert client.get("/api/v1/me", headers=auth).status_code == 401


def test_bearer_writes_skip_the_cookie_origin_check(client):
    auth = mobile_login(client)
    r = client.post(
        "/api/v1/contacts",
        json={"name": "Phone Customer", "kind": "customer"},
        headers={**auth, "Origin": "http://localhost:8081"},
    )
    assert r.status_code == 201, r.text
    # A browser cookie from another site is still refused.
    client.post("/api/v1/auth/login", json=OWNER)
    r = client.post(
        "/api/v1/contacts", json={"name": "Other", "kind": "customer"}, headers={"Origin": "https://evil.example"}
    )
    assert r.status_code == 403


def test_mobile_registration_returns_token(client):
    client.cookies.clear()
    r = client.post(
        "/api/v1/auth/register",
        json={"company": "Phone Traders", "name": "Sita", "email": "sita@phone.np", "password": "Phone-password-2026!"},
        headers=MOBILE,
    )
    assert r.status_code == 201, r.text
    token = r.json()["session_token"]
    me = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["company"]["name"] == "Phone Traders"


def test_change_counter_moves_with_every_write(client, trading):
    auth = mobile_login(client)
    before = client.get("/api/v1/changes", headers=auth).json()["version"]
    r = client.post("/api/v1/contacts", json={"name": "Web Customer", "kind": "customer"}, headers=auth)
    assert r.status_code == 201
    after = client.get("/api/v1/changes", headers=auth).json()["version"]
    assert after > before
    # Reading changes nothing.
    client.get("/api/v1/contacts", headers=auth)
    assert client.get("/api/v1/changes", headers=auth).json()["version"] == after


def test_change_counter_is_per_company(client):
    auth = mobile_login(client)
    client.cookies.clear()
    r = client.post(
        "/api/v1/auth/register",
        json={"company": "Second Co", "name": "Hari", "email": "hari@second.np", "password": "Second-password-2026!"},
        headers=MOBILE,
    )
    other = {"Authorization": f"Bearer {r.json()['session_token']}"}
    before = client.get("/api/v1/changes", headers=other).json()["version"]
    client.post("/api/v1/contacts", json={"name": "Only Mine", "kind": "customer"}, headers=auth)
    assert client.get("/api/v1/changes", headers=other).json()["version"] == before


def test_delete_account_needs_password_and_frees_email(client):
    client.cookies.clear()
    r = client.post(
        "/api/v1/auth/register",
        json={"company": "Solo Shop", "name": "Ram", "email": "ram@solo.np", "password": "Solo-password-2026!"},
        headers=MOBILE,
    )
    auth = {"Authorization": f"Bearer {r.json()['session_token']}"}
    assert client.post("/api/v1/me/delete", json={"password": "wrong-password-123"}, headers=auth).status_code == 400
    r = client.post("/api/v1/me/delete", json={"password": "Solo-password-2026!"}, headers=auth)
    assert r.status_code == 200, r.text
    assert r.json() == {"deleted": True, "company_closed": True}
    assert client.get("/api/v1/me", headers=auth).status_code == 401
    assert (
        client.post("/api/v1/auth/login", json={"email": "ram@solo.np", "password": "Solo-password-2026!"}).status_code
        == 401
    )
    # The address can be used again.
    r = client.post(
        "/api/v1/auth/register",
        json={"company": "Solo Shop Again", "name": "Ram", "email": "ram@solo.np", "password": "Solo-password-2026!"},
        headers=MOBILE,
    )
    assert r.status_code == 201, r.text


def test_last_owner_with_team_must_hand_over_first(client):
    auth = mobile_login(client)
    r = client.post(
        "/api/v1/users",
        json={
            "name": "Counter Staff",
            "email": "counter@test.np",
            "password": "Counter-password-2026!",
            "role": "Sales",
        },
        headers=auth,
    )
    assert r.status_code == 201, r.text
    r = client.post("/api/v1/me/delete", json={"password": OWNER["password"]}, headers=auth)
    assert r.status_code == 409
    # Staff can delete their own account; the Owner's team remains.
    staff = mobile_login(client, {"email": "counter@test.np", "password": "Counter-password-2026!"})
    r = client.post("/api/v1/me/delete", json={"password": "Counter-password-2026!"}, headers=staff)
    assert r.status_code == 200 and r.json()["company_closed"] is False
    names = [x["name"] for x in client.get("/api/v1/users", headers=auth).json()]
    assert "Deleted user" in names and "Counter Staff" not in names
