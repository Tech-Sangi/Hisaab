"""FastAPI dependencies shared by every router: the database session, the signed-in user, role checks
and the warehouse a screen is narrowed to. Each reads what create_app() put on app.state."""

import re
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from . import models as m
from . import billing
from . import scope as sc
from .security import READ_COSTS, authenticated, require
from .session import session_token


def db_session(request: Request):
    state = request.app.state
    with state.session_factory() as db:
        try:
            # A dashboard contains several queries; all must observe the same
            # committed posting snapshot while another user is doing business.
            if state.engine.dialect.name == "postgresql" and request.method == "GET":
                db.connection(execution_options={"isolation_level": "REPEATABLE READ"})
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise


DB = Annotated[Session, Depends(db_session, scope="function")]


# What a read-only company (its plan ended or was suspended) may still change: paying, its own sign-in and
# account, switching off or resetting a team member's access, and PDF jobs. Everything else that writes is
# refused here, once, so a route added later is covered without remembering to.
READ_ONLY_ALLOWED = [
    re.compile(p)
    for p in (
        r"^/api/v1/billing(/|$)",
        r"^/api/v1/admin(/|$)",
        r"^/api/v1/auth/",
        r"^/api/v1/me/(password|delete)$",
        r"^/api/v1/users/[^/]+(/password)?$",
        r"^/api/v1/jobs$",
        r"^/api/v1/company/warehouse-notice/dismiss$",
    )
]


def refuse_if_read_only(request: Request, db, user):
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    path = request.url.path
    if any(p.match(path) for p in READ_ONLY_ALLOWED):
        return
    plan = billing.entitlement(db, user.tenant_id)
    if plan["status"] == "suspended":
        raise HTTPException(402, "This company's account is paused. Contact Tech Sangi to turn it back on.")
    if plan["status"] == "expired":
        ended = billing.nepal_date(plan["ends_at"])
        raise HTTPException(
            402, f"Your plan ended on {ended}. You can still view and export everything; renew to make changes."
        )


def current_user(request: Request, db: DB):
    user = authenticated(db, session_token(request))
    refuse_if_read_only(request, db, user)
    return user


USER = Annotated[m.User, Depends(current_user)]


def finance(user: USER):
    require(user, READ_COSTS)
    return user


FIN = Annotated[m.User, Depends(finance)]


def warehouse_param(user: USER, db: DB, warehouse: str = ""):
    """?warehouse=<id> narrows a screen to one warehouse; staff are always held to their own."""
    return sc.scope(user, warehouse, db)


WAREHOUSE = Annotated[str | None, Depends(warehouse_param)]
