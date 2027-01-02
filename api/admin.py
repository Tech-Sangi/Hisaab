"""Administrator commands for deployments where self-registration is disabled.

Create the first company and its Owner on the server:

    python -m api.admin create-company --company "Client Traders" --name "Owner Name" --email owner@example.com

The password is read from the HISAAB_OWNER_PASSWORD environment variable, or
prompted for without echo, so it never appears in shell history.

Super admins (the Tech Sangi team, who check payments and manage plans) start from these commands.
After that, an admin with an authenticator can also invite, remove and reset others from the panel's
Admin team tab (api/routes/admin_team.py); invited admins must keep an authenticator:

    python -m api.admin grant-superadmin --email someone@techsangi.com.np
    python -m api.admin reset-superadmin-totp --email someone@techsangi.com.np
    python -m api.admin revoke-superadmin --email someone@techsangi.com.np

grant lets the person open /admin after signing in. The authenticator (two-step code) is optional:
the admin sets it up from inside the panel. reset turns a lost authenticator off, so they can sign in
and set up a new one.
"""

import argparse
import getpass
import os
import sys
from sqlalchemy import select, text
from . import models as m
from .accounting import audit
from .billing import start_trial
from .config import settings
from .schemas import Register
from .security import password_hash


class CompanyExists(ValueError):
    pass


def create_company(db, data: Register):
    """Create an isolated company with its Owner and default warehouse."""
    email = data.email.lower()
    if db.scalar(select(m.User.id).where(m.User.email == email)):
        raise CompanyExists(f"An account with {email} already exists")
    tenant = m.Tenant(name=data.company)
    db.add(tenant)
    db.flush()
    user = m.User(
        tenant_id=tenant.id,
        name=data.name,
        email=email,
        password_hash=password_hash(data.password),
        role="Owner",
    )
    db.add(user)
    db.flush()
    db.add(m.Warehouse(tenant_id=tenant.id, name="Main warehouse", branch="Main branch"))
    start_trial(db, tenant)
    audit(db, user, "company.created", tenant.id)
    return user


def main(argv=None):
    parser = argparse.ArgumentParser(prog="python -m api.admin", description="Hisaab administrator commands")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create-company", help="Create a company and its Owner account")
    create.add_argument("--company", required=True)
    create.add_argument("--name", required=True, help="Owner's full name")
    create.add_argument("--email", required=True, help="Owner's sign-in email")
    create.add_argument(
        "--first-only", action="store_true", help="Require an empty company list for initial pilot setup"
    )
    fill = commands.add_parser("fill-print-demo", help="Add two months of print-shop sample trading to a demo company")
    fill.add_argument(
        "--email", required=True, help="Sign-in email of a user in the demo company (entries are made as them)"
    )
    fill.add_argument("--rename", help="New name for the demo company")
    for name, text_ in [
        ("grant-superadmin", "Let an existing user open the platform admin panel"),
        ("reset-superadmin-totp", "Turn off a super admin's authenticator, for a lost phone"),
        ("revoke-superadmin", "Take away a user's platform admin access"),
    ]:
        command = commands.add_parser(name, help=text_)
        command.add_argument("--email", required=True, help="The person's Hisaab sign-in email")
        command.add_argument("--note", default="", help="Why, kept with the grant (grant only)")
    args = parser.parse_args(argv)
    if args.command == "fill-print-demo":
        return fill_demo(args)
    if args.command in ("grant-superadmin", "reset-superadmin-totp", "revoke-superadmin"):
        return superadmin_command(args)

    password = os.environ.get("HISAAB_OWNER_PASSWORD")
    if not password:
        password = getpass.getpass("Owner password (12+ characters): ")
        if password != getpass.getpass("Repeat password: "):
            print("Passwords do not match", file=sys.stderr)
            return 1
    try:
        data = Register(company=args.company, name=args.name, email=args.email, password=password)
    except ValueError:
        print("Invalid company, name, email or password.", file=sys.stderr)
        return 1

    _, factory = m.database(settings.database_url)
    try:
        with factory.begin() as db:
            if args.first_only:
                if db.get_bind().dialect.name == "postgresql":
                    db.execute(text("LOCK TABLE tenants IN EXCLUSIVE MODE"))
                if db.scalar(select(m.Tenant.id).limit(1)) is not None:
                    raise CompanyExists("First-owner setup requires an empty company list")
            user = create_company(db, data)
            print(f"Created company '{data.company}' with Owner {user.email}")
    except CompanyExists as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


def grant_superadmin(db, email, note="", reset=False, two_factor=True):
    """Make (or re-key) a super admin. With two_factor, returns a new authenticator secret and recovery
    codes to show once; without, the admin has no authenticator until they set one up in the panel."""
    from . import billing, totp

    if two_factor and not billing.configured():
        raise CompanyExists("Set BILLING_SECRET_KEY first: it encrypts the authenticator secret")
    user = db.scalar(select(m.User).where(m.User.email == email.lower()))
    if not user or not user.active:
        raise CompanyExists(f"No active account with {email}. They must sign up or be added first.")
    admin = db.get(m.PlatformAdmin, user.id)
    if reset and not admin:
        raise CompanyExists(f"{email} is not a super admin")
    secret, codes = (totp.new_secret(), totp.recovery_codes()) if two_factor else ("", [])
    if not admin:
        admin = m.PlatformAdmin(user_id=user.id, note=note[:200])
        db.add(admin)
    admin.totp_secret = billing.encrypt("totp", secret.encode()) if two_factor else None
    admin.recovery_hashes = [totp.recovery_hash(c) for c in codes]
    admin.last_totp_step = 0
    admin.active = True
    if reset:
        # A reset is for a lost phone: sign them out everywhere, so a stolen session can't set up the new one.
        db.execute(m.AuthSession.__table__.delete().where(m.AuthSession.user_id == user.id))
    else:
        # Any session that already passed the old code must enter a new one.
        db.execute(
            m.AuthSession.__table__.update().where(m.AuthSession.user_id == user.id).values(admin_verified_at=None)
        )
    db.add(
        m.PlatformAudit(
            admin_id=user.id,
            action="admin.totp_reset" if reset else "admin.granted",
            details={"via": "command line", "note": note[:200]},
        )
    )
    return user, secret, codes


def revoke_superadmin(db, email):
    user = db.scalar(select(m.User).where(m.User.email == email.lower()))
    admin = db.get(m.PlatformAdmin, user.id) if user else None
    if not admin or not admin.active:
        raise CompanyExists(f"{email} is not a super admin")
    admin.active = False
    db.execute(m.AuthSession.__table__.update().where(m.AuthSession.user_id == user.id).values(admin_verified_at=None))
    db.add(m.PlatformAudit(admin_id=user.id, action="admin.revoked", details={"via": "command line"}))
    return user


def superadmin_command(args):
    _, factory = m.database(settings.database_url)
    try:
        with factory.begin() as db:
            if args.command == "revoke-superadmin":
                user = revoke_superadmin(db, args.email)
                print(f"{user.email} can no longer open the admin panel.")
                return 0
            user, _, _ = grant_superadmin(
                db, args.email, args.note, reset=args.command == "reset-superadmin-totp", two_factor=False
            )
    except CompanyExists as error:
        print(str(error), file=sys.stderr)
        return 1
    print(f"{user.email} can open /admin after signing in. No authenticator is set up.")
    print("To add one: /admin > Your sign-in > Set up an authenticator.")
    return 0


def fill_demo(args):
    from .print_demo import NotADemo, fill_print_demo

    _, factory = m.database(settings.database_url)
    try:
        with factory.begin() as db:
            user = db.scalar(select(m.User).where(m.User.email == args.email.lower()))
            if not user:
                raise NotADemo(f"No account with {args.email}")
            added = fill_print_demo(db, user, rename=args.rename)
            print(f"Added demo data to '{db.get(m.Tenant, user.tenant_id).name}': {added}")
    except NotADemo as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
