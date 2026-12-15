"""Several sizes on one line for products priced by area (flex, vinyl, banners)."""

import uuid
from decimal import Decimal as D
from io import BytesIO
from pypdf import PdfReader
from conftest import post_doc

SIZES = [
    {"width": "4", "height": "4", "dim": "ft", "copies": 2, "discount": "20"},
    {"width": "8", "height": "3", "dim": "ft", "copies": 1, "discount": "0"},
    {"width": "15", "height": "4", "dim": "ft", "copies": 3, "discount": "0"},
]


def flex(client, area_unit="sqft"):
    r = client.post(
        "/api/v1/products",
        json={
            "name": "Flex with sticker",
            "sku": f"FLX-{area_unit}",
            "unit": "sq ft" if area_unit == "sqft" else "sq m",
            "sale_price": "60",
            "track_stock": False,
            "pricing": {"method": "area", "area_unit": area_unit},
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


def sale(client, t, product, sizes, **line):
    return {
        "kind": "sale",
        "date": t["date"],
        "warehouse_id": t["warehouse"],
        "contact_id": t["customer"],
        "lines": [
            {
                "product_id": product,
                "quantity": line.pop("quantity", "1"),
                "unit_price": "60",
                "discount": line.pop("discount", "0"),
                "sizes": sizes,
                **line,
            }
        ],
    }


def save(client, body):
    return client.post("/api/v1/documents", json=body)


def post(client, body):
    r = save(client, body)
    assert r.status_code == 201, r.text
    r = client.post(f"/api/v1/documents/{r.json()['id']}/post", headers={"Idempotency-Key": str(uuid.uuid4())})
    assert r.status_code == 200, r.text
    return r.json()


def test_sizes_set_the_lines_quantity_discount_and_total(client, trading):
    doc = post(client, sale(client, trading, flex(client), SIZES, quantity="999", discount="500"))
    line = doc["payload"]["lines"][0]
    # 4×4×2 = 32, 8×3 = 24, 15×4×3 = 180: 236 sq ft at Rs 60 = 14,160, less Rs 20.
    assert D(line["quantity"]) == 236
    assert D(line["discount"]) == 20
    assert doc["total"] == "14140.00"
    assert [s["copies"] for s in line["sizes"]] == [2, 1, 3]


def test_draft_keeps_its_sizes_for_editing(client, trading):
    r = save(client, sale(client, trading, flex(client), SIZES))
    assert r.status_code == 201, r.text
    again = client.get(f"/api/v1/documents/{r.json()['id']}").json()
    assert len(again["payload"]["lines"][0]["sizes"]) == 3
    assert D(again["payload"]["lines"][0]["quantity"]) == 236


def test_inches_and_metric_sizes_convert_to_the_products_unit(client, trading):
    doc = post(client, sale(client, trading, flex(client), [{"width": "36", "height": "24", "dim": "in", "copies": 1}]))
    assert D(doc["payload"]["lines"][0]["quantity"]) == 6
    doc = post(
        client,
        sale(client, trading, flex(client, "sqm"), [{"width": "150", "height": "100", "dim": "cm", "copies": 2}]),
    )
    assert D(doc["payload"]["lines"][0]["quantity"]) == 3


def test_sizes_are_checked(client, trading):
    product = flex(client)
    cases = {
        "mixed units": [
            {"width": "4", "height": "4", "dim": "ft", "copies": 1},
            {"width": "1", "height": "1", "dim": "m", "copies": 1},
        ],
        "metric on sq ft": [{"width": "1", "height": "1", "dim": "m", "copies": 1}],
        "too small": [{"width": "0.01", "height": "0.01", "dim": "in", "copies": 1}],
        "discount above value": [{"width": "1", "height": "1", "dim": "ft", "copies": 1, "discount": "61"}],
        "zero copies": [{"width": "1", "height": "1", "dim": "ft", "copies": 0}],
        "too many rows": [{"width": "1", "height": "1", "dim": "ft", "copies": 1}] * 51,
    }
    for name, sizes in cases.items():
        r = save(client, sale(client, trading, product, sizes))
        assert r.status_code == 422, (name, r.text)


def test_sizes_only_on_area_priced_products_and_sales(client, trading):
    r = save(client, sale(client, trading, trading["product"], SIZES))
    assert r.status_code == 422 and "size" in r.text.lower()
    body = sale(client, trading, flex(client), SIZES)
    body.update(kind="purchase_order", contact_id=trading["supplier"])
    assert save(client, body).status_code == 422


def pdf_text(client, doc_id, path="pdf"):
    r = client.get(f"/api/v1/documents/{doc_id}/{path}")
    assert r.status_code == 200, r.text
    return "\n".join(p.extract_text() for p in PdfReader(BytesIO(r.content)).pages)


def test_pdf_prints_one_row_per_size_with_its_amount(client, trading):
    body = sale(client, trading, flex(client), SIZES)
    draft = save(client, body).json()
    draft_text = pdf_text(client, draft["id"])
    doc = post(client, body)
    for text in [pdf_text(client, doc["id"]), draft_text]:
        for row in [
            "4 × 4 ft × 2 copies = 32 sq ft",
            "8 × 3 ft = 24 sq ft",
            "15 × 4 ft × 3 copies = 180 sq ft",
            "1,900.00",
            "1,440.00",
            "10,800.00",
            "14,140.00",
        ]:
            assert row in text, row


def test_job_ticket_lists_sizes_without_prices(client, trading):
    doc = save(client, sale(client, trading, flex(client), SIZES)).json()
    text = pdf_text(client, doc["id"], "ticket")
    assert "4 × 4 ft × 2 copies" in text and "15 × 4 ft × 3 copies" in text
    assert "1,440.00" not in text and "60.00" not in text
