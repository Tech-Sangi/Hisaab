"""A per-company change counter for live refresh between the web and mobile apps.

Every audited write adds one to tenants.data_version; GET /api/v1/changes returns it so an open
browser tab or phone notices edits made on another device. Existing companies start at 0.
"""
from alembic import op
import sqlalchemy as sa

revision = "014"
down_revision = "013"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tenants", sa.Column("data_version", sa.Integer(), nullable=False, server_default="0"))


def downgrade():
    op.drop_column("tenants", "data_version")
