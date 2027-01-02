from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4
from sqlalchemy import (
    false,
    true,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    CheckConstraint,
    create_engine,
    event,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

# The units a new company starts with. Kept here so the Tenant default and api/products.py share one list.
DEFAULT_UNITS = [
    "piece",
    "kg",
    "gram",
    "litre",
    "ml",
    "metre",
    "bottle",
    "box",
    "bag",
    "packet",
    "pack",
    "carton",
    "dozen",
    "set",
    "pair",
    "roll",
    "sheet",
    "sq ft",
    "sq m",
    "job",
]


def uid():
    return str(uuid4())


def now():
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(180))
    pan: Mapped[str] = mapped_column(String(20), default="")
    address: Mapped[str] = mapped_column(String(300), default="")
    phone: Mapped[str] = mapped_column(String(40), default="", server_default="")
    email: Mapped[str] = mapped_column(String(254), default="", server_default="")
    invoice_note: Mapped[str] = mapped_column(String(600), default="", server_default="")
    vat_registered: Mapped[bool] = mapped_column(Boolean, default=False)
    locked_through: Mapped[date | None] = mapped_column(Date, nullable=True)
    last_stock_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    sequences: Mapped[dict] = mapped_column(JSON, default=dict)
    demo: Mapped[bool] = mapped_column(Boolean, default=False)
    # Off by default: retailers see simple accounting; firms with an accountant switch this on.
    advanced_accounting: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # The units products may use, chosen in Settings; see api/products.py for the starting list.
    units: Mapped[list] = mapped_column(JSON, default=lambda: list(DEFAULT_UNITS))
    default_unit: Mapped[str] = mapped_column(String(30), default="piece", server_default="piece")
    # Goes up with every audited change; GET /changes lets the web and mobile apps notice edits made elsewhere.
    data_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # The assistant on Insights: off until the owner turns it on. A token budget of 0 means the server default.
    ai_assistant: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    ai_token_budget: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(String(20), default="Owner")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    # The warehouse this person works in; None means all warehouses.
    warehouse_id: Mapped[str | None] = mapped_column(ForeignKey("warehouses.id"), nullable=True)


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # When a super admin last entered an authenticator code in this session. The admin panel needs it within
    # the last 12 hours; signing out deletes the session and with it this mark.
    admin_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AuthThrottle(Base):
    """Sign-in counters and spent bot-check challenges, shared by every API instance."""

    __tablename__ = "auth_throttle"
    key: Mapped[str] = mapped_column(String(160), primary_key=True)
    bucket: Mapped[int] = mapped_column(Integer)
    count: Mapped[int] = mapped_column(Integer, default=0)


class PasswordResetToken(Base):
    """One-time reset link. Only the SHA-256 of the token is stored."""

    __tablename__ = "password_reset_tokens"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PendingSignup(Base):
    """A self sign-up waiting for its emailed 6-digit code. The company, its Owner and the free trial are
    created only once the code is entered, so nobody starts a trial on an address they can't read.
    Holds only the code (as a salted SHA-256): the business, name and password come with the code, from the
    screen of whoever reads the email, so someone else signing up with the same address can't set them.
    (Migration 019 left the old company/name/password_hash columns in the table, empty.)"""

    __tablename__ = "pending_signups"
    email: Mapped[str] = mapped_column(String(254), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    salt: Mapped[str] = mapped_column(String(32))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Warehouse(Base):
    __tablename__ = "warehouses"
    __table_args__ = (UniqueConstraint("tenant_id", "name"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    branch: Mapped[str] = mapped_column(String(120), default="Main branch")


class Contact(Base):
    __tablename__ = "contacts"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(180))
    kind: Mapped[str] = mapped_column(String(12))
    pan: Mapped[str] = mapped_column(String(20), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    email: Mapped[str] = mapped_column(String(254), default="")
    address: Mapped[str] = mapped_column(String(300), default="")
    credit_days: Mapped[int] = mapped_column(Integer, default=30)


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (UniqueConstraint("tenant_id", "sku"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    name: Mapped[str] = mapped_column(String(180))
    sku: Mapped[str] = mapped_column(String(60))
    category: Mapped[str] = mapped_column(String(80), default="General")
    unit: Mapped[str] = mapped_column(String(30), default="piece")
    pack_unit: Mapped[str] = mapped_column(String(30), default="pack")
    pack_size: Mapped[Decimal] = mapped_column(Numeric(20, 4), default=1)
    sale_price: Mapped[Decimal] = mapped_column(Numeric(20, 2), default=0)
    reorder_level: Mapped[Decimal] = mapped_column(Numeric(20, 4), default=0)
    # False for services and made-to-order work (printing jobs, design, delivery): sold at a price
    # set per invoice, never held in stock, so no stock check or cost of goods applies.
    track_stock: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    # How invoices suggest a price: None (fixed sale_price), {"method": "area", "area_unit": "sqft"}
    # (sale_price is the rate per square unit) or {"method": "tiers", "tiers": [...]} (unit price by quantity).
    pricing: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    # "service_charge" on the item typed service charges are kept on (api/accounting/posting.py charge_product).
    # Found by this mark, never by SKU, so a company's own product with the same SKU is never sold in its place.
    builtin: Mapped[str | None] = mapped_column(String(30), nullable=True)


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = (UniqueConstraint("tenant_id", "number"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    contact_id: Mapped[str | None] = mapped_column(ForeignKey("contacts.id"), nullable=True)
    warehouse_id: Mapped[str | None] = mapped_column(ForeignKey("warehouses.id"), nullable=True)
    reference_id: Mapped[str | None] = mapped_column(ForeignKey("documents.id"), nullable=True)
    number: Mapped[str | None] = mapped_column(String(70), nullable=True)
    status: Mapped[str] = mapped_column(String(12), default="draft")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    total: Mapped[Decimal] = mapped_column(Numeric(20, 2), default=0)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    # Job tracking for made-to-order work (print jobs, tailoring, repairs): received -> ... -> delivered.
    job_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    delivery_date: Mapped[date | None] = mapped_column(Date, nullable=True)


class Stock(Base):
    __tablename__ = "stock"
    __table_args__ = (
        UniqueConstraint("tenant_id", "product_id", "warehouse_id"),
        CheckConstraint("quantity >= 0"),
        CheckConstraint("value >= 0"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"))
    warehouse_id: Mapped[str] = mapped_column(ForeignKey("warehouses.id"))
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 4), default=0)
    value: Mapped[Decimal] = mapped_column(Numeric(20, 2), default=0)


class StockMovement(Base):
    __tablename__ = "stock_movements"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"))
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"))
    warehouse_id: Mapped[str] = mapped_column(ForeignKey("warehouses.id"))
    date: Mapped[date] = mapped_column(Date)
    quantity: Mapped[Decimal] = mapped_column(Numeric(20, 4))
    value: Mapped[Decimal] = mapped_column(Numeric(20, 2))


class Journal(Base):
    __tablename__ = "journals"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"), unique=True)
    date: Mapped[date] = mapped_column(Date)
    description: Mapped[str] = mapped_column(String(300))


class LedgerLine(Base):
    __tablename__ = "ledger_lines"
    __table_args__ = (CheckConstraint("debit >= 0 AND credit >= 0 AND NOT (debit > 0 AND credit > 0)"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    journal_id: Mapped[str] = mapped_column(ForeignKey("journals.id"))
    account: Mapped[str] = mapped_column(String(10), index=True)
    debit: Mapped[Decimal] = mapped_column(Numeric(20, 2), default=0)
    credit: Mapped[Decimal] = mapped_column(Numeric(20, 2), default=0)
    contact_id: Mapped[str | None] = mapped_column(ForeignKey("contacts.id"), nullable=True)
    # Where the entry happened; a two-warehouse document (transfer) has lines on each side.
    warehouse_id: Mapped[str] = mapped_column(ForeignKey("warehouses.id"), index=True)


class Allocation(Base):
    __tablename__ = "allocations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    payment_id: Mapped[str] = mapped_column(ForeignKey("documents.id"))
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    allocated_on: Mapped[date] = mapped_column(Date)


class Idempotency(Base):
    __tablename__ = "idempotency"
    __table_args__ = (UniqueConstraint("tenant_id", "key"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    key: Mapped[str] = mapped_column(String(128))
    operation: Mapped[str] = mapped_column(String(160))
    result_id: Mapped[str] = mapped_column(String(36))


class Audit(Base):
    __tablename__ = "audit"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    user_id: Mapped[str] = mapped_column(String(36))
    action: Mapped[str] = mapped_column(String(80))
    record_id: Mapped[str] = mapped_column(String(36))
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class ImportBatch(Base):
    __tablename__ = "import_batches"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    rows: Mapped[list] = mapped_column(JSON)
    errors: Mapped[list] = mapped_column(JSON)
    committed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class BankRow(Base):
    __tablename__ = "bank_rows"
    __table_args__ = (UniqueConstraint("tenant_id", "fingerprint"), UniqueConstraint("tenant_id", "document_id"))
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    account: Mapped[str] = mapped_column(String(10))
    date: Mapped[date] = mapped_column(Date)
    description: Mapped[str] = mapped_column(String(300))
    amount: Mapped[Decimal] = mapped_column(Numeric(20, 2))
    fingerprint: Mapped[str] = mapped_column(String(64))
    document_id: Mapped[str | None] = mapped_column(ForeignKey("documents.id"), nullable=True)


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    kind: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(16), default="pending")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AIUsage(Base):
    __tablename__ = "ai_usage"
    __table_args__ = (UniqueConstraint("tenant_id", "date"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    date: Mapped[date] = mapped_column(Date)
    requests: Mapped[int] = mapped_column(Integer, default=0)
    # The assistant's turns and tokens that day; cost is an estimate from the configured prices (USD).
    turns: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    tokens_in: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    tokens_cached: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    tokens_out: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    cost: Mapped[Decimal] = mapped_column(Numeric(14, 6), default=0, server_default="0")


class AIConversation(Base):
    """One thread with the assistant. Kept with its steps and proposals; nothing here is ever deleted."""

    __tablename__ = "ai_conversations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    language: Mapped[str] = mapped_column(String(2), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AIStep(Base):
    """Every message, model reply and tool call, in order. Text is blanked after a year (redacted_at);
    the row, its tool name and its token counts stay."""

    __tablename__ = "ai_steps"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    conversation_id: Mapped[str] = mapped_column(ForeignKey("ai_conversations.id"), index=True)
    user_id: Mapped[str] = mapped_column(String(36))
    # user | assistant | tool
    role: Mapped[str] = mapped_column(String(12))
    content: Mapped[str] = mapped_column(Text, default="")
    tool_name: Mapped[str] = mapped_column(String(60), default="")
    tool_call_id: Mapped[str] = mapped_column(String(80), default="")
    tool_args: Mapped[dict] = mapped_column(JSON, default=dict)
    model: Mapped[str] = mapped_column(String(120), default="")
    tokens_in: Mapped[int] = mapped_column(Integer, default=0)
    tokens_cached: Mapped[int] = mapped_column(Integer, default=0)
    tokens_out: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(String(300), default="")
    redacted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class AIProposal(Base):
    """A change the assistant proposed. Only a person's approval turns it into a record."""

    __tablename__ = "ai_proposals"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    conversation_id: Mapped[str] = mapped_column(ForeignKey("ai_conversations.id"), index=True)
    requested_by: Mapped[str] = mapped_column(String(36))
    # document | contact | product | reversal
    action: Mapped[str] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(30), default="")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    payload_hash: Mapped[str] = mapped_column(String(64))
    preview: Mapped[dict] = mapped_column(JSON, default=dict)
    # pending | approved | rejected | expired
    status: Mapped[str] = mapped_column(String(12), default="pending")
    posted: Mapped[bool] = mapped_column(Boolean, default=False)
    decided_by: Mapped[str | None] = mapped_column(String(36), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reason: Mapped[str] = mapped_column(String(300), default="")
    result_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Subscription(Base):
    """A company's plan and the period it has paid for. Only a super admin's approval or action changes it;
    nothing renews by itself. See api/billing.py for what each plan allows."""

    __tablename__ = "subscriptions"
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), primary_key=True)
    plan: Mapped[str] = mapped_column(String(20), default="trial")
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # None: no end
    suspended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    suspended_reason: Mapped[str] = mapped_column(String(300), default="", server_default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PaymentRequest(Base):
    """One attempt to pay for a plan: chosen, paid by QR, proof sent, then approved or rejected by a person."""

    __tablename__ = "payment_requests"
    __table_args__ = (
        UniqueConstraint("tenant_id", "idempotency_key"),
        # A company has at most one request in progress, so a double click or a second tab can't open another.
        Index(
            "one_open_payment_request",
            "tenant_id",
            unique=True,
            postgresql_where=text("status IN ('awaiting_proof', 'submitted')"),
            sqlite_where=text("status IN ('awaiting_proof', 'submitted')"),
        ),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id"), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    idempotency_key: Mapped[str] = mapped_column(String(128))
    reference: Mapped[str] = mapped_column(String(16), unique=True)
    plan: Mapped[str] = mapped_column(String(20))
    period: Mapped[str] = mapped_column(String(10))
    amount_npr: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="awaiting_proof", index=True)
    payer_name: Mapped[str] = mapped_column(String(120), default="", server_default="")
    payer_phone: Mapped[str] = mapped_column(String(20), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    marked_paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(36), nullable=True)
    reject_reason: Mapped[str] = mapped_column(String(300), default="", server_default="")
    period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PaymentProof(Base):
    """The payment screenshot, re-encoded without metadata and encrypted. Never served from a public address."""

    __tablename__ = "payment_proofs"
    request_id: Mapped[str] = mapped_column(ForeignKey("payment_requests.id", ondelete="CASCADE"), primary_key=True)
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary)
    mime: Mapped[str] = mapped_column(String(30))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    size: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(
        String(64), index=True
    )  # picture fingerprint (api/proofs.py), to spot a reused screenshot
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class PlatformAdmin(Base):
    """Tech Sangi staff who run the platform. Granted only from the server's command line (api/admin.py)."""

    __tablename__ = "platform_admins"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    totp_secret: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)  # encrypted; None = no authenticator
    recovery_hashes: Mapped[list] = mapped_column(JSON, default=list)
    last_totp_step: Mapped[int] = mapped_column(Integer, default=0)  # a code is accepted once
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    note: Mapped[str] = mapped_column(String(200), default="", server_default="")
    # Admins who joined by invite (and any whose authenticator another admin reset) can't open the panel
    # without an authenticator, and can't turn it off. Command-line grants leave it optional (017).
    require_two_factor: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    invited_by: Mapped[str | None] = mapped_column(String(36), nullable=True)


class PlatformAdminInvite(Base):
    """A super admin's invitation to another person to join the admin team (api/routes/admin_team.py).
    Only the SHA-256 of the emailed link's token is stored. The invitee sets up an authenticator before
    the grant exists, so nobody joins the team without one. The authenticator key they are scanning is
    kept here, encrypted, until they enter a code from it."""

    __tablename__ = "platform_admin_invites"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    name: Mapped[str] = mapped_column(String(120))
    note: Mapped[str] = mapped_column(String(200), default="", server_default="")
    invited_by: Mapped[str] = mapped_column(String(36))
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending accepted cancelled expired
    pending_secret: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)
    accepted_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # One waiting invitation per address, even when two admins invite the same person at the same moment.
    __table_args__ = (
        Index(
            "uq_platform_admin_invites_pending_email",
            "email",
            unique=True,
            postgresql_where=text("status = 'pending'"),
            sqlite_where=text("status = 'pending'"),
        ),
    )


class PlatformAudit(Base):
    """Every super admin action, including looking at a payment screenshot. Append-only."""

    __tablename__ = "platform_audit"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    admin_id: Mapped[str] = mapped_column(String(36), index=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    tenant_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    target_id: Mapped[str] = mapped_column(String(36), default="", server_default="")
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str] = mapped_column(String(64), default="", server_default="")
    request_id: Mapped[str] = mapped_column(String(32), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)


class PlatformSetting(Base):
    """Checkout details a super admin can change: prices, merchant name, support contacts, hours."""

    __tablename__ = "platform_settings"
    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


def database(url, statement_timeout_seconds=25):
    if url.startswith("sqlite"):
        options = {"connect_args": {"check_same_thread": False}}
    elif ":6543/" in url:
        # Supabase transaction pooler: no server-side prepared statements, no client pool in serverless.
        from sqlalchemy.pool import NullPool

        options = {"connect_args": {"prepare_threshold": None}, "poolclass": NullPool}
    else:
        options = {}
    engine = create_engine(url, pool_pre_ping=True, **options)
    if url.startswith("sqlite"):

        @event.listens_for(engine, "connect")
        def sqlite_foreign_keys(connection, record):
            connection.execute("PRAGMA foreign_keys=ON")
    elif statement_timeout_seconds:
        # Vercel stops a request after 30 s. SET LOCAL lasts only for this transaction, so it is
        # safe behind Supabase's transaction pooler, where a session-wide SET would leak to others.
        @event.listens_for(engine, "begin")
        def time_limit(connection):
            connection.exec_driver_sql(f"SET LOCAL statement_timeout = '{int(statement_timeout_seconds)}s'")

    return engine, sessionmaker(engine, expire_on_commit=False)
