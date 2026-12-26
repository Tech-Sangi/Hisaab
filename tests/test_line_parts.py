"""Named sizes, kinds of one product on a line (birthday card, entry card), and service charges typed on the spot."""

import uuid
from decimal import Decimal as D
from io import BytesIO
from pypdf import PdfReader


def product(client, **extra):
    r = client.post(
        "/api/v1/products",
        json={"name": "Card", "sku": f"C-{uuid.uuid4().hex[:6]}", "sale_price": "20", "track_stock": False, **extra},
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def sale(t, *lines, kind="sale"):
    return {
        "kind": kind,
        "date": t["date"],
        "warehouse_id": t["warehouse"],
        "contact_id": t["customer"],
        "lines": list(lines),
    }


def post(client, body):
    r = client.post("/api/v1/documents", json=body)
    assert r.status_code == 201, r.text
    r = client.post(f"/api/v1/documents/{r.json()['id']}/post", headers={"Idempotency-Key": str(uuid.uuid4())})
    assert r.status_code == 200, r.text
    return r.json()


def pdf_text(client, doc_id):
    r = client.get(f"/api/v1/documents/{doc_id}/pdf")
    assert r.status_code == 200, r.text
    return "\n".join(p.extract_text() for p in PdfReader(BytesIO(r.content)).pages)


KINDS = [{"label": "Birthday card", "copies": 20}, {"label": "Entry card", "copies": 50}]


def test_kinds_set_the_quantity_and_print_one_row_each(client, trading):
    card = product(client)
    doc = post(client, sale(trading, {"product_id": card, "quantity": "999", "unit_price": "20", "pieces": KINDS}))
    line = doc["payload"]["lines"][0]
    # 20 + 50 cards at Rs 20.
    assert D(line["quantity"]) == 70
    assert doc["total"] == "1400.00"
    assert [x["label"] for x in line["pieces"]] == ["Birthday card", "Entry card"]
    text = pdf_text(client, doc["id"])
    assert "Birthday card × 20" in text and "400.00" in text
    assert "Entry card × 50" in text and "1,000.00" in text


def test_kinds_are_checked(client, trading):
    card = product(client)
    bad = [
        ({"pieces": [{"label": "", "copies": 2}]}, 422),
        ({"pieces": [{"label": "Birthday", "copies": 0}]}, 422),
        ({"pieces": KINDS, "unit": "pack"}, 422),
    ]
    for extra, status in bad:
        r = client.post(
            "/api/v1/documents", json=sale(trading, {"product_id": card, "quantity": "1", "unit_price": "20", **extra})
        )
        assert r.status_code == status, (extra, r.text)
    # Only on sales and quotations, and not on a product priced by size.
    r = client.post(
        "/api/v1/documents",
        json={
            **sale(trading, {"product_id": card, "quantity": "1", "unit_price": "20", "pieces": KINDS}),
            "kind": "purchase_order",
            "contact_id": trading["supplier"],
        },
    )
    assert r.status_code == 422
    flex = product(client, pricing={"method": "area", "area_unit": "sqft"})
    r = client.post(
        "/api/v1/documents",
        json=sale(trading, {"product_id": flex, "quantity": "1", "unit_price": "20", "pieces": KINDS}),
    )
    assert r.status_code == 422
    assert "size" in r.json()["detail"].lower()


def test_sizes_can_be_named_and_print_their_name(client, trading):
    flex = product(client, name="Flex", pricing={"method": "area", "area_unit": "sqft"})
    sizes = [{"label": "Front banner", "width": "3", "height": "2", "dim": "ft", "copies": 40}]
    doc = post(client, sale(trading, {"product_id": flex, "quantity": "1", "unit_price": "20", "sizes": sizes}))
    line = doc["payload"]["lines"][0]
    assert D(line["quantity"]) == 240 and line["sizes"][0]["label"] == "Front banner"
    assert "Front banner: 3 × 2 ft × 40 copies" in pdf_text(client, doc["id"])


def test_a_service_charge_needs_only_a_name_and_amount(client, trading):
    card = product(client)
    doc = post(
        client,
        sale(
            trading,
            {"product_id": card, "quantity": "100", "unit_price": "20"},
            {"charge_name": "Design fee", "quantity": "1", "unit_price": "500"},
            {"charge_name": "Delivery", "quantity": "1", "unit_price": "150"},
        ),
    )
    assert doc["total"] == "2650.00"
    names = [x["name"] for x in doc["payload"]["lines"]]
    assert names == ["Card", "Design fee", "Delivery"]
    # Both charges sit on one built-in service item that holds no stock.
    charge_ids = {x["product_id"] for x in doc["payload"]["lines"][1:]}
    assert len(charge_ids) == 1
    item = next(p for p in client.get("/api/v1/products").json() if p["id"] in charge_ids)
    assert item["name"] == "Service charge" and item["track_stock"] is False
    text = pdf_text(client, doc["id"])
    assert "Design fee" in text and "Delivery" in text


def test_a_charge_draft_keeps_its_name_when_edited(client, trading):
    r = client.post(
        "/api/v1/documents", json=sale(trading, {"charge_name": "Lamination", "quantity": "1", "unit_price": "80"})
    )
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["payload"]["lines"][0]["name"] == "Lamination"
    r = client.patch(
        f"/api/v1/documents/{doc['id']}",
        json={"lines": [{**doc["payload"]["lines"][0], "unit_price": "90"}]},
        headers={"If-Match": str(doc["version"])},
    )
    assert r.status_code == 200, r.text
    line = r.json()["payload"]["lines"][0]
    assert line["name"] == "Lamination" and D(line["unit_price"]) == 90


def test_charges_are_checked(client, trading):
    # A line needs a product or a charge name.
    r = client.post("/api/v1/documents", json=sale(trading, {"quantity": "1", "unit_price": "80"}))
    assert r.status_code == 422
    # A stocked product can't be renamed as a charge.
    r = client.post(
        "/api/v1/documents",
        json=sale(
            trading, {"product_id": trading["product"], "charge_name": "Free rice", "quantity": "1", "unit_price": "0"}
        ),
    )
    assert r.status_code == 422
    # Charges are for sales and quotations.
    body = {
        **sale(trading, {"charge_name": "Freight", "quantity": "1", "unit_price": "80"}),
        "kind": "purchase_order",
        "contact_id": trading["supplier"],
    }
    assert client.post("/api/v1/documents", json=body).status_code == 422
