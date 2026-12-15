"""Undoing a money move or a stock transfer, and the cash a warehouse can hand over."""

import uuid
from collections import defaultdict
from decimal import Decimal as D
from sqlalchemy import select
from api import models as m
from api.reports import summary
from tests.test_warehouse_books import cash_move, draft, lines_of, post, try_post, two_warehouses  # noqa: F401 (fixture)


def reverse(client, doc_id):
    return client.post(f"/api/v1/documents/{doc_id}/reverse", headers={"Idempotency-Key": str(uuid.uuid4())})


def cash(client, warehouse, account="1000"):
    with client.app.state.session_factory() as db:
        return sum(
            (
                x.debit - x.credit
                for x in db.scalars(
                    select(m.LedgerLine).where(m.LedgerLine.account == account, m.LedgerLine.warehouse_id == warehouse)
                )
            ),
            D("0"),
        )


def stock(client, product, warehouse):
    with client.app.state.session_factory() as db:
        row = db.scalar(select(m.Stock).where(m.Stock.product_id == product, m.Stock.warehouse_id == warehouse))
        return (row.quantity, row.value) if row else (D("0"), D("0"))


def books_hold(client):
    with client.app.state.session_factory() as db:
        tenant = db.scalars(select(m.Tenant)).first()
        checks = summary(db, tenant.id)["checks"]
    assert checks["journal_balanced"] and checks["inventory_reconciled"], checks


def by_side(client, doc_id):
    sides = defaultdict(D)
    for account, debit, credit, warehouse in lines_of(client, doc_id):
        sides[(warehouse, account)] += debit - credit
    return sides


def test_money_move_between_warehouses_is_undone_line_for_line(client, two_warehouses):
    w = two_warehouses
    move = post(client, cash_move(w))
    before = {side: cash(client, w[side]) for side in ("ktm", "pkr")}
    r = reverse(client, move["id"])
    assert r.status_code == 200, r.text
    undo = r.json()
    assert undo["kind"] == "journal" and undo["reference_id"] == move["id"]
    assert by_side(client, undo["id"]) == {key: -value for key, value in by_side(client, move["id"]).items()}
    assert cash(client, w["ktm"]) == before["ktm"] + D("10000") and cash(client, w["pkr"]) == before["pkr"] - D("10000")
    assert client.get(f"/api/v1/documents/{move['id']}").json()["reversed_by"] == undo["id"]
    assert move["id"] in {d["id"] for d in client.get("/api/v1/documents").json() if d.get("reversed_by") == undo["id"]}
    again = reverse(client, move["id"])
    assert again.status_code == 409 and "already been reversed" in again.json()["detail"]
    books_hold(client)


def test_deposit_inside_a_warehouse_is_undone(client, two_warehouses):
    w = two_warehouses
    move = post(
        client,
        {
            "kind": "cash_transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "from_account": "1000",
            "to_account": "1010",
            "amount": "2500",
        },
    )
    r = reverse(client, move["id"])
    assert r.status_code == 200, r.text
    assert cash(client, w["pkr"]) == D("20000.00") and cash(client, w["pkr"], "1010") == D("0")
    books_hold(client)


def test_cannot_move_more_cash_than_the_warehouse_holds(client, two_warehouses):
    w = two_warehouses
    r = try_post(client, draft(client, cash_move(w, amount="20000.01"))["id"])
    assert r.status_code == 422, r.text
    assert r.json()["detail"].startswith(
        "Kathmandu warehouse has Rs 20,000.00 cash in hand in its books, so it can't hand over Rs 20,000.01."
    )
    assert post(client, cash_move(w, amount="20000"))["number"].startswith("MV-")  # all of it is fine
    assert cash(client, w["ktm"]) == D("0")


def test_bank_may_go_overdrawn(client, two_warehouses):
    w = two_warehouses
    move = post(
        client,
        {
            "kind": "cash_transfer",
            "date": w["date"],
            "warehouse_id": w["ktm"],
            "from_account": "1010",
            "to_account": "1000",
            "amount": "5000",
        },
    )
    assert move["number"].startswith("MV-")
    assert cash(client, w["ktm"], "1010") == D("-5000.00")


def test_cannot_undo_a_move_once_the_cash_is_spent(client, two_warehouses):
    w = two_warehouses
    move = post(client, cash_move(w))  # Pokhara now holds 30,000
    post(
        client,
        {
            "kind": "expense",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "amount": "25000",
            "expense_account": "6200",
            "account": "1000",
        },
    )
    r = reverse(client, move["id"])
    assert r.status_code == 422, r.text
    assert r.json()["detail"].startswith("Pokhara warehouse has Rs 5,000.00 cash in hand")
    assert client.get(f"/api/v1/documents/{move['id']}").json()["reversed_by"] is None


def test_stock_transfer_is_sent_back(client, two_warehouses):
    w = two_warehouses
    sent = post(
        client,
        {
            "kind": "transfer",
            "date": w["date"],
            "warehouse_id": w["ktm"],
            "destination_id": w["pkr"],
            "lines": [{"product_id": w["product"], "quantity": "5"}],
        },
    )
    assert stock(client, w["product"], w["ktm"])[0] == D("15") and stock(client, w["product"], w["pkr"])[0] == D("25")
    r = reverse(client, sent["id"])
    assert r.status_code == 200, r.text
    back = r.json()
    assert back["kind"] == "transfer" and back["reference_id"] == sent["id"] and back["warehouse_id"] == w["pkr"]
    assert back["payload"]["destination_id"] == w["ktm"] and back["number"].startswith("TR-")
    assert stock(client, w["product"], w["ktm"]) == (D("20"), D("4300.00")) and stock(
        client, w["product"], w["pkr"]
    ) == (D("20"), D("4300.00"))
    assert client.get(f"/api/v1/documents/{sent['id']}").json()["reversed_by"] == back["id"]
    assert reverse(client, sent["id"]).status_code == 409
    undo_the_undo = reverse(client, back["id"])
    assert undo_the_undo.status_code == 422 and "already sends goods back" in undo_the_undo.json()["detail"]
    books_hold(client)


def test_cannot_send_back_goods_already_sold(client, two_warehouses):
    w = two_warehouses
    sent = post(
        client,
        {
            "kind": "transfer",
            "date": w["date"],
            "warehouse_id": w["ktm"],
            "destination_id": w["pkr"],
            "lines": [{"product_id": w["product"], "quantity": "5"}],
        },
    )
    post(
        client,
        {
            "kind": "sale",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "lines": [{"product_id": w["product"], "quantity": "23", "unit_price": "1500"}],
        },
    )
    r = reverse(client, sent["id"])
    assert r.status_code in (409, 422), r.text
    assert stock(client, w["product"], w["pkr"])[0] == D("2") and stock(client, w["product"], w["ktm"])[0] == D("15")
    assert client.get(f"/api/v1/documents/{sent['id']}").json()["reversed_by"] is None


def test_a_hand_made_return_transfer_must_mirror_the_original(client, two_warehouses):
    w = two_warehouses
    sent = post(
        client,
        {
            "kind": "transfer",
            "date": w["date"],
            "warehouse_id": w["ktm"],
            "destination_id": w["pkr"],
            "lines": [{"product_id": w["product"], "quantity": "5"}],
        },
    )
    partial = draft(
        client,
        {
            "kind": "transfer",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "destination_id": w["ktm"],
            "reference_id": sent["id"],
            "lines": [{"product_id": w["product"], "quantity": "4"}],
        },
    )
    r = try_post(client, partial["id"])
    assert r.status_code == 422 and "exactly the same goods back" in r.json()["detail"]


def test_only_moves_and_payments_can_be_reversed(client, two_warehouses):
    w = two_warehouses
    invoice = post(
        client,
        {
            "kind": "sale",
            "date": w["date"],
            "warehouse_id": w["pkr"],
            "contact_id": w["customer"],
            "lines": [{"product_id": w["product"], "quantity": "1", "unit_price": "1500"}],
        },
    )
    r = reverse(client, invoice["id"])
    assert r.status_code == 422 and "money move or stock transfer" in r.json()["detail"]
