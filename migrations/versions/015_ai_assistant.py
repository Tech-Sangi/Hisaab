"""The assistant on Insights: its conversations, every step, its proposals, and per-company settings.

The assistant only proposes; a person approves each change, and the approval runs the ordinary
create/post code. Nothing in these tables is deleted: step text is blanked after a year.
"""
from alembic import op
import sqlalchemy as sa

revision = "015"
down_revision = "014"
branch_labels = None
depends_on = None


def columns(table):
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    # Safe to run again: a database built from the models (tests, CI) already has these.
    tables = set(sa.inspect(op.get_bind()).get_table_names())
    have = columns("tenants")
    if "ai_assistant" not in have:
        op.add_column("tenants", sa.Column("ai_assistant", sa.Boolean(), nullable=False, server_default=sa.false()))
    if "ai_token_budget" not in have:
        op.add_column("tenants", sa.Column("ai_token_budget", sa.Integer(), nullable=False, server_default="0"))
    have = columns("ai_usage")
    for name in ["turns", "tokens_in", "tokens_cached", "tokens_out"]:
        if name not in have:
            op.add_column("ai_usage", sa.Column(name, sa.Integer(), nullable=False, server_default="0"))
    if "cost" not in have:
        op.add_column("ai_usage", sa.Column("cost", sa.Numeric(14, 6), nullable=False, server_default="0"))
    if "ai_conversations" not in tables:
        op.create_table(
            "ai_conversations",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("language", sa.String(2), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    if "ai_steps" not in tables:
        op.create_table(
            "ai_steps",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column(
                "conversation_id", sa.String(36), sa.ForeignKey("ai_conversations.id"), nullable=False, index=True
            ),
            sa.Column("user_id", sa.String(36), nullable=False),
            sa.Column("role", sa.String(12), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("tool_name", sa.String(60), nullable=False),
            sa.Column("tool_call_id", sa.String(80), nullable=False),
            sa.Column("tool_args", sa.JSON(), nullable=False),
            sa.Column("model", sa.String(120), nullable=False),
            sa.Column("tokens_in", sa.Integer(), nullable=False),
            sa.Column("tokens_cached", sa.Integer(), nullable=False),
            sa.Column("tokens_out", sa.Integer(), nullable=False),
            sa.Column("latency_ms", sa.Integer(), nullable=False),
            sa.Column("error", sa.String(300), nullable=False),
            sa.Column("redacted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, index=True),
        )
    if "ai_proposals" not in tables:
        op.create_table(
            "ai_proposals",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id"), nullable=False, index=True),
            sa.Column(
                "conversation_id", sa.String(36), sa.ForeignKey("ai_conversations.id"), nullable=False, index=True
            ),
            sa.Column("requested_by", sa.String(36), nullable=False),
            sa.Column("action", sa.String(20), nullable=False),
            sa.Column("kind", sa.String(30), nullable=False),
            sa.Column("payload", sa.JSON(), nullable=False),
            sa.Column("payload_hash", sa.String(64), nullable=False),
            sa.Column("preview", sa.JSON(), nullable=False),
            sa.Column("status", sa.String(12), nullable=False),
            sa.Column("posted", sa.Boolean(), nullable=False),
            sa.Column("decided_by", sa.String(36), nullable=True),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("reason", sa.String(300), nullable=False),
            sa.Column("result_id", sa.String(36), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
    # Migration 013 revoked the Supabase API roles' default privileges, so new tables get no grants;
    # switch on row-level security as its second lock, as 013 did for every other table.
    if op.get_bind().dialect.name == "postgresql":
        for table in ["ai_conversations", "ai_steps", "ai_proposals"]:
            op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")


def downgrade():
    op.drop_table("ai_proposals")
    op.drop_table("ai_steps")
    op.drop_table("ai_conversations")
    for name in ["turns", "tokens_in", "tokens_cached", "tokens_out", "cost"]:
        op.drop_column("ai_usage", name)
    op.drop_column("tenants", "ai_token_budget")
    op.drop_column("tenants", "ai_assistant")
