"""Plans paid by QR with a screenshot that a person checks, and the Tech Sangi super admin panel.

New tables: subscriptions (one per company), payment_requests, payment_proofs (encrypted
screenshots), platform_admins (granted only by `python -m api.admin grant-superadmin`),
platform_audit (append-only on PostgreSQL) and platform_settings. auth_sessions gains
admin_verified_at, the time of the last authenticator code in that session.

Every company that exists when this runs, demo or not, becomes complimentary with no end date: a
company already keeping its books in Hisaab must never turn read-only because plans arrived. Tech
Sangi moves one onto a paid plan by hand from /admin. Only companies created after this run start
the 30-day trial (api.admin.create_company). Safe to run again: a database
built from the models (001 on an empty database, tests) already has every table, and companies
that already have a subscription are left alone.
"""
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa

from api.db_guards import install_platform_audit_guard

revision = "016"
down_revision = "015"
branch_labels = None
depends_on = None

OPEN = "status IN ('awaiting_proof', 'submitted')"


def _tables(metadata):
    # A copy of the models as they are today, not an import: this migration must keep doing the same thing.
    sa.Table(
        "subscriptions",
        metadata,
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id"), primary_key=True),
        sa.Column("plan", sa.String(20), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("suspended_reason", sa.String(300), nullable=False, server_default=""),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    sa.Table(
        "payment_requests",
        metadata,
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id"), nullable=False, index=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("reference", sa.String(16), nullable=False, unique=True),
        sa.Column("plan", sa.String(20), nullable=False),
        sa.Column("period", sa.String(10), nullable=False),
        sa.Column("amount_npr", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, index=True),
        sa.Column("payer_name", sa.String(120), nullable=False, server_default=""),
        sa.Column("payer_phone", sa.String(20), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("marked_paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by", sa.String(36), nullable=True),
        sa.Column("reject_reason", sa.String(300), nullable=False, server_default=""),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("tenant_id", "idempotency_key"),
        sa.Index("one_open_payment_request", "tenant_id", unique=True, postgresql_where=sa.text(OPEN), sqlite_where=sa.text(OPEN)),
    )
    sa.Table(
        "payment_proofs",
        metadata,
        sa.Column("request_id", sa.String(36), sa.ForeignKey("payment_requests.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("ciphertext", sa.LargeBinary(), nullable=False),
        sa.Column("mime", sa.String(30), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    sa.Table(
        "platform_admins",
        metadata,
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("totp_secret", sa.LargeBinary(), nullable=False),
        sa.Column("recovery_hashes", sa.JSON(), nullable=False),
        sa.Column("last_totp_step", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.String(200), nullable=False, server_default=""),
    )
    sa.Table(
        "platform_audit",
        metadata,
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("admin_id", sa.String(36), nullable=False, index=True),
        sa.Column("action", sa.String(60), nullable=False, index=True),
        sa.Column("tenant_id", sa.String(36), nullable=True, index=True),
        sa.Column("target_id", sa.String(36), nullable=False, server_default=""),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("ip", sa.String(64), nullable=False, server_default=""),
        sa.Column("request_id", sa.String(32), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, index=True),
    )
    sa.Table(
        "platform_settings",
        metadata,
        sa.Column("key", sa.String(40), primary_key=True),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def upgrade():
    connection = op.get_bind()
    metadata = sa.MetaData()
    sa.Table("tenants", metadata, sa.Column("id", sa.String(36), primary_key=True), sa.Column("demo", sa.Boolean()))
    sa.Table("users", metadata, sa.Column("id", sa.String(36), primary_key=True))
    _tables(metadata)
    for name in ["subscriptions", "payment_requests", "payment_proofs", "platform_admins", "platform_audit", "platform_settings"]:
        metadata.tables[name].create(connection, checkfirst=True)
    if "admin_verified_at" not in {c["name"] for c in sa.inspect(connection).get_columns("auth_sessions")}:
        op.add_column("auth_sessions", sa.Column("admin_verified_at", sa.DateTime(timezone=True), nullable=True))

    tenants, subscriptions = metadata.tables["tenants"], metadata.tables["subscriptions"]
    started = datetime.now(timezone.utc)
    have = {row[0] for row in connection.execute(sa.select(subscriptions.c.tenant_id))}
    for (tenant_id,) in connection.execute(sa.select(tenants.c.id)):
        if tenant_id in have:
            continue
        connection.execute(
            subscriptions.insert().values(
                tenant_id=tenant_id,
                plan="complimentary",
                starts_at=started,
                ends_at=None,
                suspended_reason="",
                updated_at=started,
            )
        )
    install_platform_audit_guard(connection)


def downgrade():
    connection = op.get_bind()
    if connection.dialect.name == "postgresql":
        connection.exec_driver_sql("DROP TRIGGER IF EXISTS append_only_guard ON platform_audit")
        connection.exec_driver_sql("DROP FUNCTION IF EXISTS hisaab_append_only()")
    for name in ["platform_settings", "platform_audit", "platform_admins", "payment_proofs", "payment_requests", "subscriptions"]:
        op.drop_table(name)
    op.drop_column("auth_sessions", "admin_verified_at")
