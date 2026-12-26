"""Every account event sends one plain, specific email, and no email ever contains a password."""

from fastapi.testclient import TestClient

from api import emails, mailer
from api.config import settings
from tests.signup import register

OWNER_PASSWORD = "Test-password-2026!"
STAFF_PASSWORD = "Staff-password-2026!"
NEW_PASSWORD = "Brand-new-password-2026!"
ALL_PASSWORDS = (OWNER_PASSWORD, STAFF_PASSWORD, NEW_PASSWORD, "Solo-password-2026!")


def outbox(client):
    return client.app.state.outbox


def text(message):
    return message.get_content()


def assert_no_password(client):
    for message in outbox(client):
        assert not any(p in text(message) or p in message["Subject"] for p in ALL_PASSWORDS), message["Subject"]


def add_member(client, role="Sales", email="sita@test.np"):
    r = client.post(
        "/api/v1/users", json={"name": "Sita Rai", "email": email, "password": STAFF_PASSWORD, "role": role}
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_new_team_member_is_told_who_added_them_and_how_to_sign_in(client):
    add_member(client, role="Accountant")
    [message] = outbox(client)
    assert message["To"] == "sita@test.np"
    assert message["Subject"] == "You've been added to Test Traders on Hisaab"
    body = text(message)
    assert "Owner added you to Test Traders on Hisaab, as Accountant." in body
    assert "sita@test.np" in body and f"{settings.app_url.rstrip('/')}/login" in body
    assert_no_password(client)


def test_owner_reset_tells_the_member_and_never_includes_the_password(client):
    member = add_member(client)
    outbox(client).clear()
    assert client.post(f"/api/v1/users/{member}/password", json={"password": NEW_PASSWORD}).status_code == 200
    [message] = outbox(client)
    assert message["To"] == "sita@test.np" and message["Subject"] == "Owner reset your Hisaab password"
    body = text(message)
    assert "Owner (owner@test.np), an Owner of Test Traders" in body and "Nepal time" in body
    assert_no_password(client)


def test_changing_your_own_password_sends_a_notice_and_a_wrong_one_sends_nothing(client):
    wrong = {"current_password": "not-my-password-1", "new_password": NEW_PASSWORD}
    assert client.post("/api/v1/me/password", json=wrong).status_code == 400
    assert outbox(client) == []

    right = {"current_password": OWNER_PASSWORD, "new_password": NEW_PASSWORD}
    assert client.post("/api/v1/me/password", json=right).status_code == 200
    [message] = outbox(client)
    assert message["To"] == "owner@test.np" and message["Subject"] == "Your Hisaab password was changed"
    body = text(message)
    assert "changed in Settings" in body and "Forgot password" in body
    assert "tell your company's Owner" not in body  # the Owner is the one changing it
    assert_no_password(client)


def test_staff_password_change_says_to_tell_the_owner(client):
    add_member(client)
    staff = TestClient(client.app)
    assert (
        staff.post("/api/v1/auth/login", json={"email": "sita@test.np", "password": STAFF_PASSWORD}).status_code == 200
    )
    outbox(client).clear()
    r = staff.post("/api/v1/me/password", json={"current_password": STAFF_PASSWORD, "new_password": NEW_PASSWORD})
    assert r.status_code == 200, r.text
    [message] = outbox(client)
    assert message["To"] == "sita@test.np" and "tell your company's Owner" in text(message)


def test_new_workspace_gets_a_welcome(client):
    client.cookies.clear()
    r = register(
        client,
        {"company": "Solo Shop", "name": "Ram Bahadur", "email": "ram@solo.np", "password": "Solo-password-2026!"},
    )
    assert r.status_code == 201, r.text
    code, message = outbox(client)
    assert code["To"] == "ram@solo.np" and code["Subject"].endswith("is your Hisaab code")
    assert message["To"] == "ram@solo.np" and message["Subject"] == "Welcome to Hisaab, Ram"
    assert "Your Hisaab workspace for Solo Shop is ready, and you're its Owner." in text(message)
    assert_no_password(client)


def test_deleted_account_hears_at_its_real_address(client):
    add_member(client)
    staff = TestClient(client.app)
    assert (
        staff.post("/api/v1/auth/login", json={"email": "sita@test.np", "password": STAFF_PASSWORD}).status_code == 200
    )
    outbox(client).clear()
    assert staff.post("/api/v1/me/delete", json={"password": STAFF_PASSWORD}).status_code == 200
    [message] = outbox(client)
    # The address is erased by the deletion; the email still goes to the one the person used.
    assert message["To"] == "sita@test.np" and message["Subject"] == "Your Hisaab account was deleted"
    body = text(message)
    assert "Hello Sita Rai" in body and "stay in the books of Test Traders" in body
    assert_no_password(client)


def test_emails_with_an_action_get_a_button_in_the_html_part():
    for email in (
        emails.welcome("Ram", "Solo Shop"),
        emails.added_to_team("Sita", "sita@test.np", "Ram", "Solo Shop", "Sales"),
        emails.password_set_by_owner("Sita", "Ram", "ram@solo.np", "Solo Shop"),
        emails.password_changed_in_settings("Ram", "ram@solo.np", is_owner=True),
    ):
        page = mailer.as_html(email.body, email.button, email.subject)
        assert f">{email.button}</a>" in page and "Copy this link into your browser" in page, email.subject
    deleted = emails.account_deleted("Ram", "ram@solo.np", "Solo Shop")
    assert deleted.button is None and "Copy this link" not in mailer.as_html(deleted.body, None, deleted.subject)
