"""FastAPI dependencies shared by every router: the database session, the signed-in user, role checks
and the warehouse a screen is narrowed to. Each reads what create_app() put on app.state."""

from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from . import models as m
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


def current_user(request: Request, db: DB):
    return authenticated(db, session_token(request))


USER = Annotated[m.User, Depends(current_user)]


def finance(user: USER):
    require(user, READ_COSTS)
    return user


FIN = Annotated[m.User, Depends(finance)]


def warehouse_param(user: USER, db: DB, warehouse: str = ""):
    """?warehouse=<id> narrows a screen to one warehouse; staff are always held to their own."""
    return sc.scope(user, warehouse, db)


WAREHOUSE = Annotated[str | None, Depends(warehouse_param)]
