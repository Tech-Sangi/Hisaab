"""The API's routes, one router per area. create_app() includes them in this order."""

from . import accounting, auth, company, contacts, documents, enquiries, imports, inventory, reports, system

ROUTERS = [
    system.router,
    auth.router,
    enquiries.router,
    company.router,
    contacts.router,
    inventory.router,
    documents.router,
    accounting.router,
    reports.router,
    imports.router,
]
