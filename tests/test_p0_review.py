"""P0 findings from the 15 Dec 2026 product review (Hisaab-Agent-Handoff.md, page 7).

Each test uses a throwaway company with invented records. FIN-04: a period that lost money must
be called a loss wherever the result is written out, not "Net profit" with a minus sign.
"""

import csv
import io

from openpyxl import load_workbook

from tests.test_qa_audit import post


def _profit_csv(client):
    return list(csv.DictReader(io.StringIO(client.get("/api/v1/reports/export?kind=profit").text)))


def _workbook_result(client):
    wb = load_workbook(io.BytesIO(client.get("/api/v1/exports/workbook").content))
    last = [list(r) for r in wb["Profit and loss"].iter_rows(values_only=True) if any(c is not None for c in r)][-1]
    return last[0], last[-1]


def test_fin_04_loss_is_labelled_net_loss_in_csv_and_workbook(client, trading):
    post(client, {"kind": "expense", "date": trading["date"], "amount": "750", "account": "1000"})
    result = _profit_csv(client)[-1]
    assert result["name"] == "Net loss", result
    assert result["amount"] == "-750.00", result  # the sign stays, so spreadsheets still add up
    label, amount = _workbook_result(client)
    assert label == "Net loss" and amount == -750, (label, amount)


def test_fin_04_zero_and_positive_periods_stay_net_profit(client, trading):
    assert _profit_csv(client)[-1]["name"] == "Net profit"  # nothing recorded: zero
    assert _workbook_result(client)[0] == "Net profit"


# ---------------------------------------------------------------- FIN-02: a quote is not money owed


def test_fin_02_unconverted_quote_reports_nothing_outstanding(client, trading):
    from tests.test_quote_advance import quote, receipt, svc

    q = quote(client, trading, svc(client), "8800")
    receipt(client, trading, "2000", q["id"])
    shown = client.get(f"/api/v1/documents/{q['id']}").json()
    assert shown["total"] == "8800.00" and shown["outstanding"] == "0.00", shown  # no invoice, so no receivable
    assert shown["advance_paid"] == "2000.00"
    listed = [d for d in client.get("/api/v1/documents?kind=quotation").json() if d["id"] == q["id"]]
    assert listed and listed[0]["outstanding"] == "0.00"
    statement = client.get(f"/api/v1/contacts/{trading['customer']}/statement").json()
    assert all(row["document_id"] != q["id"] for row in statement.get("aging", []))


def test_fin_02_converting_once_creates_the_receivable(client, trading):
    from tests.test_quote_advance import invoice_from, quote, receipt, svc

    q = quote(client, trading, svc(client), "8800")
    receipt(client, trading, "2000", q["id"])
    inv = invoice_from(client, trading, q)
    assert inv["outstanding"] == "6800.00"
    assert client.get(f"/api/v1/documents/{q['id']}").json()["outstanding"] == "0.00"


# ---------------------------------------------------------------- FIN-01: a stock reduction shows its cost and direction


def _reduced_paper(client, trading):
    from tests.conftest import post_doc

    r = client.post(
        "/api/v1/products", json={"name": "Art paper A3", "sku": "ART-A3", "unit": "sheet", "sale_price": "30"}
    )
    paper = r.json()["id"]
    post_doc(
        client,
        "goods_receipt",
        trading,
        contact_id=trading["supplier"],
        lines=[{"product_id": paper, "quantity": "4400", "unit_price": "18"}],
    )
    return post_doc(
        client, "stock_adjustment", trading, adjustment="decrease", lines=[{"product_id": paper, "quantity": "4400"}]
    )


def test_fin_01_reduction_records_cost_and_direction(client, trading):
    adj = _reduced_paper(client, trading)
    line = adj["payload"]["lines"][0]
    assert adj["total"] == "79200.00" and line["cost"] == "79200.00", adj
    assert adj["payload"]["adjustment"] == "decrease"


def test_fin_01_printed_adjustment_shows_unit_cost_value_and_reduction(client, trading):
    from pypdf import PdfReader

    adj = _reduced_paper(client, trading)
    r = client.get(f"/api/v1/documents/{adj['id']}/pdf")
    assert r.status_code == 200, r.text
    text = " ".join(page.extract_text() for page in PdfReader(io.BytesIO(r.content)).pages)
    assert "Stock reduced" in text, text
    assert "18.00" in text and "79,200.00" in text, text  # unit cost and value, not 0.00


def test_fin_01_workbook_carries_the_signed_adjustment_value(client, trading):
    adj = _reduced_paper(client, trading)
    ws = load_workbook(io.BytesIO(client.get("/api/v1/exports/workbook").content))["Transaction lines"]
    header = [c.value for c in ws[1]]
    col = header.index("Stock adjustment value (Rs.)")
    row = next(r for r in ws.iter_rows(min_row=2, values_only=True) if r[1] == adj["number"])
    assert row[col] == -79200, row


# ---------------------------------------------------------------- CAT-01: a draft names its products


def _draft_sale(client, trading, product_id, unit="base"):
    return client.post(
        "/api/v1/documents",
        json={
            "kind": "sale",
            "date": trading["date"],
            "warehouse_id": trading["warehouse"],
            "contact_id": trading["customer"],
            "lines": [{"product_id": product_id, "quantity": "2", "unit_price": "1500", "unit": unit}],
        },
    )


def test_cat_01_saved_draft_returns_product_name_and_unit(client, trading):
    r = _draft_sale(client, trading, trading["product"])
    assert r.status_code == 201, r.text
    for doc in [
        client.get(f"/api/v1/documents/{r.json()['id']}").json(),
        next(d for d in client.get("/api/v1/documents?kind=sale").json() if d["id"] == r.json()["id"]),
    ]:
        line = doc["payload"]["lines"][0]
        assert line["name"] == "Rice 25kg" and line["sku"] == "RICE25" and line["unit_label"] == "bag", line
        assert not line.get("missing_product")


def test_cat_01_renamed_product_shows_its_current_name_on_the_draft(client, trading):
    r = _draft_sale(client, trading, trading["product"])
    product = client.get(f"/api/v1/products").json()
    body = next(p for p in product if p["id"] == trading["product"])
    body = {k: v for k, v in body.items() if k not in {"id", "stock", "value", "average_cost", "on_hand"}}
    assert (
        client.put(f"/api/v1/products/{trading['product']}", json={**body, "name": "Rice 25kg (Jeera)"}).status_code
        == 200
    )
    line = client.get(f"/api/v1/documents/{r.json()['id']}").json()["payload"]["lines"][0]
    assert line["name"] == "Rice 25kg (Jeera)", line


def test_cat_01_unknown_product_is_refused_not_swapped(client, trading):
    r = _draft_sale(client, trading, "00000000-0000-0000-0000-000000000000")
    assert r.status_code in {404, 422}, r.text


# ---------------------------------------------------------------- FIN-03: no recorded cost is not a 100% margin


def test_fin_03_service_without_cost_shows_no_margin_claim(client, trading):
    from tests.conftest import post_doc
    from tests.test_quote_advance import svc

    service = svc(client)
    post_doc(
        client,
        "sale",
        trading,
        contact_id=trading["customer"],
        lines=[{"product_id": service, "quantity": "1", "unit_price": "1500"}],
    )
    row = next(r for r in client.get("/api/v1/reports/margins").json() if r["id"] == service)
    assert row["revenue"] == "1500.00" and row["cost_complete"] is False, row
    assert row["profit"] is None and row["margin"] is None, row  # not 1500 profit at 100%


def test_fin_03_stock_item_with_recorded_cost_keeps_its_margin(client, trading):
    from tests.conftest import post_doc

    post_doc(
        client,
        "goods_receipt",
        trading,
        contact_id=trading["supplier"],
        lines=[{"product_id": trading["product"], "quantity": "10", "unit_price": "1000"}],
    )
    post_doc(
        client,
        "sale",
        trading,
        contact_id=trading["customer"],
        lines=[{"product_id": trading["product"], "quantity": "2", "unit_price": "1500"}],
    )
    row = next(r for r in client.get("/api/v1/reports/margins").json() if r["id"] == trading["product"])
    assert (
        row["cost_complete"] is True
        and row["cost"] == "2000.00"
        and row["profit"] == "1000.00"
        and row["margin"] == "33.33"
    ), row


def test_fin_03_export_leaves_unknown_margin_blank(client, trading):
    from tests.conftest import post_doc
    from tests.test_quote_advance import svc

    service = svc(client)
    post_doc(
        client,
        "sale",
        trading,
        contact_id=trading["customer"],
        lines=[{"product_id": service, "quantity": "1", "unit_price": "1500"}],
    )
    rows = list(csv.DictReader(io.StringIO(client.get("/api/v1/reports/export?kind=margins").text)))
    row = next(r for r in rows if r["id"] == service)
    assert row["profit"] == "" and row["margin"] == "" and row["cost_complete"] in {"False", "false"}, row


def test_cat_01_a_draft_saved_back_as_loaded_is_accepted(client, trading):
    """The editor loads a draft and saves its lines back: the names the API added must not be rejected."""
    r = _draft_sale(client, trading, trading["product"])
    shown = client.get(f"/api/v1/documents/{r.json()['id']}").json()
    lines = [{**x, "unit_price": "1600"} for x in shown["payload"]["lines"]]
    saved = client.patch(
        f"/api/v1/documents/{shown['id']}", json={"lines": lines}, headers={"If-Match": str(shown["version"])}
    )
    assert saved.status_code == 200, saved.text
    line = saved.json()["payload"]["lines"][0]
    assert line["unit_price"] == "1600" and line["name"] == "Rice 25kg", line
