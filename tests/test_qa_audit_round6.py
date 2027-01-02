"""QA audit, round 6 (31 Dec 2026): what merged since round 5, mainly PR #120 (sign-up code, service
charges, kinds of a product), the billing and super admin work, and backdated stock drafts.

Every test builds its own throwaway company (SQLite file, or a fresh PostgreSQL database when
HISAAB_TEST_DATABASE_URL is set). Tests marked xfail(strict=True) reproduce a bug listed in QA_REPORT.md:
they fail today, and start "passing unexpectedly" (which fails the run) once the bug is fixed, so the
marker gets removed with the fix.
"""

import os
import uuid
from decimal import Decimal as D

import pytest
from fastapi.testclient import TestClient

from tests.conftest import post_doc
from tests.signup import code_for, register
from tests.test_qa_audit import second_company

PASSWORD = "Test-password-2026!"
PG = pytest.mark.skipif(not os.getenv("HISAAB_TEST_DATABASE_URL"), reason="PostgreSQL-only concurrency test")


def make(client, path, body):
    r = client.post(f"/api/v1/{path}", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def sale(t, lines, **extra):
    return {
        "kind": "sale",
        "date": t["date"],
        "warehouse_id": t["warehouse"],
        "contact_id": t["customer"],
        "lines": lines,
        **extra,
    }


def save(client, body):
    return client.post("/api/v1/documents", json=body)


def post_id(client, doc_id):
    return client.post(f"/api/v1/documents/{doc_id}/post", headers={"Idempotency-Key": str(uuid.uuid4())})


def balanced(client, doc):
    lines = doc.get("journal") or doc.get("entries") or []
    debit = sum(D(str(x.get("debit", 0))) for x in lines)
    credit = sum(D(str(x.get("credit", 0))) for x in lines)
    return debit, credit


def trial_balance(client):
    r = client.get("/api/v1/reports/trial-balance")
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- service charges


def test_service_charge_sale_posts_balanced_and_prints_its_name(client, trading):
    doc = post_doc(
        client,
        "sale",
        trading,
        [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}],
        contact_id=trading["customer"],
    )
    assert D(str(doc["total"])) == D("750")
    got = client.get(f"/api/v1/documents/{doc['id']}").json()
    assert got["payload"]["lines"][0]["name"] == "Design fee"
    tb = trial_balance(client)
    assert sum(D(x["debit"]) for x in tb) == sum(D(x["credit"]) for x in tb)


def test_service_charge_is_not_blocked_by_a_product_already_using_its_sku(client, trading):
    """A company that already has its own product with SKU SERVICE-CHARGE, kept in stock (none on hand)."""
    make(client, "products", {"name": "Servicing kit", "sku": "SERVICE-CHARGE", "unit": "piece", "sale_price": "10"})
    r = save(client, sale(trading, [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}]))
    assert r.status_code == 201, r.text
    r = post_id(client, r.json()["id"])
    assert r.status_code == 200, r.text
    stock = client.get("/api/v1/stock").json()
    moved = [x for x in stock if x.get("sku") == "SERVICE-CHARGE" and D(str(x.get("quantity", 0))) != 0]
    assert moved == [], "a typed service charge must not move stock"


def test_service_charge_after_its_item_is_set_to_track_stock(client, trading):
    post_doc(
        client,
        "sale",
        trading,
        [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}],
        contact_id=trading["customer"],
    )
    item = next(x for x in client.get("/api/v1/products").json() if x["sku"] == "SERVICE-CHARGE")
    body = {k: item[k] for k in ("name", "sku", "unit", "sale_price") if k in item} | {"track_stock": True}
    r = client.put(f"/api/v1/products/{item['id']}", json=body)
    # Either the built-in item refuses to become a stock item, or charges keep working without stock.
    if r.status_code == 200:
        r = save(client, sale(trading, [{"charge_name": "Fitting", "quantity": "1", "unit_price": "300"}]))
        assert r.status_code == 201, r.text
        r = post_id(client, r.json()["id"])
        assert r.status_code == 200, r.text


def test_draft_with_service_charge_still_saves_after_its_item_sku_changes(client, trading):
    draft = save(client, sale(trading, [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}]))
    assert draft.status_code == 201, draft.text
    item = next(x for x in client.get("/api/v1/products").json() if x["sku"] == "SERVICE-CHARGE")
    body = {k: item[k] for k in ("name", "unit", "sale_price") if k in item} | {"sku": "SVC", "track_stock": False}
    renamed = client.put(f"/api/v1/products/{item['id']}", json=body)
    stored = client.get(f"/api/v1/documents/{draft.json()['id']}").json()
    lines = [
        {k: x[k] for k in ("product_id", "quantity", "unit_price") if k in x} | {"charge_name": "Design fee"}
        for x in stored["payload"]["lines"]
    ]
    r = client.patch(
        f"/api/v1/documents/{draft.json()['id']}",
        json=sale(trading, lines),
        headers={"If-Match": str(stored["version"])},
    )
    assert renamed.status_code != 200 or r.status_code == 200, r.text


def test_two_service_charges_differing_only_by_spaces_are_one_line(client, trading):
    r = save(
        client,
        sale(
            trading,
            [
                {"charge_name": "Design fee", "quantity": "1", "unit_price": "750"},
                {"charge_name": "Design fee ", "quantity": "1", "unit_price": "750"},
            ],
        ),
    )
    assert r.status_code == 422, r.text


def test_service_charge_refused_on_a_purchase(client, trading):
    body = sale(trading, [{"charge_name": "Freight", "quantity": "1", "unit_price": "300"}])
    body |= {"kind": "purchase_bill", "contact_id": trading["supplier"]}
    assert save(client, body).status_code == 422


def test_return_of_a_service_charge_not_on_the_sale_is_refused(client, trading):
    doc = post_doc(
        client,
        "sale",
        trading,
        [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}],
        contact_id=trading["customer"],
    )
    back = sale(trading, [{"charge_name": "Printing", "quantity": "1", "unit_price": "750"}])
    back |= {"kind": "sale_return", "reference_id": doc["id"]}
    r = save(client, back)
    if r.status_code == 201:
        r = post_id(client, r.json()["id"])
    assert r.status_code in (409, 422), r.text


def test_return_of_more_service_charge_than_was_sold_is_refused(client, trading):
    doc = post_doc(
        client,
        "sale",
        trading,
        [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}],
        contact_id=trading["customer"],
    )
    back = sale(trading, [{"charge_name": "Design fee", "quantity": "2", "unit_price": "750"}])
    back |= {"kind": "sale_return", "reference_id": doc["id"]}
    r = save(client, back)
    if r.status_code == 201:
        r = post_id(client, r.json()["id"])
    assert r.status_code in (409, 422), r.text


# ---------------------------------------------------------------- kinds of a product


def test_kinds_set_the_quantity_and_the_total(client, trading):
    card = make(
        client,
        "products",
        {"name": "Card", "sku": "CARD", "unit": "piece", "sale_price": "20", "track_stock": False},
    )["id"]
    pieces = [{"label": "Birthday card", "copies": 20}, {"label": "Entry card", "copies": 50}]
    doc = post_doc(
        client,
        "sale",
        trading,
        [{"product_id": card, "quantity": "1", "unit_price": "20", "pieces": pieces}],
        contact_id=trading["customer"],
    )
    assert D(str(doc["total"])) == D("1400")
    got = client.get(f"/api/v1/documents/{doc['id']}").json()
    assert D(str(got["payload"]["lines"][0]["quantity"])) == D("70")
    assert [x["label"] for x in got["payload"]["lines"][0]["pieces"]] == ["Birthday card", "Entry card"]
    tb = trial_balance(client)
    assert sum(D(x["debit"]) for x in tb) == sum(D(x["credit"]) for x in tb)


def test_kinds_with_a_discount_and_vat_print_amounts_that_add_up(client, trading):
    from io import BytesIO

    from pypdf import PdfReader

    card = make(
        client,
        "products",
        {"name": "Card", "sku": "CARD", "unit": "piece", "sale_price": "3.33", "track_stock": False},
    )["id"]
    pieces = [{"label": "A", "copies": 1}, {"label": "B", "copies": 1}, {"label": "C", "copies": 1}]
    doc = post_doc(
        client,
        "sale",
        trading,
        [{"product_id": card, "quantity": "3", "unit_price": "3.33", "discount": "0.01", "pieces": pieces}],
        contact_id=trading["customer"],
    )
    assert D(str(doc["total"])) == D("9.98")
    pdf = client.get(f"/api/v1/documents/{doc['id']}/pdf")
    assert pdf.status_code == 200
    text = "".join(p.extract_text() for p in PdfReader(BytesIO(pdf.content)).pages)
    assert "9.98" in text


def test_kinds_refused_on_a_product_priced_by_size(client, trading):
    flex = make(
        client,
        "products",
        {
            "name": "Flex",
            "sku": "FLX",
            "unit": "sq ft",
            "sale_price": "60",
            "track_stock": False,
            "pricing": {"method": "area", "area_unit": "sqft"},
        },
    )["id"]
    body = sale(
        trading, [{"product_id": flex, "quantity": "1", "unit_price": "60", "pieces": [{"label": "A", "copies": 2}]}]
    )
    assert save(client, body).status_code == 422


# ---------------------------------------------------------------- sign-up with an emailed code


def details(email, password=PASSWORD, company="Kirana Pasal"):
    return {"company": company, "name": "Ram", "email": email, "password": password}


def signup(client, email, password=PASSWORD, company="Kirana Pasal"):
    return client.post("/api/v1/auth/register", json=details(email, password, company))


def confirm(client, email, code, password=PASSWORD):
    """Step 2, as the apps send it: the code with the details still on the sign-up screen."""
    return client.post("/api/v1/auth/register/confirm", json={**details(email, password), "code": code})


def test_signup_reply_is_the_same_for_a_used_and_a_new_email(client):
    used = signup(TestClient(client.app), "owner@test.np")
    new = signup(TestClient(client.app), "new-owner@test.np")
    assert used.status_code == new.status_code == 202
    assert used.json().keys() == new.json().keys()
    assert used.json()["minutes"] == new.json()["minutes"]


def test_signup_code_works_once(client):
    guest = TestClient(client.app)
    assert signup(guest, "once@test.np").status_code == 202
    code = code_for(client, "once@test.np")
    first = confirm(guest, "once@test.np", code)
    assert first.status_code == 201, first.text
    again = confirm(TestClient(client.app), "once@test.np", code)
    assert again.status_code == 400


def test_signup_code_stops_after_five_wrong_tries(client):
    guest = TestClient(client.app)
    assert signup(guest, "guess@test.np").status_code == 202
    code = code_for(client, "guess@test.np")
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    for _ in range(5):
        assert confirm(guest, "guess@test.np", wrong).status_code == 400
    r = confirm(guest, "guess@test.np", code)
    assert r.status_code == 400, "the right code must not work after five wrong ones"


def test_signup_email_is_case_insensitive(client):
    guest = TestClient(client.app)
    assert signup(guest, "Mixed@Test.np").status_code == 202
    code = code_for(client, "mixed@test.np")
    r = confirm(guest, "MIXED@test.NP", code)
    assert r.status_code == 201, r.text


def test_someone_else_signing_up_with_my_email_cannot_set_the_password(client):
    """Ram starts signing up with his own password. Before he types the code, someone else starts a sign-up
    with Ram's address and their own password. Ram gets a second code email, types the latest code as the
    screen tells him to, and the account is created. The password that opens it must be Ram's, not the
    other person's."""
    ram, other = TestClient(client.app), TestClient(client.app)
    assert signup(ram, "ram@test.np", password="Rams-own-password-1!").status_code == 202
    assert signup(other, "ram@test.np", password="Not-rams-password-1!", company="Other Co").status_code == 202
    code = code_for(client, "ram@test.np")
    r = confirm(ram, "ram@test.np", code, password="Rams-own-password-1!")
    assert r.status_code == 201, r.text
    assert ram.get("/api/v1/me").json()["company"]["name"] == "Kirana Pasal"
    intruder = TestClient(client.app).post(
        "/api/v1/auth/login", json={"email": "ram@test.np", "password": "Not-rams-password-1!"}
    )
    assert intruder.status_code == 401, "the other person's password opened Ram's new account"
    own = TestClient(client.app).post(
        "/api/v1/auth/login", json={"email": "ram@test.np", "password": "Rams-own-password-1!"}
    )
    assert own.status_code == 200, own.text


def test_signup_confirm_needs_the_details(client):
    """A code alone no longer opens an account: the details come with it."""
    guest = TestClient(client.app)
    assert signup(guest, "bare@test.np").status_code == 202
    r = guest.post(
        "/api/v1/auth/register/confirm", json={"email": "bare@test.np", "code": code_for(client, "bare@test.np")}
    )
    assert r.status_code == 422


def test_register_options_report_trial(client):
    r = client.get("/api/v1/auth/options")
    assert r.status_code == 200
    body = r.json()
    assert body["registration_enabled"] is True
    assert body["trial_days"] == 14


def test_new_signup_starts_a_14_day_trial(client):
    guest = TestClient(client.app)
    r = register(guest, {"company": "Trial Co", "name": "Trial Owner", "email": "trial@test.np", "password": PASSWORD})
    assert r.status_code == 201, r.text
    plan = guest.get("/api/v1/billing").json()["plan"]
    assert plan["status"] == "trial"
    from datetime import datetime

    days = (datetime.fromisoformat(plan["ends_at"]) - datetime.fromisoformat(plan["starts_at"])).days
    assert days == 14


# ---------------------------------------------------------------- billing and plans


def test_staff_cannot_start_a_payment(client):
    from tests.test_qa_audit_round5 import staff

    accountant = staff(client, "Accountant")
    r = accountant.post(
        "/api/v1/billing/requests",
        json={"plan": "basic", "period": "month"},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert r.status_code in (403, 404), r.text


def test_another_company_cannot_see_or_cancel_my_payment(client):
    r = client.post(
        "/api/v1/billing/requests",
        json={"plan": "basic", "period": "month"},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    rival = second_company(client)
    assert rival.post(f"/api/v1/billing/requests/{rid}/cancel").status_code == 404
    assert rival.get(f"/api/v1/billing/requests/{rid}/proof-link").status_code == 404
    assert rival.get(f"/api/v1/billing/proof/{rid}").status_code in (401, 403, 404)


def test_payment_amount_cannot_be_set_by_the_client(client):
    r = client.post(
        "/api/v1/billing/requests",
        json={"plan": "pro", "period": "month", "amount_npr": 1},
        headers={"Idempotency-Key": uuid.uuid4().hex},
    )
    assert r.status_code == 422, r.text


def test_company_owner_is_not_a_super_admin(client):
    assert client.get("/api/v1/admin/orgs").status_code == 404
    assert client.get("/api/v1/admin/session").status_code == 404


def test_service_charge_does_not_take_stock_from_a_real_product_with_its_sku(client, trading):
    """The company sells a real stocked item whose SKU happens to be SERVICE-CHARGE, 10 on hand at Rs. 100.
    A typed service charge must not sell one of them or book its cost."""
    kit = make(
        client, "products", {"name": "Servicing kit", "sku": "SERVICE-CHARGE", "unit": "piece", "sale_price": "150"}
    )
    post_doc(
        client,
        "opening_stock",
        trading,
        [{"product_id": kit["id"], "quantity": "10", "unit_price": "100"}],
    )
    post_doc(
        client,
        "sale",
        trading,
        [{"charge_name": "Design fee", "quantity": "1", "unit_price": "750"}],
        contact_id=trading["customer"],
    )
    on_hand = sum(D(str(x["quantity"])) for x in client.get("/api/v1/stock").json() if x.get("product_id") == kit["id"])
    assert on_hand == D("10"), f"the service charge sold a Servicing kit: {on_hand} left"


def test_quotation_with_kinds_and_a_charge_becomes_a_balanced_sale_and_returns(client, trading):
    card = make(
        client, "products", {"name": "Card", "sku": "CARD", "unit": "piece", "sale_price": "20", "track_stock": False}
    )["id"]
    lines = [
        {"product_id": card, "quantity": "1", "unit_price": "20", "pieces": [{"label": "Birthday", "copies": 20}]},
        {"charge_name": "Design fee", "quantity": "1", "unit_price": "500"},
    ]
    quote = save(client, sale(trading, lines) | {"kind": "quotation"})
    assert quote.status_code == 201, quote.text
    doc = post_doc(client, "sale", trading, lines, contact_id=trading["customer"], reference_id=quote.json()["id"])
    assert D(str(doc["total"])) == D("900")
    # A sale is undone with a full return; check everything nets back to zero.
    post_doc(client, "sale_return", trading, lines, contact_id=trading["customer"], reference_id=doc["id"])
    tb = trial_balance(client)
    assert sum(D(x["debit"]) for x in tb) == sum(D(x["credit"]) for x in tb)
    receivable = next(x for x in tb if x["account"] == "1100")
    assert D(receivable["debit"]) - D(receivable["credit"]) == 0


def test_someone_else_cannot_block_my_signup_by_using_my_email(client):
    """Three sign-up requests with Ram's address from someone else's connection, then Ram tries from his own."""
    other = TestClient(client.app, client=("203.0.113.7", 50000))
    for _ in range(3):
        signup(other, "blocked@test.np")
    ram = TestClient(client.app, client=("198.51.100.9", 50000))
    r = signup(ram, "blocked@test.np")
    assert r.status_code == 202, f"{r.status_code}: {r.text}"


@PG
def test_parallel_wrong_codes_still_count_as_five_tries(client):
    """Twelve wrong codes sent at once (one connection, under its limit of 20), then the right code."""
    from concurrent.futures import ThreadPoolExecutor

    guest = TestClient(client.app)
    assert signup(guest, "race@test.np").status_code == 202
    code = code_for(client, "race@test.np")
    wrong = [f"{(int(code) + n) % 1_000_000:06d}" for n in range(1, 13)]

    def guess(value):
        return confirm(TestClient(client.app), "race@test.np", value)

    with ThreadPoolExecutor(12) as pool:
        list(pool.map(guess, wrong))
    r = confirm(guest, "race@test.np", code)
    assert r.status_code == 400, "more than five wrong codes were tried and the right one still worked"
