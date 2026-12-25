"""A stock movement can't be posted before the latest one (moving average cost); the way out must be clear."""

import uuid
from datetime import date, timedelta

from conftest import post_doc


def test_backdated_sale_names_the_date_and_posts_once_moved_to_it(client, trading):
    today = date.today()
    post_doc(
        client,
        "goods_receipt",
        trading,
        [{"product_id": trading["product"], "quantity": "10", "unit_price": "1000", "tax_rate": "0"}],
        contact_id=trading["supplier"],
    )
    assert client.get("/api/v1/me").json()["company"]["last_stock_date"] == today.isoformat()

    r = client.post(
        "/api/v1/documents",
        json={
            "kind": "sale",
            "date": (today - timedelta(days=3)).isoformat(),
            "contact_id": trading["customer"],
            "warehouse_id": trading["warehouse"],
            "lines": [{"product_id": trading["product"], "quantity": "2", "unit_price": "1500", "tax_rate": "0"}],
        },
    )
    assert r.status_code == 201, r.text
    sale = r.json()

    def post():
        return client.post(f"/api/v1/documents/{sale['id']}/post", headers={"Idempotency-Key": str(uuid.uuid4())})

    refused = post()
    assert refused.status_code == 409
    assert today.isoformat() in refused.json()["detail"]

    moved = client.patch(
        f"/api/v1/documents/{sale['id']}", json={"date": today.isoformat()}, headers={"If-Match": str(sale["version"])}
    )
    assert moved.status_code == 200, moved.text
    assert post().status_code == 200


def test_me_has_no_stock_date_before_any_stock_moves(client, trading):
    assert client.get("/api/v1/me").json()["company"]["last_stock_date"] is None
