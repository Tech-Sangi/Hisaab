"""The API for the app's Maestro flows in CI (.github/workflows/mobile.yml): a throwaway SQLite database
with the demo company, plus a counter (Sales) user tied to one warehouse, so a sale never has to ask
which warehouse. The emulator reaches it at http://10.0.2.2:8765.

The counter's password comes from E2E_PASSWORD, made fresh by each CI run; nothing secret is stored here.
Never point this at a real database.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import uvicorn  # noqa: E402
from sqlalchemy import select  # noqa: E402

from api import models as m  # noqa: E402
from api.db_guards import install_guards  # noqa: E402
from api.main import create_app  # noqa: E402
from api.security import password_hash  # noqa: E402
from api.seed import seed_demo  # noqa: E402

password = os.environ["E2E_PASSWORD"]
path = os.environ.get("E2E_DB", "e2e-mobile.db")
if os.path.exists(path):
    os.remove(path)
app = create_app(f"sqlite:///{path}", testing=True, registration_enabled=False)
m.Base.metadata.create_all(app.state.engine)
with app.state.engine.begin() as connection:
    install_guards(connection)
with app.state.session_factory.begin() as db:
    seed_demo(db)
    owner = db.scalar(select(m.User).where(m.User.email == "owner@hisaab.demo"))
    warehouse = db.scalar(
        select(m.Warehouse).where(m.Warehouse.tenant_id == owner.tenant_id).order_by(m.Warehouse.name)
    )
    db.add(
        m.User(
            tenant_id=owner.tenant_id,
            name="Counter (CI)",
            email="counter@hisaab.demo",
            password_hash=password_hash(password),
            role="Sales",
            warehouse_id=warehouse.id,
        )
    )
    print(f"counter user works in {warehouse.name}", flush=True)
uvicorn.run(app, host="0.0.0.0", port=8765)
