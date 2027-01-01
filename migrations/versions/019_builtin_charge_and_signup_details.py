"""019: the Service charge item is marked built-in, and a pending sign-up keeps only its code.

products.builtin: "service_charge" on the item that typed service charges are kept on. Charges used to find
it by SKU, so a company's own product with SKU SERVICE-CHARGE was sold (and lost stock) in its place, and
editing the item's SKU or stock setting broke charges. Items made by the charge feature are marked here.

pending_signups.company / name / password_hash may be empty: the details now come with the code, from the
screen of whoever reads the email, so a second sign-up for the same address can no longer set the password.
The columns are left in place (nullable) so an older server still running during a deploy keeps working.
"""

import sqlalchemy as sa
from alembic import op

revision = "019"
down_revision = "018"
branch_labels = None
depends_on = None


def columns(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    if "builtin" not in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.add_column(sa.Column("builtin", sa.String(30), nullable=True))
    # Only rows exactly as the charge feature made them; a company's own SERVICE-CHARGE product stays theirs.
    op.execute(
        "UPDATE products SET builtin = 'service_charge' WHERE sku = 'SERVICE-CHARGE' AND name = 'Service charge'"
        " AND unit = 'job' AND category = 'Services' AND track_stock = false AND builtin IS NULL"
    )
    kept = columns("pending_signups") & {"company", "name", "password_hash"}
    if kept:
        with op.batch_alter_table("pending_signups") as batch:
            for name in sorted(kept):
                kind = sa.Text() if name == "password_hash" else sa.String(180 if name == "company" else 120)
                batch.alter_column(name, existing_type=kind, nullable=True)


def downgrade():
    op.execute("DELETE FROM pending_signups")  # codes waiting without details can't be confirmed by older code
    kept = columns("pending_signups") & {"company", "name", "password_hash"}
    if kept:
        with op.batch_alter_table("pending_signups") as batch:
            for name in sorted(kept):
                kind = sa.Text() if name == "password_hash" else sa.String(180 if name == "company" else 120)
                batch.alter_column(name, existing_type=kind, nullable=False)
    if "builtin" in columns("products"):
        with op.batch_alter_table("products") as batch:
            batch.drop_column("builtin")
