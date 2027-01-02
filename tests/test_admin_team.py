"""Super admins managing the admin team: invitations with a required authenticator, removing an admin,
resetting a lost authenticator. Who may do each, that it is checked on the server, and that it is recorded."""

import hashlib
import os
import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from api import billing, models as m, totp
from api.admin import grant_superadmin, revoke_superadmin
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
    """A new invitee's browser, not signed in: check the link, scan a key, enter a code, choose a password."""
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


def accept_as(browser, token, offset=0):
    """An invitee who already has an account, in a browser of theirs."""
    setup = browser.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()
    return browser.post(
        "/api/v1/admin-invite/accept", json={"token": token, "code": current_code(setup["secret"], offset)}
    )


def test_someone_with_a_hisaab_account_accepts_from_their_own_signed_in_browser(lead):
    """The invite link is never a second place to try an existing account's password: they sign in the
    normal way (bot check, lockouts, or Google) and accept from that browser."""
    client = lead["client"]
    other_company(client, "shop@test.np", "Bhaktapur Hardware")
    assert invite(lead, "shop@test.np", "Ram Shrestha").status_code == 201
    token = link_token(client, "shop@test.np")

    guest = TestClient(client.app)
    check = guest.post("/api/v1/admin-invite/check", json={"token": token}).json()
    assert check["has_account"] is True and check["signed_in_as_invitee"] is False
    # Not signed in: refused before any code or password is looked at, and nothing is counted against the link.
    refused = accept_as(guest, token)
    assert refused.status_code == 403 and "shop@test.np" in refused.json()["detail"]
    # A password in the body changes nothing.
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    body = {"token": token, "code": current_code(secret), "password": PASSWORD}
    assert guest.post("/api/v1/admin-invite/accept", json=body).status_code == 403
    assert "team.invite_accept_failed" not in actions(client)

    ram = sign_in(client, "shop@test.np", PASSWORD)
    assert ram.post("/api/v1/admin-invite/check", json={"token": token}).json()["signed_in_as_invitee"] is True
    right = accept_as(ram, token)
    assert right.status_code == 200, right.text
    assert right.json()["new_account"] is False
    with db_of(client)() as db:
        user = db.scalar(select(m.User).where(m.User.email == "shop@test.np"))
        assert db.get(m.PlatformAdmin, user.id).active
        assert user.role == "Owner"  # their company role is untouched
    # Their open session is not let into the panel by accepting: it must pass the gate with the new key.
    session = ram.get("/api/v1/admin/session").json()
    assert session["verified"] is False and session["two_factor_required"]


def test_another_account_or_a_phone_token_cannot_accept_for_an_existing_account(lead):
    client = lead["client"]
    other_company(client, "shop@test.np", "Bhaktapur Hardware")
    other_company(client, "someone@test.np", "Pokhara Traders")
    invite(lead, "shop@test.np", "Ram Shrestha")
    token = link_token(client, "shop@test.np")

    someone = sign_in(client, "someone@test.np", PASSWORD)
    check = someone.post("/api/v1/admin-invite/check", json={"token": token}).json()
    assert check["signed_in_as_someone_else"] is True and check["signed_in_as_invitee"] is False
    assert accept_as(someone, token).status_code == 403
    # The lead is signed in too, and is also the wrong person.
    assert accept_as(lead["client"], token, 1).status_code == 403

    phone = TestClient(client.app)
    r = phone.post(
        "/api/v1/auth/login",
        json={"email": "shop@test.np", "password": PASSWORD},
        headers={"X-Hisaab-Client": "mobile"},
    )
    bearer = {"Authorization": f"Bearer {r.json()['session_token']}"}
    secret = phone.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    body = {"token": token, "code": current_code(secret)}
    assert phone.post("/api/v1/admin-invite/accept", json=body, headers=bearer).status_code == 403
    with db_of(client)() as db:
        assert db.scalar(select(m.PlatformAdminInvite.status)) == "pending"
        assert db.scalar(select(func.count()).select_from(m.PlatformAdmin)) == 1


def test_a_new_account_passes_the_same_bot_check_as_registering(lead):
    from test_bot_protection import SECRET, solve

    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")
    client.app.state.challenge.update(enabled=True, secret=SECRET)
    guest = TestClient(client.app)
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    body = {"token": token, "code": current_code(secret), "password": NEW_PASSWORD}
    assert guest.post("/api/v1/admin-invite/accept", json=body).status_code == 428
    assert "team.invite_accept_failed" not in actions(client)  # no proof, no code checked
    c = guest.get("/api/v1/auth/challenge").json()
    proof = {"X-Hisaab-Proof": solve(c["challenge"], c["bits"])}
    r = guest.post("/api/v1/admin-invite/accept", json=body, headers=proof)
    assert r.status_code == 200, r.text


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
    # Every session of hers ended: a stolen cookie can't set up the new authenticator.
    assert asha.get("/api/v1/me").status_code == 401
    assert asha.post("/api/v1/admin/two-factor/new").status_code == 404
    asha = sign_in(client, "asha@test.np", NEW_PASSWORD)  # she signs in again with her password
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


def test_a_google_only_account_accepts_after_signing_in_with_google(lead):
    """No password is ever asked of an existing account here, so an account without one (Google only) is
    not stuck: any sign-in session for that account works, however it was made."""
    from api.security import new_session

    client = lead["client"]
    other_company(client, "shop@test.np", "Bhaktapur Hardware")
    invite(lead, "shop@test.np", "Ram Shrestha")
    token = link_token(client, "shop@test.np")
    with db_of(client).begin() as db:
        user = db.scalar(select(m.User).where(m.User.email == "shop@test.np"))
        user.password_hash = ""  # as an account made through Google has none
        cookie = new_session(db, user, 1)
    browser = TestClient(client.app, cookies={"hisaab_session": cookie})
    assert accept_as(browser, token).status_code == 200


# ---- Gaps closed in review: expiry, departed inviters, limits, races ------------------------------------------

PG = pytest.mark.skipif(not os.getenv("HISAAB_TEST_DATABASE_URL"), reason="PostgreSQL-only concurrency test")


def test_a_lapsed_invitation_drops_its_authenticator_key(lead):
    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")
    TestClient(client.app).post("/api/v1/admin-invite/authenticator", json={"token": token})
    with db_of(client).begin() as db:
        row = db.scalar(select(m.PlatformAdminInvite))
        assert row.pending_secret is not None
        row.expires_at = billing.now() - timedelta(minutes=1)
    assert TestClient(client.app).post("/api/v1/admin-invite/check", json={"token": token}).status_code == 400
    with db_of(client)() as db:
        row = db.scalar(select(m.PlatformAdminInvite))
        assert row.status == "expired" and row.pending_secret is None


def test_invitations_from_a_removed_admin_stop_working(pair):
    client, asha = pair["client"], pair["asha"]
    r = asha.post(
        "/api/v1/admin/team/invites",
        json={"email": "hari@test.np", "name": "Hari KC", "reason": "Joins the desk", "code": pair["asha_codes"][1]},
    )
    assert r.status_code == 201, r.text
    token = link_token(client, "hari@test.np")
    removed = client.post(
        f"/api/v1/admin/team/{pair['asha_id']}/remove", json={"reason": "Left the company", "code": fresh(pair)}
    )
    assert removed.status_code == 200
    assert removed_invites(client) == ["cancelled"]
    assert TestClient(client.app).post("/api/v1/admin-invite/check", json={"token": token}).status_code == 400


def removed_invites(client):
    with db_of(client)() as db:
        return [
            r.status
            for r in db.scalars(select(m.PlatformAdminInvite).where(m.PlatformAdminInvite.email == "hari@test.np"))
        ]


def test_an_invitation_whose_sender_left_by_command_line_stops_working(lead):
    """Even if the sender was revoked outside the panel, where their invitations aren't cancelled."""
    client = lead["client"]
    other_company(client, "ram@test.np", "Ram Stores")
    make_admin(client, "ram@test.np")
    with db_of(client).begin() as db:
        ram = db.scalar(select(m.User).where(m.User.email == "ram@test.np"))
        db.add(
            m.PlatformAdminInvite(
                token_hash=hashlib.sha256(b"t" * 43).hexdigest(),
                email="hari@test.np",
                name="Hari KC",
                invited_by=ram.id,
                status="pending",
                expires_at=billing.now() + timedelta(hours=1),
            )
        )
    guest = TestClient(client.app)
    assert guest.post("/api/v1/admin-invite/check", json={"token": "t" * 43}).status_code == 200
    with db_of(client).begin() as db:
        revoke_superadmin(db, "ram@test.np")
    assert guest.post("/api/v1/admin-invite/check", json={"token": "t" * 43}).status_code == 400


def test_one_waiting_invitation_per_address_is_enforced_by_the_database(lead):
    client = lead["client"]
    invite(lead)
    with db_of(client)() as db:
        first = db.scalar(select(m.PlatformAdminInvite))
        db.add(
            m.PlatformAdminInvite(
                token_hash="0" * 64,
                email=first.email,
                name="Duplicate",
                invited_by=first.invited_by,
                status="pending",
                expires_at=first.expires_at,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    with db_of(client).begin() as db:
        db.scalar(select(m.PlatformAdminInvite)).status = "cancelled"
    assert invite(lead).status_code == 201  # a cancelled one no longer counts


def test_a_link_allows_twenty_wrong_tries_a_day_at_most(lead):
    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")
    guest = TestClient(client.app)
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    with db_of(client)() as db:
        invite_id = db.scalar(select(m.PlatformAdminInvite.id))
    body = {"token": token, "code": "000000", "password": NEW_PASSWORD}
    limits = client.app.state.limits
    for _ in range(4):  # four 15-minute windows of five wrong codes
        assert [guest.post("/api/v1/admin-invite/accept", json=body).status_code for _ in range(5)] == [422] * 5
        limits["invite_attempt"].clear(invite_id)
        limits["invite_token"].clear("testclient")
    right = {**body, "code": current_code(secret)}
    assert guest.post("/api/v1/admin-invite/accept", json=right).status_code == 429


def test_an_account_created_mid_acceptance_leaves_the_link_usable(lead, monkeypatch):
    """The invitation is claimed before the account is made; if making it fails, the claim rolls back."""
    from api.admin import CompanyExists
    from api.routes import admin_team

    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")

    def taken(*_a, **_k):
        raise CompanyExists("taken")

    monkeypatch.setattr(admin_team, "create_company", taken)
    r, _ = accept(client, token)
    assert r.status_code == 409
    with db_of(client)() as db:
        assert db.scalar(select(m.PlatformAdminInvite.status)) == "pending"
        assert db.scalar(select(m.User).where(m.User.email == "asha@test.np")) is None
    monkeypatch.undo()
    assert accept(client, token)[0].status_code == 200


def own(browser):
    """A separate client with the same signed-in cookie, so parallel requests don't share one connection."""
    return TestClient(browser.app, cookies=dict(browser.cookies))


def in_parallel(*calls):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    start = Barrier(len(calls))

    def run(call):
        start.wait()
        return call()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(run, calls))


@PG
def test_two_admins_removing_each_other_at_once_leave_one_on_the_team(pair):
    client, asha = pair["client"], pair["asha"]
    me = client.get("/api/v1/me").json()["id"]
    results = in_parallel(
        lambda: (
            own(client)
            .post(f"/api/v1/admin/team/{pair['asha_id']}/remove", json={"reason": "Race check", "code": fresh(pair)})
            .status_code
        ),
        lambda: (
            own(asha)
            .post(f"/api/v1/admin/team/{me}/remove", json={"reason": "Race check", "code": pair["asha_codes"][2]})
            .status_code
        ),
    )
    assert sorted(results) == [200, 404], results
    with db_of(client)() as db:
        assert db.scalar(select(func.count()).where(m.PlatformAdmin.active.is_(True))) == 1


@PG
def test_one_link_accepted_twice_at_once_makes_one_admin(lead):
    client = lead["client"]
    invite(lead)
    token = link_token(client, "asha@test.np")
    guest = TestClient(client.app)
    secret = guest.post("/api/v1/admin-invite/authenticator", json={"token": token}).json()["secret"]
    body = {"token": token, "code": current_code(secret), "password": NEW_PASSWORD}
    results = in_parallel(
        *[lambda: TestClient(client.app).post("/api/v1/admin-invite/accept", json=body).status_code] * 3
    )
    assert sorted(results) == [200, 400, 400], results
    with db_of(client)() as db:
        assert db.scalar(select(func.count()).select_from(m.User).where(m.User.email == "asha@test.np")) == 1


@PG
def test_the_same_person_invited_three_times_at_once_gets_one_link(lead):
    client = lead["client"]
    codes = [fresh(lead) for _ in range(3)]
    body = {"email": "asha@test.np", "name": "Asha Gurung", "reason": "Joins the payments desk"}
    results = in_parallel(
        *[
            (lambda c: lambda: own(client).post("/api/v1/admin/team/invites", json={**body, "code": c}).status_code)(c)
            for c in codes
        ]
    )
    assert sorted(results) == [201, 409, 409], results


def test_a_refused_invitation_does_not_spend_the_code(lead):
    client = lead["client"]
    code = fresh(lead)
    body = {"email": "owner@test.np", "name": "Owner", "reason": "Already on the team", "code": code}
    assert client.post("/api/v1/admin/team/invites", json=body).status_code == 409
    r = client.post("/api/v1/admin/team/invites", json={**body, "email": "asha@test.np", "name": "Asha Gurung"})
    assert r.status_code == 201, r.text  # the same recovery code still works once


def test_cancelling_and_expiring_never_overwrite_an_accepted_invitation(pair):
    """What a removal or listing racing with an acceptance would do: the accepted status must stand."""
    from api.routes.admin_team import cancel_invites_from, expire_invites

    client = pair["client"]
    with db_of(client).begin() as db:
        row = db.scalar(select(m.PlatformAdminInvite))
        assert row.status == "accepted"
        row.expires_at = billing.now() - timedelta(minutes=1)
        lead_id = row.invited_by
    with db_of(client).begin() as db:
        assert cancel_invites_from(db, lead_id) == []
        expire_invites(db)
    with db_of(client)() as db:
        assert db.scalar(select(m.PlatformAdminInvite.status)) == "accepted"


def test_a_command_line_reset_signs_the_admin_out_everywhere(client):
    make_admin(client)
    assert client.get("/api/v1/me").status_code == 200
    with db_of(client).begin() as db:
        grant_superadmin(db, "owner@test.np", reset=True, two_factor=False)
    assert client.get("/api/v1/me").status_code == 401
