"""Stock movements and their weighted-average cost."""

from fastapi import HTTPException
from sqlalchemy import select
from .. import models as m
from .core import ZERO, money


def change_stock(db, tenant_id, doc, product_id, warehouse_id, quantity, value):
    stock = db.scalar(
        select(m.Stock).where(
            m.Stock.tenant_id == tenant_id, m.Stock.product_id == product_id, m.Stock.warehouse_id == warehouse_id
        )
    )
    if stock is None:
        stock = m.Stock(
            tenant_id=tenant_id, product_id=product_id, warehouse_id=warehouse_id, quantity=ZERO, value=ZERO
        )
        db.add(stock)
    new_quantity = stock.quantity + quantity
    new_value = money(stock.value + value)
    if new_quantity < 0 or new_value < 0:
        raise HTTPException(409, "Insufficient stock or stock value. Check the warehouse and quantity.")
    if not new_quantity and new_value:
        raise HTTPException(409, "Stock quantity and value would disagree")
    stock.quantity, stock.value = new_quantity, new_value
    db.add(
        m.StockMovement(
            tenant_id=tenant_id,
            document_id=doc.id,
            product_id=product_id,
            warehouse_id=warehouse_id,
            date=doc.date,
            quantity=quantity,
            value=money(value),
        )
    )


def stock_cost(db, tenant_id, product_id, warehouse_id, quantity):
    stock = db.scalar(
        select(m.Stock).where(
            m.Stock.tenant_id == tenant_id, m.Stock.product_id == product_id, m.Stock.warehouse_id == warehouse_id
        )
    )
    if stock is None or stock.quantity < quantity:
        raise HTTPException(409, "Insufficient stock. Receive stock before posting this transaction.")
    return stock.value if stock.quantity == quantity else money(stock.value / stock.quantity * quantity)
