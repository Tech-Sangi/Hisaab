"""Close Supabase's public Data API to the app's tables.

Supabase gives its public roles (`anon`, used with the publishable key that anyone can hold, and
`authenticated`) full rights on every table in `public`, and serves those tables over a REST API.
Hisaab never uses that API: the server connects as the table owner. So those roles lose every
right on the app's tables, sequences and functions, including for objects created later, and
row-level security is switched on with no policies as a second lock.

The app is unaffected: the owner bypasses row-level security. Only runs where an `anon` role
exists (Supabase); a plain PostgreSQL install has nothing to close and is left alone. Safe to run
again. Downgrade does not reopen the API.
"""
from alembic import op

revision = "013"
down_revision = "012"
branch_labels = None
depends_on = None

LOCK_DOWN = """
DO $$
DECLARE
  roles text;
  t record;
BEGIN
  SELECT string_agg(quote_ident(rolname), ', ') INTO roles
    FROM pg_roles WHERE rolname IN ('anon', 'authenticated');
  IF roles IS NULL THEN
    RETURN;
  END IF;
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE 'ALTER TABLE public.' || quote_ident(t.tablename) || ' ENABLE ROW LEVEL SECURITY';
  END LOOP;
  EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ' || roles;
  EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ' || roles;
  EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM ' || roles;
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ' || roles;
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ' || roles;
  EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM ' || roles;
END
$$;
"""


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        op.execute(LOCK_DOWN)


def downgrade():
    pass
