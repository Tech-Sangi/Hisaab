"""The signed-in user, company settings and the team."""

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import func, select

from .. import accounting as a, models as m, schemas as s
from .. import products as pr
from .. import scope as sc
from ..deps import DB, USER
from ..security import password_hash, require, verify_password
from ..session import end_sessions, refuse_if_blocked, user_info

router = APIRouter()


@router.get("/api/v1/me")
def me(db: DB, user: USER):
    return user_info(db, user)


@router.put("/api/v1/company")
def company(data: s.CompanyIn, db: DB, user: USER):
    require(user, {"Owner"})
    tenant = a.tenant_lock(db, user.tenant_id)
    for k, v in data.model_dump().items():
        setattr(tenant, k, v)
    a.audit(db, user, "company.updated", tenant.id)
    return user_info(db, user)


# Kept apart from PUT /company: that form rewrites every company field and would reset this choice.
@router.put("/api/v1/company/accounting-style")
def accounting_style(data: s.AccountingStyleIn, db: DB, user: USER):
    require(user, {"Owner"})
    tenant = a.tenant_lock(db, user.tenant_id)
    tenant.advanced_accounting = data.advanced
    a.audit(db, user, "company.accounting_style", tenant.id)
    return user_info(db, user)


# Kept apart from PUT /company for the same reason as the accounting style.
@router.put("/api/v1/company/units")
def company_units(data: s.UnitsIn, db: DB, user: USER):
    require(user, {"Owner"})
    tenant = a.tenant_lock(db, user.tenant_id)
    default = " ".join(data.default_unit.split())
    kept = pr.clean_units(data.units, default)
    pr.check_removals(db, tenant.id, kept)
    tenant.units, tenant.default_unit = kept, default
    a.audit(db, user, "company.units", tenant.id, {"units": kept, "default_unit": default})
    return user_info(db, user)


@router.post("/api/v1/company/warehouse-notice/dismiss")
def dismiss_warehouse_notice(db: DB, user: USER):
    require(user, {"Owner"})
    if sc.backfill_notice(db, user):
        a.audit(db, user, "warehouse.backfill_dismissed", user.tenant_id)
    return user_info(db, user)


@router.get("/api/v1/users")
def users(db: DB, user: USER):
    require(user, {"Owner"})
    return [
        {
            "id": x.id,
            "name": x.name,
            "email": x.email,
            "role": x.role,
            "active": x.active,
            "warehouse_id": x.warehouse_id,
        }
        for x in db.scalars(select(m.User).where(m.User.tenant_id == user.tenant_id))
    ]


@router.post("/api/v1/users", status_code=201)
def add_user(data: s.UserIn, db: DB, user: USER):
    require(user, {"Owner"})
    # Works in only means something for staff; Owner and Accountant always see every warehouse.
    works_in = sc.assignable(db, user.tenant_id, data.warehouse_id) if data.role in sc.STAFF else None
    new = m.User(
        tenant_id=user.tenant_id,
        name=data.name,
        email=data.email.lower(),
        password_hash=password_hash(data.password),
        role=data.role,
        warehouse_id=works_in,
    )
    db.add(new)
    db.flush()
    a.audit(db, user, "user.created", new.id, {"role": new.role, **({"warehouse_id": works_in} if works_in else {})})
    return {"id": new.id, "name": new.name, "email": new.email, "role": new.role, "warehouse_id": new.warehouse_id}


def team_member(db, owner, user_id):
    # Serialize team changes per company so two Owners cannot remove each other at once.
    a.tenant_lock(db, owner.tenant_id)
    db.refresh(owner)
    require(owner, {"Owner"})
    if not owner.active:
        raise HTTPException(401, "This account is inactive")
    if user_id == owner.id:
        raise HTTPException(
            409, "You cannot change your own access here. Use My account for your password, or ask another Owner."
        )
    return a.owned(db, m.User, user_id, owner.tenant_id)


@router.patch("/api/v1/users/{user_id}")
def update_user(user_id: str, data: s.UserUpdate, db: DB, user: USER):
    require(user, {"Owner"})
    member = team_member(db, user, user_id)
    changes = {}
    if data.role is not None and data.role != member.role:
        changes["role"] = [member.role, data.role]
        member.role = data.role
    if data.active is not None and data.active != member.active:
        changes["active"] = [member.active, data.active]
        member.active = data.active
        if not data.active:
            end_sessions(db, member.id)
    if "warehouse_id" in data.model_fields_set and data.warehouse_id != member.warehouse_id:
        changes["warehouse_id"] = [member.warehouse_id, sc.assignable(db, user.tenant_id, data.warehouse_id)]
        member.warehouse_id = data.warehouse_id
    if member.role not in sc.STAFF and member.warehouse_id:
        # Owner and Accountant see every warehouse; a leftover assignment would only mislead.
        changes["warehouse_id"] = [member.warehouse_id, None]
        member.warehouse_id = None
    if changes:
        db.flush()
        owners = db.scalar(
            select(func.count())
            .select_from(m.User)
            .where(m.User.tenant_id == user.tenant_id, m.User.role == "Owner", m.User.active == True)
        )
        if not owners:
            raise HTTPException(409, "The company needs at least one active Owner")
        a.audit(db, user, "user.updated", member.id, changes)
    return {
        "id": member.id,
        "name": member.name,
        "email": member.email,
        "role": member.role,
        "active": member.active,
        "warehouse_id": member.warehouse_id,
    }


@router.post("/api/v1/users/{user_id}/password")
def reset_password(user_id: str, data: s.PasswordReset, db: DB, user: USER):
    require(user, {"Owner"})
    member = team_member(db, user, user_id)
    member.password_hash = password_hash(data.password)
    end_sessions(db, member.id)
    a.audit(db, user, "user.password_reset", member.id)
    return {"id": member.id, "signed_out": True}


@router.post("/api/v1/me/password")
def change_password(data: s.PasswordChange, request: Request, db: DB, user: USER):
    refuse_if_blocked(request, ("password", user.id))
    if not verify_password(data.current_password, user.password_hash):
        request.app.state.limits["password"].fail(user.id)
        raise HTTPException(400, "Your current password is incorrect")
    request.app.state.limits["password"].clear(user.id)
    if data.new_password == data.current_password:
        raise HTTPException(400, "Choose a new password that differs from the current one")
    user.password_hash = password_hash(data.new_password)
    end_sessions(db, user.id, keep=request.cookies.get("hisaab_session"))
    a.audit(db, user, "user.password_changed", user.id)
    return {"changed": True}
