"""020: super admins manage the admin team from the panel.

platform_admins gets require_two_factor (an admin who joined by invite, or whose authenticator another
admin reset, can't open the panel without one) and invited_by. New table platform_admin_invites holds
pending invitations: only the SHA-256 of the emailed link's token, and the encrypted authenticator key
the invitee is setting up. A partial unique index allows one waiting invitation per address. Command-line
grants keep working and stay optional (017).
Safe to run again: a database built from the models already has these.
"""

import sqlalchemy as sa
from alembic import op

revision = "020"
down_revision = "019"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    columns = {c["name"] for c in inspector.get_columns("platform_admins")}
    with op.batch_alter_table("platform_admins") as batch:
        if "require_two_factor" not in columns:
            batch.add_column(
                sa.Column("require_two_factor", sa.Boolean(), nullable=False, server_default=sa.false())
            )
        if "invited_by" not in columns:
            batch.add_column(sa.Column("invited_by", sa.String(36), nullable=True))
    if not inspector.has_table("platform_admin_invites"):
        create_invites()
    indexes = {i["name"] for i in sa.inspect(op.get_bind()).get_indexes("platform_admin_invites")}
    if PENDING_INDEX not in indexes:
        op.create_index(
            PENDING_INDEX,
            "platform_admin_invites",
            ["email"],
            unique=True,
            postgresql_where=sa.text("status = 'pending'"),
            sqlite_where=sa.text("status = 'pending'"),
        )


PENDING_INDEX = "uq_platform_admin_invites_pending_email"


def create_invites():
    op.create_table(
        "platform_admin_invites",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("email", sa.String(254), nullable=False, index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("note", sa.String(200), nullable=False, server_default=""),
        sa.Column("invited_by", sa.String(36), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, index=True),
        sa.Column("pending_secret", sa.LargeBinary(), nullable=True),
        sa.Column("accepted_user_id", sa.String(36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade():
    op.drop_table("platform_admin_invites")
    with op.batch_alter_table("platform_admins") as batch:
        batch.drop_column("invited_by")
        batch.drop_column("require_two_factor")
