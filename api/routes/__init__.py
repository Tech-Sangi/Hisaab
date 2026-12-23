"""The API's routes, one router per area. create_app() includes them in this order."""

from . import (
    accounting,
    assistant,
    auth,
    billing,
    company,
    contacts,
    documents,
    enquiries,
    google,
    imports,
    inventory,
    platform,
    reports,
    system,
)

ROUTERS = [
    system.router,
    auth.router,
    google.router,
    enquiries.router,
    company.router,
    contacts.router,
    inventory.router,
    documents.router,
    accounting.router,
    reports.router,
    imports.router,
    assistant.router,
    billing.router,
    platform.router,
]
