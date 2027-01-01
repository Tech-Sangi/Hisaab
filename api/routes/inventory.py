"""Products, warehouses and stock."""

from decimal import Decimal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select

from .. import accounting as a, models as m, schemas as s
from .. import billing, products as pr
from ..deps import DB, USER, WAREHOUSE
from ..security import FINANCE, READ_COSTS, require

router = APIRouter()


@router.get("/api/v1/products")
def products(db: DB, user: USER):
    return [
        {
            "id": x.id,
            **{
                key: str(getattr(x, key)) if isinstance(getattr(x, key), Decimal) else getattr(x, key)
                for key in s.ProductIn.model_fields
            },
        }
        for x in db.scalars(select(m.Product).where(m.Product.tenant_id == user.tenant_id).order_by(m.Product.name))
    ]


@router.get("/api/v1/products/next-sku")
def product_next_sku(db: DB, user: USER, category: str = Query("General", max_length=80)):
    require(user, FINANCE | {"Warehouse"})
    return {"sku": pr.next_sku(db, user.tenant_id, pr.match_category(db, user.tenant_id, category))}


@router.post("/api/v1/products", status_code=201)
def add_product(data: s.ProductIn, db: DB, user: USER):
    require(user, FINANCE | {"Warehouse"})
    # Locked so two products saved together cannot be given the same generated SKU.
    pr.prepare(db, a.tenant_lock(db, user.tenant_id), data)
    if db.scalar(select(m.Product.id).where(m.Product.tenant_id == user.tenant_id, m.Product.sku == data.sku)):
        raise HTTPException(409, "Another product already uses this SKU")
    row = m.Product(tenant_id=user.tenant_id, **data.columns())
    db.add(row)
    db.flush()
    a.audit(db, user, "product.created", row.id)
    return {"id": row.id, **data.model_dump(mode="json")}


@router.put("/api/v1/products/{product_id}")
def update_product(product_id: str, data: s.ProductIn, db: DB, user: USER):
    require(user, FINANCE | {"Warehouse"})
    row = a.owned(db, m.Product, product_id, user.tenant_id)
    if row.builtin and data.track_stock:
        raise HTTPException(
            422,
            f"{row.name} holds the service charges typed on invoices, so it never keeps stock. Turn off Track stock.",
        )
    pr.prepare(db, a.tenant_lock(db, user.tenant_id), data, product_id=row.id)
    if row.track_stock and not data.track_stock:
        held = db.scalar(
            select(func.coalesce(func.sum(m.Stock.quantity), 0)).where(
                m.Stock.tenant_id == user.tenant_id, m.Stock.product_id == row.id
            )
        )
        if held and Decimal(held) != 0:
            raise HTTPException(
                422, "This product still has stock. Sell, return or adjust it to zero before making it a service."
            )
    if data.sku != row.sku and db.scalar(
        select(m.Product.id).where(m.Product.tenant_id == user.tenant_id, m.Product.sku == data.sku)
    ):
        raise HTTPException(409, "Another product already uses this SKU")
    for key, value in data.columns().items():
        setattr(row, key, value)
    db.flush()
    a.audit(db, user, "product.updated", row.id)
    return {"id": row.id, **data.model_dump(mode="json")}


@router.get("/api/v1/warehouses")
def warehouses(db: DB, user: USER):
    return [
        {"id": x.id, "name": x.name, "branch": x.branch}
        for x in db.scalars(
            select(m.Warehouse).where(m.Warehouse.tenant_id == user.tenant_id).order_by(m.Warehouse.name)
        )
    ]


@router.post("/api/v1/warehouses", status_code=201)
def add_warehouse(data: s.WarehouseIn, db: DB, user: USER):
    require(user, FINANCE)
    a.tenant_lock(db, user.tenant_id)
    billing.require_room(db, user.tenant_id, "warehouses")
    data.name = " ".join(data.name.split())
    key = data.name.lower()
    for existing in db.scalars(select(m.Warehouse.name).where(m.Warehouse.tenant_id == user.tenant_id)):
        if " ".join(existing.split()).lower() == key:
            raise HTTPException(409, f"A warehouse called “{existing}” already exists. Use a different name.")
    row = m.Warehouse(tenant_id=user.tenant_id, **data.model_dump())
    db.add(row)
    db.flush()
    a.audit(db, user, "warehouse.created", row.id)
    return {"id": row.id, **data.model_dump()}


@router.get("/api/v1/stock")
def stock(db: DB, user: USER, warehouse: WAREHOUSE):
    query = (
        select(m.Stock, m.Product, m.Warehouse)
        .join(m.Product, m.Stock.product_id == m.Product.id)
        .join(m.Warehouse, m.Stock.warehouse_id == m.Warehouse.id)
        .where(
            m.Stock.tenant_id == user.tenant_id,
            m.Product.tenant_id == user.tenant_id,
            m.Warehouse.tenant_id == user.tenant_id,
        )
    )
    rows = db.execute(query.where(m.Stock.warehouse_id == warehouse) if warehouse else query).all()
    result = []
    for st, product, warehouse in rows:
        value = {
            "id": st.id,
            "product_id": product.id,
            "name": product.name,
            "sku": product.sku,
            "category": product.category,
            "unit": product.unit,
            "warehouse_id": warehouse.id,
            "warehouse": warehouse.name,
            "branch": warehouse.branch,
            "quantity": str(st.quantity),
            "reorder_level": str(product.reorder_level),
            "low_stock": st.quantity <= product.reorder_level and product.reorder_level > 0,
            "sale_price": str(product.sale_price),
        }
        if user.role in READ_COSTS:
            value.update(
                {
                    "value": str(a.money(st.value)),
                    "average_cost": str((st.value / st.quantity).quantize(Decimal("0.000001"))) if st.quantity else "0",
                }
            )
        result.append(value)
    return result


@router.get("/api/v1/stock/movements")
def stock_movements(db: DB, user: USER, warehouse: WAREHOUSE, product_id: str | None = None):
    query = select(m.StockMovement).where(m.StockMovement.tenant_id == user.tenant_id)
    if warehouse:
        query = query.where(m.StockMovement.warehouse_id == warehouse)
    if product_id:
        a.owned(db, m.Product, product_id, user.tenant_id)
        query = query.where(m.StockMovement.product_id == product_id)
    return [
        {
            "id": x.id,
            "document_id": x.document_id,
            "product_id": x.product_id,
            "warehouse_id": x.warehouse_id,
            "date": str(x.date),
            "quantity": str(x.quantity),
            **({"value": str(x.value)} if user.role in READ_COSTS else {}),
        }
        for x in db.scalars(query.order_by(m.StockMovement.date.desc()).limit(1000))
    ]
