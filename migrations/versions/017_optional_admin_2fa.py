"""017: the super admin's authenticator is optional.

platform_admins.totp_secret may be empty: an admin without one opens the panel after signing in,
and can set up an authenticator from inside the panel (Your sign-in tab).
"""

import sqlalchemy as sa
from alembic import op

revision = "017"
down_revision = "016"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("platform_admins") as batch:
        batch.alter_column("totp_secret", existing_type=sa.LargeBinary(), nullable=True)


def downgrade():
    op.execute("DELETE FROM platform_admins WHERE totp_secret IS NULL")
    with op.batch_alter_table("platform_admins") as batch:
        batch.alter_column("totp_secret", existing_type=sa.LargeBinary(), nullable=False)
