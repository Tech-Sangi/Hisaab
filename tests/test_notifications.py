"""The bell: things that need attention right now. Each one goes away once it has been dealt with."""

import uuid
from datetime import date, timedelta
from fastapi.testclient import TestClient
from conftest import post_doc


def kinds(client):
    r = client.get("/api/v1/notifications")
    assert r.status_code == 200, r.text
    return {x["kind"]: x for x in r.json()}


def staff(client, role):
    email = f"{role.lower()}-{uuid.uuid4().hex[:6]}@test.np"
    assert (
        client.post(
            "/api/v1/users",
            json={"name": f"{role} staff", "email": email, "password": "Role-password-2026!", "role": role},
        ).status_code
        == 201
    )
    other = TestClient(client.app)
    assert other.post("/api/v1/auth/login", json={"email": email, "password": "Role-password-2026!"}).status_code == 200
    return other


def busy_company(client, t):
    """An overdue invoice, a supplier bill due, a product below its reorder level, a draft and a late job."""
    old = (date.today() - timedelta(days=45)).isoformat()
    post_doc(
        client,
        "opening_stock",
        {**t, "date": old},
        lines=[{"product_id": t["product"], "quantity": "8", "unit_price": "1000"}],
    )
    sale = post_doc(
        client,
        "sale",
        {**t, "date": old},
        contact_id=t["customer"],
        lines=[{"product_id": t["product"], "quantity": "4", "unit_price": "1500"}],
    )
    receipt = post_doc(
        client,
        "goods_receipt",
        {**t, "date": old},
        contact_id=t["supplier"],
        lines=[{"product_id": t["product"], "quantity": "1", "unit_price": "1000"}],
    )
    post_doc(client, "purchase_bill", {**t, "date": old}, contact_id=t["supplier"], reference_id=receipt["id"])
    r = client.post(
        "/api/v1/documents",
        json={
            "kind": "sale",
            "date": t["date"],
            "warehouse_id": t["warehouse"],
            "contact_id": t["customer"],
            "lines": [{"product_id": t["product"], "quantity": "1", "unit_price": "1500"}],
        },
    )
    assert r.status_code == 201, r.text
    late = (date.today() - timedelta(days=1)).isoformat()
    assert (
        client.put(
            f"/api/v1/documents/{sale['id']}/job", json={"status": "printing", "delivery_date": late}
        ).status_code
        == 200
    )
    return sale


def test_owner_sees_everything_that_needs_attention(client, trading):
    sale = busy_company(client, trading)
    items = kinds(client)
    assert {"overdue_receivables", "bills_due", "low_stock", "drafts", "jobs_due"} <= set(items)
    overdue = items["overdue_receivables"]
    assert overdue["count"] == 1 and "6,000" in overdue["title"] and overdue["href"] == "/reports?tab=receivables"
    assert "Pokhara Stores" in overdue["detail"]
    assert items["low_stock"]["href"] == "/inventory?low=true" and "Rice 25kg" in items["low_stock"]["detail"]
    assert items["drafts"]["count"] == 1
    assert items["jobs_due"]["count"] == 1 and sale["number"] in items["jobs_due"]["detail"]
    for item in items.values():
        assert item["title"] and item["severity"] in {"high", "normal"}


def test_a_reminder_goes_away_once_dealt_with(client, trading):
    sale = busy_company(client, trading)
    post_doc(
        client,
        "receipt",
        trading,
        contact_id=trading["customer"],
        amount="6000",
        allocations=[{"document_id": sale["id"], "amount": "6000"}],
    )
    assert "overdue_receivables" not in kinds(client)


def test_nothing_to_do_means_an_empty_bell(client, trading):
    post_doc(
        client,
        "opening_stock",
        trading,
        lines=[{"product_id": trading["product"], "quantity": "20", "unit_price": "1000"}],
    )
    assert kinds(client) == {}


def test_each_role_sees_only_its_own_work(client, trading):
    busy_company(client, trading)
    sales = kinds(staff(client, "Sales"))
    assert "overdue_receivables" in sales and "jobs_due" in sales
    assert "bills_due" not in sales
    warehouse = kinds(staff(client, "Warehouse"))
    assert "low_stock" in warehouse
    assert not {"overdue_receivables", "bills_due", "jobs_due"} & set(warehouse)
    viewer = kinds(staff(client, "Viewer"))
    assert "drafts" not in viewer  # a viewer can't post them, so it isn't their job


def test_quotation_waiting_a_week_is_a_reminder_until_converted(client, trading):
    post_doc(
        client,
        "opening_stock",
        trading,
        lines=[{"product_id": trading["product"], "quantity": "20", "unit_price": "1000"}],
    )
    old = (date.today() - timedelta(days=8)).isoformat()
    quote = post_doc(
        client,
        "quotation",
        {**trading, "date": old},
        contact_id=trading["customer"],
        lines=[{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
    )
    assert kinds(client)["open_quotations"]["count"] == 1
    post_doc(
        client,
        "sale",
        trading,
        contact_id=trading["customer"],
        reference_id=quote["id"],
        lines=[{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
    )
    assert "open_quotations" not in kinds(client)
