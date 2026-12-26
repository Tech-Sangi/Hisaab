"""Editing a contact's details: who may, what may change, and what is kept."""

from fastapi.testclient import TestClient
from conftest import post_doc
from tests.signup import register


def staff(client, role, email):
    r = client.post(
        "/api/v1/users", json={"name": f"{role} staff", "email": email, "password": "Role-password-2026!", "role": role}
    )
    assert r.status_code == 201, r.text
    other = TestClient(client.app)
    assert other.post("/api/v1/auth/login", json={"email": email, "password": "Role-password-2026!"}).status_code == 200
    return other


def details(**changes):
    base = {
        "name": "Pokhara Stores",
        "kind": "customer",
        "pan": "",
        "phone": "",
        "email": "",
        "address": "",
        "credit_days": 30,
    }
    return {**base, **changes}


def contact(client, contact_id):
    return next(c for c in client.get("/api/v1/contacts").json() if c["id"] == contact_id)


def test_owner_edits_a_contacts_details_and_the_change_is_audited(client, trading):
    r = client.put(
        f"/api/v1/contacts/{trading['customer']}",
        json=details(
            name="  Pokhara Stores Pvt Ltd ",
            pan="123456789",
            phone="061-520000",
            email="accounts@pokhara.np",
            address="Lakeside, Pokhara",
            credit_days=45,
        ),
    )
    assert r.status_code == 200, r.text
    saved = contact(client, trading["customer"])
    assert saved["name"] == "Pokhara Stores Pvt Ltd"
    assert (saved["pan"], saved["phone"], saved["email"], saved["address"], saved["credit_days"]) == (
        "123456789",
        "061-520000",
        "accounts@pokhara.np",
        "Lakeside, Pokhara",
        45,
    )
    statement = client.get(f"/api/v1/contacts/{trading['customer']}/statement").json()
    assert statement["contact"]["name"] == "Pokhara Stores Pvt Ltd"
    audit = client.get("/api/v1/audit").json()
    entries = audit["items"] if isinstance(audit, dict) else audit
    assert any(e["action"] == "contact.updated" and e["record_id"] == trading["customer"] for e in entries)


def test_edit_checks_the_same_rules_as_adding(client, trading):
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(pan="12345")).status_code == 422
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(name="A")).status_code == 422
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(credit_days=400)).status_code == 422
    assert contact(client, trading["customer"])["name"] == "Pokhara Stores"


def test_another_companys_contact_cannot_be_edited(client, trading):
    other = TestClient(client.app)
    assert (
        register(
            other,
            {
                "company": "Rival Traders",
                "name": "Rival",
                "email": "owner@rival.np",
                "password": "Rival-password-2026!",
            },
        ).status_code
        == 201
    )
    assert other.put(f"/api/v1/contacts/{trading['customer']}", json=details(name="Hijacked")).status_code == 404
    assert contact(client, trading["customer"])["name"] == "Pokhara Stores"


def test_sales_staff_edit_customers_only_and_cannot_make_them_suppliers(client, trading):
    sales = staff(client, "Sales", "sales@test.np")
    assert sales.put(f"/api/v1/contacts/{trading['customer']}", json=details(phone="9800000000")).status_code == 200
    assert sales.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="supplier")).status_code == 403
    assert sales.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="both")).status_code == 403
    assert (
        sales.put(
            f"/api/v1/contacts/{trading['supplier']}", json=details(name="Nepal Supply", kind="supplier", phone="1")
        ).status_code
        == 403
    )
    assert contact(client, trading["customer"])["kind"] == "customer"


def test_warehouse_and_viewer_staff_cannot_edit_contacts(client, trading):
    for role, email in [("Warehouse", "store@test.np"), ("Viewer", "viewer@test.np")]:
        assert (
            staff(client, role, email)
            .put(f"/api/v1/contacts/{trading['customer']}", json=details(name="Changed"))
            .status_code
            == 403
        )
    assert contact(client, trading["customer"])["name"] == "Pokhara Stores"


def test_a_contact_with_transactions_can_only_widen_its_type(client, trading):
    post_doc(
        client, "opening_stock", trading, [{"product_id": trading["product"], "quantity": "5", "unit_price": "1000"}]
    )
    post_doc(
        client,
        "sale",
        trading,
        [{"product_id": trading["product"], "quantity": "1", "unit_price": "1500"}],
        contact_id=trading["customer"],
    )
    r = client.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="supplier"))
    assert r.status_code == 422
    assert "Customer and supplier" in r.json()["detail"]
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="both")).status_code == 200
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="customer")).status_code == 422
    assert contact(client, trading["customer"])["kind"] == "both"


def test_a_contact_without_transactions_can_change_type(client, trading):
    assert client.put(f"/api/v1/contacts/{trading['customer']}", json=details(kind="supplier")).status_code == 200
    assert contact(client, trading["customer"])["kind"] == "supplier"


def test_the_walk_in_customer_keeps_its_name(client):
    walk_in = client.post("/api/v1/contacts/walk-in").json()
    r = client.put(f"/api/v1/contacts/{walk_in['id']}", json=details(name="Counter buyer"))
    assert r.status_code == 422
    assert (
        client.put(
            f"/api/v1/contacts/{walk_in['id']}", json=details(name="Walk-in customer", kind="supplier")
        ).status_code
        == 422
    )
    assert (
        client.put(
            f"/api/v1/contacts/{walk_in['id']}", json=details(name="Walk-in customer", credit_days=0, address="Counter")
        ).status_code
        == 200
    )
    assert client.post("/api/v1/contacts/walk-in").json()["id"] == walk_in["id"]
