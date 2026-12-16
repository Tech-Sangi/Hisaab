"""A draft's PDF is for checking a bill on paper before posting it: same figures as the posted bill, clearly marked as a draft."""

import uuid
from io import BytesIO
from pypdf import PdfReader


def vat_company(client):
    assert client.put("/api/v1/company", json={"name": "Test Traders", "vat_registered": True}).status_code == 200


def draft(client, t, **data):
    body = {"date": t["date"], "warehouse_id": t["warehouse"], **data}
    r = client.post("/api/v1/documents", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def pdf_text(client, doc_id):
    r = client.get(f"/api/v1/documents/{doc_id}/pdf")
    assert r.status_code == 200, r.text
    return r, "\n".join(page.extract_text() for page in PdfReader(BytesIO(r.content)).pages)


SALE_LINES = [
    {
        "product_id": None,
        "quantity": "2",
        "unit_price": "565",
        "discount": "30",
        "tax_rate": "13",
        "description": "Matte finish",
    }
]


def sale_lines(t):
    return [{**SALE_LINES[0], "product_id": t["product"]}]


def test_draft_sale_pdf_shows_the_amounts_the_posted_bill_will_have(client, trading):
    vat_company(client)
    doc = draft(client, trading, kind="sale", contact_id=trading["customer"], lines=sale_lines(trading))
    _, text = pdf_text(client, doc["id"])
    # 2 × 565 − 30 = 1,100 taxable; 13% VAT 143; total 1,243.
    for expected in ["Rice 25kg", "Matte finish", "565.00", "1,100.00", "143.00", "1,243.00"]:
        assert expected in text, expected


def test_draft_pdf_prices_include_vat_split(client, trading):
    vat_company(client)
    doc = draft(
        client,
        trading,
        kind="sale",
        contact_id=trading["customer"],
        prices_include_vat=True,
        lines=[{"product_id": trading["product"], "quantity": "1", "unit_price": "1530", "tax_rate": "13"}],
    )
    _, text = pdf_text(client, doc["id"])
    for expected in ["1,353.98", "176.02", "1,530.00", "Prices include 13% VAT"]:
        assert expected in text, expected


def test_draft_pdf_is_marked_as_a_draft_on_every_page_and_in_its_name(client, trading):
    ids = [
        client.post(
            "/api/v1/products",
            json={"name": f"Card stock {n}", "sku": f"CARD{n}", "unit": "piece", "sale_price": "100"},
        ).json()["id"]
        for n in range(40)
    ]
    lines = [{"product_id": pid, "quantity": "1", "unit_price": "100"} for pid in ids]
    doc = draft(client, trading, kind="sale", contact_id=trading["customer"], lines=lines)
    r, text = pdf_text(client, doc["id"])
    pages = PdfReader(BytesIO(r.content)).pages
    assert len(pages) > 1
    for page in pages:
        assert "DRAFT" in page.extract_text()
    assert "NOT A FINAL TRANSACTION" in text.upper()
    assert "Total (NPR)" in text and "4,000.00" in text
    # No signature or payment lines on something that is not yet a bill.
    assert "Received by" not in text and "Balance due" not in text
    assert "DRAFT" in r.headers["content-disposition"]


def test_draft_receipt_pdf_shows_its_amount(client, trading):
    doc = draft(client, trading, kind="receipt", contact_id=trading["customer"], amount="2500")
    _, text = pdf_text(client, doc["id"])
    assert "2,500.00" in text and "DRAFT" in text


def test_posted_pdf_is_not_marked_as_a_draft(client, trading):
    vat_company(client)
    from conftest import post_doc

    post_doc(
        client,
        "opening_stock",
        trading,
        lines=[{"product_id": trading["product"], "quantity": "10", "unit_price": "400"}],
    )
    doc = draft(client, trading, kind="sale", contact_id=trading["customer"], lines=sale_lines(trading))
    draft_text = pdf_text(client, doc["id"])[1]
    r = client.post(f"/api/v1/documents/{doc['id']}/post", headers={"Idempotency-Key": str(uuid.uuid4())})
    assert r.status_code == 200, r.text
    r, text = pdf_text(client, doc["id"])
    assert "DRAFT" not in text.upper()
    assert "DRAFT" not in r.headers["content-disposition"]
    # The draft showed the same figures the posted bill now has.
    for figure in ["1,100.00", "143.00", "1,243.00"]:
        assert figure in text and figure in draft_text, figure
