"""A part-paid sale keeps the money paid now as a payment draft linked to it (issue #86)."""

import uuid

from conftest import post_doc


def draft(client, payload):
    r = client.post("/api/v1/documents", json=payload)
    assert r.status_code == 201, r.text
    return r.json()


def post(client, doc_id):
    return client.post(f"/api/v1/documents/{doc_id}/post", headers={"Idempotency-Key": str(uuid.uuid4())})


def test_paid_now_draft_waits_for_its_sale_then_settles_it(client, trading):
    post_doc(
        client,
        "goods_receipt",
        trading,
        [{"product_id": trading["product"], "quantity": "10", "unit_price": "1000", "tax_rate": "0"}],
        contact_id=trading["supplier"],
    )
    sale = draft(
        client,
        {
            "kind": "sale",
            "date": trading["date"],
            "contact_id": trading["customer"],
            "warehouse_id": trading["warehouse"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500", "tax_rate": "0"}],
        },
    )
    paid_now = draft(
        client,
        {
            "kind": "receipt",
            "date": trading["date"],
            "contact_id": trading["customer"],
            "reference_id": sale["id"],
            "amount": "1000",
            "account": "1010",
        },
    )

    early = post(client, paid_now["id"])
    assert early.status_code == 409
    assert "Post the sale first" in early.text

    assert post(client, sale["id"]).status_code == 200
    assert post(client, paid_now["id"]).status_code == 200
    settled = client.get(f"/api/v1/documents/{sale['id']}").json()
    assert float(settled["outstanding"]) == 2000
