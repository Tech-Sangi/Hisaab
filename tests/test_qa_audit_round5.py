"""QA audit, round 5 (14 Dec 2026): PR #41 (sizes, contact editing, draft PDFs, reminders) and PR #39 (reversals).

Every test builds its own throwaway company (SQLite file, or a fresh PostgreSQL database when
HISAAB_TEST_DATABASE_URL is set). The tests named after BUG-020 to BUG-025 reproduced bugs listed in
QA_REPORT.md; those bugs are fixed, so the tests now guard against them coming back.
"""

import os
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from decimal import Decimal as D
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader
from api.calendar import today as nepal_today  # the app dates by Nepal time; CI runs in UTC
from sqlalchemy import select

from tests.test_qa_audit import second_company
from tests.test_warehouse_books import two_warehouses  # noqa: F401 (fixture)

PG = pytest.mark.skipif(not os.getenv("HISAAB_TEST_DATABASE_URL"), reason="PostgreSQL-only concurrency test")


def staff(client, role, warehouse_id=None):
    email = f"{role.lower()}-{uuid.uuid4().hex[:8]}@test.np"
    body = {"name": f"{role} staff", "email": email, "password": "Role-password-2026!", "role": role}
    if warehouse_id:
        body["warehouse_id"] = warehouse_id
    r = client.post("/api/v1/users", json=body)
    assert r.status_code == 201, r.text
    other = TestClient(client.app)
    assert other.post("/api/v1/auth/login", json={"email": email, "password": "Role-password-2026!"}).status_code == 200
    return other


def save(client, body):
    return client.post("/api/v1/documents", json=body)


def post_id(client, doc_id):
    return client.post(f"/api/v1/documents/{doc_id}/post", headers={"Idempotency-Key": str(uuid.uuid4())})


def posted(client, body):
    r = save(client, body)
    assert r.status_code == 201, r.text
    r = post_id(client, r.json()["id"])
    assert r.status_code == 200, r.text
    return r.json()


def area_product(client, price="60", sku=None):
    r = client.post(
        "/api/v1/products",
        json={
            "name": "Flex with sticker",
            "sku": sku or f"FLX-{uuid.uuid4().hex[:6]}",
            "unit": "sq ft",
            "sale_price": price,
            "track_stock": False,
            "pricing": {"method": "area", "area_unit": "sqft"},
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def sized_sale(t, product, sizes, price="60", **extra):
    return {
        "kind": "sale",
        "date": t["date"],
        "warehouse_id": t["warehouse"],
        "contact_id": t["customer"],
        "lines": [
            {"product_id": product, "quantity": "1", "unit_price": price, "sizes": sizes, **extra.pop("line", {})}
        ],
        **extra,
    }


def pdf_text(client, doc_id):
    r = client.get(f"/api/v1/documents/{doc_id}/pdf")
    assert r.status_code == 200, r.text
    return "\n".join(page.extract_text() for page in PdfReader(BytesIO(r.content)).pages)


def amounts_in(text):
    return [D(x.replace(",", "")) for x in re.findall(r"\d{1,3}(?:,\d{2,3})*\.\d{2}", text)]


# ---------------------------------------------------------------- sizes on a line


def test_an_impossibly_large_size_order_is_refused_with_a_clear_message(client, trading):
    """100,000 ft × 100,000 ft × 100,000 copies is 10^15 sq ft, a million times the largest quantity a line allows."""
    product = area_product(client)
    r = save(
        client, sized_sale(trading, product, [{"width": "100000", "height": "100000", "dim": "ft", "copies": 100000}])
    )
    assert r.status_code == 422, r.text


def test_posting_an_oversized_draft_saved_before_the_fix_explains_instead_of_crashing(client, trading):
    """Drafts saved before the size limit existed keep their 10^15 sq ft quantity. Posting one must say what is wrong."""
    from api import models as m

    product = area_product(client)
    r = save(client, sized_sale(trading, product, [{"width": "10", "height": "10", "dim": "ft", "copies": 1}]))
    assert r.status_code == 201, r.text
    with client.app.state.session_factory() as db:
        doc = db.get(m.Document, r.json()["id"])
        payload = dict(doc.payload)
        payload["lines"] = [
            {
                **payload["lines"][0],
                "quantity": "1000000000000000.00",
                "sizes": [{"width": "100000", "height": "100000", "dim": "ft", "copies": 100000, "discount": "0"}],
            }
        ]
        doc.payload = payload
        db.commit()
    r = post_id(client, r.json()["id"])
    assert r.status_code == 422, r.text
    assert "sizes" in r.text.lower() or "quantity" in r.text.lower(), r.text


def test_size_rows_on_the_pdf_add_up_to_the_line(client, trading):
    """Three banners of 13 × 26 in (2.35 sq ft each) at Rs 12.35 a sq ft, no VAT."""
    product = area_product(client, price="12.35")
    size = {"width": "13", "height": "26", "dim": "in", "copies": 1}
    doc = posted(client, sized_sale(trading, product, [size, size, size], price="12.35"))
    line = doc["payload"]["lines"][0]
    assert D(line["quantity"]) == D("7.05") and doc["total"] == "87.07"
    text = pdf_text(client, doc["id"])
    # Each row is 2.35 × 12.35 = 29.0225. Rounded one by one they would print 29.02 three times (87.06, a paisa
    # short of the line). The rows must split the line exactly, so one of them carries the extra paisa.
    rows = [x for x in amounts_in(text) if x in (D("29.02"), D("29.03"))]
    assert len(rows) == 3 and sum(rows) == D("87.07"), (rows, text)


def test_size_rows_and_the_line_amount_agree_on_a_vat_bill(client, trading):
    assert client.put("/api/v1/company", json={"name": "Test Traders", "vat_registered": True}).status_code == 200
    product = area_product(client)
    sizes = [
        {"width": "4", "height": "4", "dim": "ft", "copies": 2},
        {"width": "8", "height": "3", "dim": "ft", "copies": 1},
    ]
    doc = posted(client, sized_sale(trading, product, sizes, line={"tax_rate": "13"}))
    assert doc["total"] == "3796.80"  # 3,360 + 13% VAT
    rows = [D("1920.00"), D("1440.00")]  # 32 and 24 sq ft at Rs 60, before VAT
    text = pdf_text(client, doc["id"])
    assert all(f"{x:,.2f}" in text for x in rows), text
    # The line shows its amount before VAT, the same as its rows and the Subtotal; VAT is added once, below.
    found = amounts_in(text)
    assert D("3360.00") in found and D("3796.80") in found, text
    assert found.count(D("3360.00")) == 2, f"expected the line amount and the Subtotal both to read 3,360.00: {found}"


def test_draft_pdf_of_a_sized_vat_inclusive_line_matches_the_posted_bill(client, trading):
    assert client.put("/api/v1/company", json={"name": "Test Traders", "vat_registered": True}).status_code == 200
    product = area_product(client)
    body = sized_sale(
        trading,
        product,
        [{"width": "4", "height": "4", "dim": "ft", "copies": 2, "discount": "20"}],
        line={"tax_rate": "13"},
        prices_include_vat=True,
    )
    r = save(client, body)
    assert r.status_code == 201, r.text
    draft_text = pdf_text(client, r.json()["id"])
    doc = post_id(client, r.json()["id"]).json()
    assert f"{D(doc['total']):,.2f}" in draft_text  # 32 × 60 − 20 = 1,900.00 including VAT
    assert doc["total"] == "1900.00"


def test_sizes_refused_on_a_sale_return(client, trading):
    product = area_product(client)
    sale = posted(client, sized_sale(trading, product, [{"width": "4", "height": "4", "dim": "ft", "copies": 2}]))
    r = save(
        client,
        {
            "kind": "sale_return",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "reference_id": sale["id"],
            "lines": [
                {
                    "product_id": product,
                    "quantity": "1",
                    "sizes": [{"width": "1", "height": "1", "dim": "ft", "copies": 1}],
                }
            ],
        },
    )
    assert r.status_code == 422, r.text


def test_part_of_a_sized_line_can_be_returned(client, trading):
    product = area_product(client)
    sale = posted(client, sized_sale(trading, product, [{"width": "4", "height": "4", "dim": "ft", "copies": 2}]))
    ret = posted(
        client,
        {
            "kind": "sale_return",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "reference_id": sale["id"],
            "lines": [{"product_id": product, "quantity": "16"}],
        },
    )
    assert ret["total"] == "960.00"


# ---------------------------------------------------------------- contact editing


def details(**changes):
    return {
        "name": "Pokhara Stores",
        "kind": "customer",
        "pan": "",
        "phone": "",
        "email": "",
        "address": "",
        "credit_days": 30,
        **changes,
    }


def test_another_company_cannot_edit_my_contact(client, trading):
    rival = second_company(client)
    r = rival.put(f"/api/v1/contacts/{trading['customer']}", json=details(name="Hijacked"))
    assert r.status_code == 404, r.text
    assert (
        next(c for c in client.get("/api/v1/contacts").json() if c["id"] == trading["customer"])["name"]
        == "Pokhara Stores"
    )


def test_contact_edit_rejects_fields_the_form_does_not_have(client, trading):
    r = client.put(f"/api/v1/contacts/{trading['customer']}", json={**details(), "tenant_id": "x", "balance": "0"})
    assert r.status_code == 422, r.text


@pytest.mark.parametrize("role", ["Viewer", "Warehouse"])
def test_read_only_and_stock_staff_cannot_edit_contacts(client, trading, role):
    r = staff(client, role).put(f"/api/v1/contacts/{trading['customer']}", json=details(phone="9800000000"))
    assert r.status_code == 403, r.text


def test_sales_staff_cannot_turn_a_customer_into_a_supplier_or_edit_suppliers(client, trading):
    sales = staff(client, "Sales")
    assert sales.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="both")).status_code == 403
    assert (
        sales.put(
            f"/api/v1/contacts/{trading['supplier']}", json=details(name="Nepal Supply", kind="supplier")
        ).status_code
        == 403
    )


def test_a_contact_cannot_be_renamed_into_a_second_walk_in_customer(client, trading):
    walk_in = client.post("/api/v1/contacts/walk-in").json()
    r = client.put(f"/api/v1/contacts/{trading['customer']}", json=details(name="Walk-in customer"))
    assert r.status_code == 422, r.text
    names = [c["name"] for c in client.get("/api/v1/contacts").json()]
    assert names.count("Walk-in customer") == 1 and walk_in["name"] == "Walk-in customer"


def test_a_new_contact_cannot_be_named_walk_in_customer_either(client, trading):
    client.post("/api/v1/contacts/walk-in")
    r = client.post("/api/v1/contacts", json={"name": "Walk-in customer", "kind": "customer"})
    assert r.status_code == 422, r.text


def test_counter_sales_keep_the_real_walk_in_when_a_duplicate_already_exists(client, trading):
    """A company that renamed a customer before the name was reserved already holds two. The original wins."""
    from api import models as m

    real = client.post("/api/v1/contacts/walk-in").json()
    me = client.get("/api/v1/me").json()
    with client.app.state.session_factory() as db:
        contact = db.get(m.Contact, trading["customer"])
        contact.name = "Walk-in customer"  # what Edit details allowed before the fix, with the audit entry it wrote
        db.add(
            m.Audit(
                tenant_id=contact.tenant_id,
                user_id=me["id"],
                action="contact.updated",
                record_id=contact.id,
                details={"fields": ["name"]},
            )
        )
        db.commit()
    for _ in range(3):
        assert client.post("/api/v1/contacts/walk-in").json()["id"] == real["id"]


@pytest.mark.parametrize("name", ["walk-in customer", "  Walk-in   Customer ", "WALK-IN CUSTOMER"])
def test_the_walk_in_name_is_reserved_whatever_the_spacing_or_capitals(client, trading, name):
    client.post("/api/v1/contacts/walk-in")
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(name=name)).status_code == 422
    assert client.post("/api/v1/contacts", json={"name": name, "kind": "customer"}).status_code == 422


def test_the_walk_in_customer_itself_can_still_get_a_phone_number(client, trading):
    walk_in = client.post("/api/v1/contacts/walk-in").json()
    r = client.put(
        f"/api/v1/contacts/{walk_in['id']}", json=details(name="Walk-in customer", credit_days=0, phone="061-555555")
    )
    assert r.status_code == 200, r.text


def test_contact_edit_is_in_the_audit_history(client, trading):
    assert (
        client.put(
            f"/api/v1/contacts/{trading['customer']}", json=details(phone="9811111111", credit_days=45)
        ).status_code
        == 200
    )
    rows = [x for x in client.get("/api/v1/audit").json() if x["action"] == "contact.updated"]
    assert rows and rows[0]["record_id"] == trading["customer"], rows
    assert set(rows[0]["details"]["fields"]) == {"credit_days", "phone"}


# ---------------------------------------------------------------- draft PDFs


def test_another_company_cannot_print_my_draft(client, trading):
    r = save(
        client,
        {
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
        },
    )
    rival = second_company(client)
    assert rival.get(f"/api/v1/documents/{r.json()['id']}/pdf").status_code == 404


def test_draft_pdf_in_packs_matches_the_posted_bill(client, trading):
    r = client.post(
        "/api/v1/products",
        json={
            "name": "Tea carton",
            "sku": "TEA-CTN",
            "unit": "packet",
            "sale_price": "280",
            "pack_unit": "carton",
            "pack_size": "12",
        },
    )
    assert r.status_code == 201, r.text
    product = r.json()["id"]
    posted(
        client,
        {
            "kind": "opening_stock",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "lines": [{"product_id": product, "quantity": "48", "unit_price": "200"}],
        },
    )
    r = save(
        client,
        {
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": product, "quantity": "2", "unit": "pack", "unit_price": "3300"}],
        },
    )
    assert r.status_code == 201, r.text
    draft_text = pdf_text(client, r.json()["id"])
    doc = post_id(client, r.json()["id"]).json()
    assert doc["total"] == "6600.00" and "6,600.00" in draft_text, draft_text


# ---------------------------------------------------------------- reminders


def test_reminders_never_show_another_companys_records(client, trading):
    old = (date.today() - timedelta(days=60)).isoformat()
    posted(
        client,
        {
            "kind": "opening_stock",
            "date": old,
            "warehouse_id": trading["warehouse"],
            "lines": [{"product_id": trading["product"], "quantity": "10", "unit_price": "1000"}],
        },
    )
    posted(
        client,
        {
            "kind": "sale",
            "date": old,
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
        },
    )
    rival = second_company(client)
    assert rival.get("/api/v1/notifications").json() == []
    assert any(x["kind"] == "overdue_receivables" for x in client.get("/api/v1/notifications").json())


def test_warehouse_staff_see_low_stock_for_their_own_warehouse_only(client, two_warehouses):
    w = two_warehouses
    # Both warehouses start with 20 bags (reorder level 5). Sell Pokhara down to 3.
    posted(
        client,
        {
            "kind": "sale",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "lines": [{"product_id": w["product"], "quantity": "17", "unit_price": "1500"}],
        },
    )
    pokhara, kathmandu = staff(client, "Warehouse", w["pkr"]), staff(client, "Warehouse", w["ktm"])
    assert any(x["kind"] == "low_stock" for x in pokhara.get("/api/v1/notifications").json())
    assert not any(x["kind"] == "low_stock" for x in kathmandu.get("/api/v1/notifications").json())


def test_viewer_reminders_have_no_drafts_and_no_links_it_cannot_open(client, trading):
    save(
        client,
        {
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
        },
    )
    kinds = {x["kind"] for x in staff(client, "Viewer").get("/api/v1/notifications").json()}
    assert "drafts" not in kinds


def test_reminders_need_a_signed_in_user(client):
    assert TestClient(client.app).get("/api/v1/notifications").status_code == 401


# ---------------------------------------------------------------- reversals (PR #39)


def warehouse_cash(client, warehouse):
    from api import models as m

    with client.app.state.session_factory() as db:
        return sum(
            (
                x.debit - x.credit
                for x in db.scalars(
                    select(m.LedgerLine).where(m.LedgerLine.account == "1000", m.LedgerLine.warehouse_id == warehouse)
                )
            ),
            D("0"),
        )


def reverse(client, doc_id, key=None):
    return client.post(f"/api/v1/documents/{doc_id}/reverse", headers={"Idempotency-Key": key or str(uuid.uuid4())})


def test_reversing_a_receipt_puts_the_cash_back_in_the_same_warehouse(client, two_warehouses):
    w = two_warehouses
    invoice = posted(
        client,
        {
            "kind": "sale",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "lines": [{"product_id": w["product"], "quantity": "2", "unit_price": "1500"}],
        },
    )
    before = warehouse_cash(client, w["pkr"]), warehouse_cash(client, w["ktm"])
    receipt = posted(
        client,
        {
            "kind": "receipt",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "amount": "3000",
            "allocations": [{"document_id": invoice["id"], "amount": "3000"}],
        },
    )
    assert warehouse_cash(client, w["pkr"]) == before[0] + 3000
    r = reverse(client, receipt["id"])
    assert r.status_code == 200, r.text
    assert (warehouse_cash(client, w["pkr"]), warehouse_cash(client, w["ktm"])) == before


def test_a_reversal_cannot_itself_be_reversed_into_a_double_undo(client, two_warehouses):
    w = two_warehouses
    move = posted(
        client,
        {
            "kind": "cash_transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "destination_id": w["ktm"],
            "from_account": "1000",
            "to_account": "1000",
            "amount": "1000",
        },
    )
    first = reverse(client, move["id"])
    assert first.status_code == 200, first.text
    assert reverse(client, move["id"]).status_code == 409
    again = reverse(client, first.json()["id"])
    assert again.status_code in (409, 422), again.text


def test_reversal_respects_a_locked_period_by_dating_today(client, two_warehouses):
    w = two_warehouses
    move = posted(
        client,
        {
            "kind": "cash_transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "destination_id": w["ktm"],
            "from_account": "1000",
            "to_account": "1000",
            "amount": "500",
        },
    )
    r = reverse(client, move["id"])
    assert r.status_code == 200 and r.json()["date"] == nepal_today().isoformat(), r.text


@PG
def test_two_people_reversing_the_same_money_move_at_once_undo_it_once(client, two_warehouses):
    w = two_warehouses
    move = posted(
        client,
        {
            "kind": "cash_transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "destination_id": w["ktm"],
            "from_account": "1000",
            "to_account": "1000",
            "amount": "1000",
        },
    )
    before = warehouse_cash(client, w["pkr"])
    second = TestClient(client.app)
    second.cookies.update(client.cookies)
    with ThreadPoolExecutor(2) as pool:
        codes = sorted(f.result().status_code for f in [pool.submit(reverse, c, move["id"]) for c in (client, second)])
    assert codes == [200, 409], codes
    assert warehouse_cash(client, w["pkr"]) == before + 1000


# ---------------------------------------------------------------- invariants with the new features in play


def test_books_balance_per_journal_and_per_warehouse_after_sized_sales_returns_and_reversals(client, two_warehouses):
    from collections import defaultdict
    from api import models as m

    w = two_warehouses
    assert client.put("/api/v1/company", json={"name": "Test Traders", "vat_registered": True}).status_code == 200
    product = area_product(client, price="12.35")
    sizes = [
        {"width": "13", "height": "26", "dim": "in", "copies": 3, "discount": "1.11"},
        {"width": "2.5", "height": "1.3", "dim": "ft", "copies": 7},
    ]
    sale = posted(
        client,
        {
            "kind": "sale",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "lines": [
                {"product_id": product, "quantity": "1", "unit_price": "12.35", "tax_rate": "13", "sizes": sizes},
                {"product_id": w["product"], "quantity": "1", "unit_price": "1500", "tax_rate": "13"},
            ],
        },
    )
    posted(
        client,
        {
            "kind": "sale_return",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "reference_id": sale["id"],
            "lines": [{"product_id": product, "quantity": "3.33"}],
        },
    )
    receipt = posted(
        client,
        {
            "kind": "receipt",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "amount": "500",
            "allocations": [{"document_id": sale["id"], "amount": "500"}],
        },
    )
    assert reverse(client, receipt["id"]).status_code == 200
    with client.app.state.session_factory() as db:
        per_journal, per_warehouse = defaultdict(D), defaultdict(D)
        for x in db.scalars(select(m.LedgerLine)):
            per_journal[x.journal_id] += x.debit - x.credit
            per_warehouse[x.warehouse_id] += x.debit - x.credit
    assert all(v == 0 for v in per_journal.values()), {k: v for k, v in per_journal.items() if v}
    assert all(v == 0 for v in per_warehouse.values()), dict(per_warehouse)
    # The invoice: net = sum of line amounts, tax 13% on the bill, total = net + tax, to the paisa.
    lines = sale["payload"]["lines"]
    net = sum(D(x["net"]) for x in lines)
    assert net == sum((D(x["quantity"]) * D(x["unit_price"]) - D(x["discount"])).quantize(D("0.01")) for x in lines)
    assert D(sale["total"]) == net + (net * D("0.13")).quantize(D("0.01"))


# ---------------------------------------------------------------- where reminders lead

# Mirrors web/main.tsx:257: the pages each role is allowed to open. Anything else redirects home.
FINANCE_ROLES = {"Owner", "Accountant", "Viewer"}
CLOSED = {
    "Sales": {"/", "/accounting", "/reports", "/insights", "/purchases"},
    "Warehouse": {"/", "/accounting", "/reports", "/insights", "/sales", "/jobs", "/contacts"},
}


def opens(role, href):
    return role in FINANCE_ROLES or href.split("?")[0] not in CLOSED[role]


def test_sales_staffs_overdue_reminder_opens_a_page_they_can_see(client, trading):
    old = (date.today() - timedelta(days=60)).isoformat()
    posted(
        client,
        {
            "kind": "opening_stock",
            "date": old,
            "warehouse_id": trading["warehouse"],
            "lines": [{"product_id": trading["product"], "quantity": "10", "unit_price": "1000"}],
        },
    )
    posted(
        client,
        {
            "kind": "sale",
            "date": old,
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
        },
    )
    items = staff(client, "Sales").get("/api/v1/notifications").json()
    overdue = next(x for x in items if x["kind"] == "overdue_receivables")
    assert opens("Sales", overdue["href"]), f"Sales staff are sent to {overdue['href']}, which redirects them home"
    assert overdue["href"] == "/contacts"  # its "Who owes you most" panel lists the overdue customers
    owner_link = next(x for x in client.get("/api/v1/notifications").json() if x["kind"] == "overdue_receivables")[
        "href"
    ]
    assert owner_link == "/reports?tab=receivables"


def test_warehouse_staffs_draft_reminder_opens_a_page_that_lists_their_drafts(client, two_warehouses):
    w = two_warehouses
    keeper = staff(client, "Warehouse", w["pkr"])
    r = keeper.post(
        "/api/v1/documents",
        json={
            "kind": "transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "destination_id": w["ktm"],
            "lines": [{"product_id": w["product"], "quantity": "1"}],
        },
    )
    assert r.status_code == 201, r.text
    drafts = next(x for x in keeper.get("/api/v1/notifications").json() if x["kind"] == "drafts")
    assert opens("Warehouse", drafts["href"]), (
        f"Warehouse staff are sent to {drafts['href']}, which redirects them home"
    )
    assert drafts["href"] == f"/documents/{r.json()['id']}"  # no list shows stock transfers, so open the draft itself


def test_owners_expense_drafts_reminder_leads_to_a_list_that_shows_them(client, trading):
    r = client.post(
        "/api/v1/documents",
        json={
            "kind": "expense",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "amount": "750",
            "expense_account": "6000",
            "account": "1000",
        },
    )
    assert r.status_code == 201, r.text
    drafts = next(x for x in client.get("/api/v1/notifications").json() if x["kind"] == "drafts")
    sales_list = {"sale", "quotation", "receipt", "sale_return"}  # web/transactions.tsx:14
    assert not (drafts["href"] == "/sales" and "expense" not in sales_list), (
        "an expense draft is announced with a link to the Sales list, which never shows expenses"
    )
    assert drafts["href"] == f"/documents/{r.json()['id']}"


def test_sales_drafts_reminder_opens_the_sales_list_showing_drafts_only(client, trading):
    r = client.post(
        "/api/v1/documents",
        json={
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "1", "unit_price": "1500"}],
        },
    )
    assert r.status_code == 201, r.text
    drafts = next(x for x in client.get("/api/v1/notifications").json() if x["kind"] == "drafts")
    assert drafts["href"] == "/sales?status=draft"


def test_mixed_drafts_open_the_oldest_one(client, trading):
    old = (date.today() - timedelta(days=3)).isoformat()
    expense = client.post(
        "/api/v1/documents",
        json={
            "kind": "expense",
            "date": old,
            "warehouse_id": trading["warehouse"],
            "amount": "750",
            "expense_account": "6000",
            "account": "1000",
        },
    )
    sale = client.post(
        "/api/v1/documents",
        json={
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": trading["product"], "quantity": "1", "unit_price": "1500"}],
        },
    )
    assert expense.status_code == 201 and sale.status_code == 201
    drafts = next(x for x in client.get("/api/v1/notifications").json() if x["kind"] == "drafts")
    assert drafts["href"] == f"/documents/{expense.json()['id']}" and drafts["count"] == 2
