"""The signed-in user, company settings and the team."""

import secrets

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from sqlalchemy import delete, func, select

from .. import accounting as a, models as m, schemas as s
from .. import emails as mail
from .. import billing, products as pr
from .. import scope as sc
from ..deps import DB, USER
from ..security import password_hash, require, verify_password
from ..session import end_sessions, refuse_if_blocked, session_token, user_info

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
def add_user(data: s.UserIn, request: Request, db: DB, user: USER, tasks: BackgroundTasks):
    require(user, {"Owner"})
    a.tenant_lock(db, user.tenant_id)
    billing.require_room(db, user.tenant_id, "members")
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
    company = db.get(m.Tenant, user.tenant_id).name
    mail.queue(tasks, request, new.email, mail.added_to_team(new.name, new.email, user.name, company, new.role))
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
        if data.active:
            a.tenant_lock(db, user.tenant_id)
            billing.require_room(db, user.tenant_id, "members")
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
def reset_password(user_id: str, data: s.PasswordReset, request: Request, db: DB, user: USER, tasks: BackgroundTasks):
    require(user, {"Owner"})
    member = team_member(db, user, user_id)
    # A Hisaab (Tech Sangi) admin's password opens the platform admin panel, so a company Owner can't set it:
    # that would hand the Owner another company's data. They can still switch the person off in this company.
    admin = db.get(m.PlatformAdmin, member.id)
    if admin and admin.active:
        raise HTTPException(
            409,
            "This person's password can't be set here. They can change it themselves under My account, "
            "or with Forgot password on the sign-in page.",
        )
    member.password_hash = password_hash(data.password)
    end_sessions(db, member.id)
    a.audit(db, user, "user.password_reset", member.id)
    if member.active:
        company = db.get(m.Tenant, user.tenant_id).name
        mail.queue(
            tasks, request, member.email, mail.password_set_by_owner(member.name, user.name, user.email, company)
        )
    return {"id": member.id, "signed_out": True}


@router.post("/api/v1/me/password")
def change_password(data: s.PasswordChange, request: Request, db: DB, user: USER, tasks: BackgroundTasks):
    refuse_if_blocked(request, ("password", user.id))
    if not verify_password(data.current_password, user.password_hash):
        request.app.state.limits["password"].fail(user.id)
        raise HTTPException(400, "Your current password is incorrect")
    request.app.state.limits["password"].clear(user.id)
    if data.new_password == data.current_password:
        raise HTTPException(400, "Choose a new password that differs from the current one")
    user.password_hash = password_hash(data.new_password)
    end_sessions(db, user.id, keep=session_token(request))
    a.audit(db, user, "user.password_changed", user.id)
    mail.queue(
        tasks, request, user.email, mail.password_changed_in_settings(user.name, user.email, user.role == "Owner")
    )
    return {"changed": True}


@router.post("/api/v1/me/delete")
def delete_account(
    data: s.AccountDelete, request: Request, response: Response, db: DB, user: USER, tasks: BackgroundTasks
):
    """Delete the signed-in person's account (Google Play requires this in the app). Their name, email
    and password are erased and every session ends, so the email can be used again. The company's
    books stay: posted transactions are business records the law expects a firm to keep, and other
    team members may still rely on them. The last Owner of a team must hand over first."""
    refuse_if_blocked(request, ("password", user.id))
    if not verify_password(data.password, user.password_hash):
        request.app.state.limits["password"].fail(user.id)
        raise HTTPException(400, "Your password is incorrect")
    request.app.state.limits["password"].clear(user.id)
    a.tenant_lock(db, user.tenant_id)
    db.refresh(user)
    others = db.scalars(
        select(m.User).where(m.User.tenant_id == user.tenant_id, m.User.id != user.id, m.User.active == True)
    ).all()
    if user.role == "Owner" and others and not any(x.role == "Owner" for x in others):
        raise HTTPException(
            409, "You are the only Owner. Make another team member an Owner first, then delete your account."
        )
    a.audit(db, user, "user.deleted", user.id, {"company_closed": not others})
    # Written before the name and address below are erased, so it reaches the person who deleted it.
    goodbye = mail.account_deleted(user.name, user.email, db.get(m.Tenant, user.tenant_id).name)
    mail.queue(tasks, request, user.email, goodbye)
    user.name, user.email = "Deleted user", f"deleted-{user.id}@deleted.invalid"
    user.password_hash, user.active, user.warehouse_id = password_hash(secrets.token_urlsafe(32)), False, None
    db.execute(delete(m.PasswordResetToken).where(m.PasswordResetToken.user_id == user.id))
    end_sessions(db, user.id)
    response.delete_cookie("hisaab_session", path="/")
    return {"deleted": True, "company_closed": not others}


@router.get("/api/v1/changes")
def changes(db: DB, user: USER):
    """A number that goes up with every change to the company's records. The web app and the mobile
    app poll it and refresh what they show when it moves, so a sale entered on one appears on the other."""
    return {"version": db.scalar(select(m.Tenant.data_version).where(m.Tenant.id == user.tenant_id)) or 0}
