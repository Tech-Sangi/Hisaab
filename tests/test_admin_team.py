"""Super admins managing the admin team: invitations with a required authenticator, removing an admin,
resetting a lost authenticator. Who may do each, that it is checked on the server, and that it is recorded."""

import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from api import billing, models as m, totp
from api.admin import grant_superadmin
from billing_helpers import PASSWORD, current_code, db_of, expire, make_admin, other_company, step_up, tenant_id

NEW_PASSWORD = "Invitee-password-2027!"


@pytest.fixture
def lead(client):
    """The fixture's Owner: a super admin with an authenticator, past the gate. Has recovery codes to spare,
    since each authenticator code is accepted only once."""
    secret, codes = make_admin(client)
    step_up(client, secret)
    return {"client": client, "secret": secret, "codes": list(codes)}


def fresh(lead):
    return lead["codes"].pop()


def invite(lead, email="asha@test.np", name="Asha Gurung", **extra):
    body = {"email": email, "name": name, "reason": "Joins the payments desk", "code": fresh(lead), **extra}
    return lead["client"].post("/api/v1/admin/team/invites", json=body)


def link_token(client, to):
    message = next(x for x in reversed(client.app.state.outbox) if x["To"] == to)
    found = re.search(r"/admin-invite#token=([A-Za-z0-9_\-]+)", message.get_content())
    assert found, message.get_content()
    return found.group(1)


def accept(client, token, password=NEW_PASSWORD):
    """The invitee's browser, not signed in: check the link, scan a key, enter a code and a password."""
    guest = TestClient(client.app)
    assert guest.post("/api/v1/admin-invite/check", json={"token": token}).status_code == 200
    setup = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()
    r = guest.post(
        "/api/v1/admin-invite/accept",
        json={"token": token, "code": current_code(setup["secret"]), "password": password},
    )
    return r, setup["secret"]


def actions(client):
    with db_of(client)() as db:
        return [a for a in db.scalars(select(m.PlatformAudit.action).order_by(m.PlatformAudit.created_at)).all()]


def sign_in(client, email, password):
    browser = TestClient(client.app)
    assert browser.post("/api/v1/auth/login", json={"email": email, "password": password}).status_code == 200
    return browser


# ---- Onboarding ------------------------------------------------------------------------------------------------


def test_a_new_person_joins_with_their_own_sign_in_and_an_authenticator(lead):
    client = lead["client"]
    r = invite(lead)
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending" and "token" not in r.text
    token = link_token(client, "asha@test.np")
    with db_of(client)() as db:
        row = db.scalar(select(m.PlatformAdminInvite))
        assert row.token_hash != token and len(row.token_hash) == 64  # only the hash is kept
        assert db.scalar(select(m.User).where(m.User.email == "asha@test.np")) is None  # nothing exists yet

    guest = TestClient(client.app)
    check = guest.post("/api/v1/admin-invite/check", json={"token": token}).json()
    assert check == {**check, "email": "asha@test.np", "name": "Asha Gurung", "has_account": False}
    assert (
        guest.post(
            "/api/v1/admin-invite/accept", json={"token": token, "code": "123456", "password": NEW_PASSWORD}
        ).status_code
        == 409
    )  # the authenticator comes first
    done, secret = accept(client, token)
    assert done.status_code == 200, done.text
    assert done.json()["new_account"] is True and len(done.json()["recovery_codes"]) == 10

    with db_of(client)() as db:
        user = db.scalar(select(m.User).where(m.User.email == "asha@test.np"))
        admin = db.get(m.PlatformAdmin, user.id)
        assert admin.active and admin.require_two_factor and admin.totp_secret
        assert db.get(m.Tenant, user.tenant_id).name == "Asha Gurung (Hisaab admin)"
    # The link works once.
    assert guest.post("/api/v1/admin-invite/check", json={"token": token}).status_code == 400

    # Signing in is not enough: the panel wants a code from the authenticator they just set up.
    asha = sign_in(client, "asha@test.np", NEW_PASSWORD)
    session = asha.get("/api/v1/admin/session").json()
    assert session["verified"] is False and session["two_factor"] is True and session["two_factor_required"]
    assert asha.get("/api/v1/admin/overview").status_code == 403
    step_up(asha, secret, offset=1)
    assert asha.get("/api/v1/admin/overview").status_code == 200
    # They can't drop the authenticator later.
    off = asha.post("/api/v1/admin/two-factor/off", json={"code": totp.recovery_codes(1)[0]})
    assert off.status_code == 409

    assert {"team.invited", "team.invite_key_issued", "team.invite_accepted"} <= set(actions(client))
    inbox = [x["To"] for x in client.app.state.outbox]
    assert "owner@test.np" in inbox  # the inviter hears that they joined


def test_someone_with_a_hisaab_account_proves_it_with_their_password(lead):
    client = lead["client"]
    other_company(client, "shop@test.np", "Bhaktapur Hardware")
    assert invite(lead, "shop@test.np", "Ram Shrestha").status_code == 201
    token = link_token(client, "shop@test.np")
    guest = TestClient(client.app)
    assert guest.post("/api/v1/admin-invite/check", json={"token": token}).json()["has_account"] is True
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    wrong = guest.post(
        "/api/v1/admin-invite/accept",
        json={"token": token, "code": current_code(secret), "password": "not-their-password"},
    )
    assert wrong.status_code == 422 and "password" in wrong.json()["detail"]
    assert "team.invite_accept_failed" in actions(client)
    right = guest.post(
        "/api/v1/admin-invite/accept", json={"token": token, "code": current_code(secret, 1), "password": PASSWORD}
    )
    assert right.status_code == 200, right.text
    assert right.json()["new_account"] is False
    with db_of(client)() as db:
        user = db.scalar(select(m.User).where(m.User.email == "shop@test.np"))
        assert db.get(m.PlatformAdmin, user.id).active
        assert user.role == "Owner"  # their company role is untouched


def test_wrong_codes_stop_after_five_tries(lead):
    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")
    guest = TestClient(client.app)
    guest.post("/api/v1/admin-invite/authenticator", json={"token": token})
    body = {"token": token, "code": "000000", "password": NEW_PASSWORD}
    codes = [guest.post("/api/v1/admin-invite/accept", json=body).status_code for _ in range(6)]
    assert codes[:5] == [422] * 5 and codes[5] == 429


def test_cancelled_expired_and_unknown_links_do_nothing(lead):
    client = lead["client"]
    first = invite(lead).json()
    token = link_token(client, "asha@test.np")
    assert invite(lead).status_code == 409  # one waiting invitation per address
    r = client.post(f"/api/v1/admin/team/invites/{first['id']}/cancel", json={"reason": "Wrong address"})
    assert r.status_code == 200
    guest = TestClient(client.app)
    assert guest.post("/api/v1/admin-invite/check", json={"token": token}).status_code == 400
    assert guest.post("/api/v1/admin-invite/check", json={"token": "x" * 43}).status_code == 400

    invite(lead)
    token = link_token(client, "asha@test.np")
    with db_of(client).begin() as db:
        row = db.scalar(select(m.PlatformAdminInvite).where(m.PlatformAdminInvite.status == "pending"))
        row.expires_at = billing.now() - timedelta(minutes=1)
    assert guest.post("/api/v1/admin-invite/check", json={"token": token}).status_code == 400
    listed = client.get("/api/v1/admin/team").json()["invites"]
    assert [i["status"] for i in listed] == ["expired"]
    assert invite(lead).status_code == 201  # an expired one doesn't block a new invitation
    assert "team.invite_cancelled" in actions(client)


# ---- Who may change the team -----------------------------------------------------------------------------------


def test_changing_the_team_needs_your_own_authenticator_and_a_fresh_code(client):
    with db_of(client).begin() as db:
        grant_superadmin(db, "owner@test.np", "test", two_factor=False)
    assert client.get("/api/v1/admin/team").json()["you_can_manage"] is False
    body = {"email": "asha@test.np", "name": "Asha Gurung", "reason": "Joins the payments desk", "code": "123456"}
    r = client.post("/api/v1/admin/team/invites", json=body)
    assert r.status_code == 403 and "authenticator" in r.json()["detail"]


def test_a_wrong_code_invites_nobody(lead):
    client = lead["client"]
    body = {"email": "asha@test.np", "name": "Asha Gurung", "reason": "Joins the payments desk", "code": "000000"}
    assert client.post("/api/v1/admin/team/invites", json=body).status_code == 422
    with db_of(client)() as db:
        assert db.scalar(select(m.PlatformAdminInvite)) is None
    assert not client.app.state.outbox
    assert "admin.step_up_failed" in actions(client)


def test_people_outside_the_team_cannot_see_or_change_it(lead):
    client = lead["client"]
    shop = other_company(client, "shop@test.np", "Bhaktapur Hardware")
    assert shop.get("/api/v1/admin/team").status_code == 404
    body = {"email": "x@test.np", "name": "Some One", "reason": "Let me in please", "code": "123456"}
    assert shop.post("/api/v1/admin/team/invites", json=body).status_code == 404
    assert TestClient(client.app).get("/api/v1/admin/team").status_code == 404


def test_an_existing_admin_cannot_be_invited_again(lead):
    r = invite(lead, "owner@test.np", "Owner")
    assert r.status_code == 409


# ---- Removing and resetting ------------------------------------------------------------------------------------


@pytest.fixture
def pair(lead):
    """The lead plus a second admin, Asha, who joined by invitation and is past the gate."""
    client = lead["client"]
    invite(lead)
    done, secret = accept(client, link_token(client, "asha@test.np"))
    asha = sign_in(client, "asha@test.np", NEW_PASSWORD)
    step_up(asha, secret, offset=1)
    with db_of(client)() as db:
        asha_id = db.scalar(select(m.User.id).where(m.User.email == "asha@test.np"))
    return {**lead, "asha": asha, "asha_id": asha_id, "asha_codes": done.json()["recovery_codes"]}


def test_removing_an_admin_closes_the_panel_to_them_at_once(pair):
    client, asha = pair["client"], pair["asha"]
    me = client.get("/api/v1/me").json()["id"]
    body = lambda: {"reason": "Left the company", "code": fresh(pair)}  # noqa: E731
    assert client.post(f"/api/v1/admin/team/{me}/remove", json=body()).status_code == 409  # not yourself
    r = client.post(f"/api/v1/admin/team/{pair['asha_id']}/remove", json=body())
    assert r.status_code == 200, r.text
    assert asha.get("/api/v1/admin/overview").status_code == 404
    assert asha.get("/api/v1/me").status_code == 200  # their own sign-in still works
    team = client.get("/api/v1/admin/team").json()
    assert next(a for a in team["admins"] if a["id"] == pair["asha_id"])["active"] is False
    assert "team.removed" in actions(client)
    assert any(x["To"] == "asha@test.np" and "removed" in x["Subject"] for x in client.app.state.outbox)
    # Removing needs a code; a removed admin can be invited back, with a new authenticator.
    assert client.post(f"/api/v1/admin/team/{pair['asha_id']}/remove", json=body()).status_code == 404
    assert invite(pair).status_code == 201


def test_a_reset_authenticator_must_be_set_up_again_before_anything_else(pair):
    client, asha = pair["client"], pair["asha"]
    r = client.post(
        f"/api/v1/admin/team/{pair['asha_id']}/reset-two-factor",
        json={"reason": "Lost her phone", "code": fresh(pair)},
    )
    assert r.status_code == 200, r.text
    session = asha.get("/api/v1/admin/session").json()
    assert session["verified"] is False and session["must_set_up_two_factor"] is True
    assert asha.get("/api/v1/admin/overview").status_code == 403
    assert asha.post("/api/v1/admin/step-up", json={"code": pair["asha_codes"][0]}).status_code == 409  # old codes dead
    secret = asha.post("/api/v1/admin/two-factor/new").json()["secret"]
    on = asha.post("/api/v1/admin/two-factor/on", json={"secret": secret, "code": current_code(secret)})
    assert on.status_code == 200
    assert asha.get("/api/v1/admin/overview").status_code == 200
    assert "team.two_factor_reset" in actions(client)


def test_a_command_line_admin_keeps_the_optional_authenticator(client):
    """Admins granted from the server's command line before this change are not locked out."""
    with db_of(client).begin() as db:
        grant_superadmin(db, "owner@test.np", "test", two_factor=False)
    session = client.get("/api/v1/admin/session").json()
    assert session["verified"] is True and session["must_set_up_two_factor"] is False
    assert client.get("/api/v1/admin/overview").status_code == 200


# ---- Boundaries with a company's own roles ---------------------------------------------------------------------


def test_a_company_owner_cannot_set_an_admins_password(client):
    """An admin who is staff in a client's company: the Owner must not be able to take over their sign-in
    (and with it the admin panel) by setting a new password. Switching them off there still works."""
    staff = {"name": "Sita Rai", "email": "sita@test.np", "password": PASSWORD, "role": "Sales"}
    member = client.post("/api/v1/users", json=staff).json()
    with db_of(client).begin() as db:
        grant_superadmin(db, "sita@test.np", "test", two_factor=False)
    r = client.post(f"/api/v1/users/{member['id']}/password", json={"password": "Owner-chosen-2027!"})
    assert r.status_code == 409
    sign_in(client, "sita@test.np", PASSWORD)  # unchanged
    with db_of(client).begin() as db:
        from api.admin import revoke_superadmin

        revoke_superadmin(db, "sita@test.np")
    r = client.post(f"/api/v1/users/{member['id']}/password", json={"password": "Owner-chosen-2027!"})
    assert r.status_code == 200  # an ordinary staff member again


def test_the_panel_does_not_depend_on_the_admins_own_company_plan(pair):
    """A new admin's own workspace starts a trial; when it ends, the panel must still work."""
    client, asha = pair["client"], pair["asha"]
    expire(client, tenant_id(asha))
    assert asha.get("/api/v1/me").json()["plan"]["read_only"] is True
    assert asha.get("/api/v1/admin/overview").status_code == 200
    r = asha.post(
        f"/api/v1/admin/team/{client.get('/api/v1/me').json()['id']}/reset-two-factor",
        json={"reason": "Checking a read-only admin", "code": pair["asha_codes"][1]},
    )
    assert r.status_code == 200, r.text


def test_a_wrong_password_for_a_google_only_account_explains_what_to_do(lead):
    client = lead["client"]
    other_company(client, "shop@test.np", "Bhaktapur Hardware")
    invite(lead, "shop@test.np", "Ram Shrestha")
    token = link_token(client, "shop@test.np")
    guest = TestClient(client.app)
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    r = guest.post("/api/v1/admin-invite/accept", json={"token": token, "code": current_code(secret), "password": "x"})
    assert r.status_code == 422 and "Forgot password" in r.json()["detail"]
