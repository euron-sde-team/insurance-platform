from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    role: Mapped[str] = mapped_column(String(40))
    # Delegated approval ceiling in cents; only meaningful for approvers.
    approval_limit_cents: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class ProductVersion(Base):
    __tablename__ = "product_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    version_code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    line: Mapped[str] = mapped_column(String(40), default="motor")
    base_premium_cents: Mapped[int] = mapped_column(Integer)
    od_limit_cents: Mapped[int] = mapped_column(Integer)
    tp_limit_cents: Mapped[int] = mapped_column(Integer)
    deductible_cents: Mapped[int] = mapped_column(Integer)
    tax_rate_bps: Mapped[int] = mapped_column(Integer, default=1800)
    exclusions: Mapped[str] = mapped_column(Text, default="[]")  # JSON list of strings
    effective_from: Mapped[str] = mapped_column(String(10))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Quote(Base):
    __tablename__ = "quotes"

    id: Mapped[int] = mapped_column(primary_key=True)
    product_version_id: Mapped[int] = mapped_column(ForeignKey("product_versions.id"))
    product_version_code: Mapped[str] = mapped_column(String(40))
    customer_name: Mapped[str] = mapped_column(String(120))
    customer_email: Mapped[str] = mapped_column(String(200))
    asset_make: Mapped[str] = mapped_column(String(120))
    asset_registration: Mapped[str] = mapped_column(String(40))
    asset_age_years: Mapped[int] = mapped_column(Integer)
    claims_last_3_years: Mapped[int] = mapped_column(Integer)
    # Frozen at quote time: rating inputs + computed premium + coverage snapshot (JSON).
    premium_json: Mapped[str] = mapped_column(Text)
    coverage_json: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="draft")  # draft|submitted|approved|declined|referred
    decision_reason_code: Mapped[str] = mapped_column(String(40), default="")
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Policy(Base):
    __tablename__ = "policies"

    id: Mapped[int] = mapped_column(primary_key=True)
    policy_number: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quotes.id"))
    product_version_code: Mapped[str] = mapped_column(String(40))
    customer_name: Mapped[str] = mapped_column(String(120))
    asset_make: Mapped[str] = mapped_column(String(120))
    asset_registration: Mapped[str] = mapped_column(String(40))
    start_date: Mapped[str] = mapped_column(String(10))
    end_date: Mapped[str] = mapped_column(String(10))
    # Frozen coverage + premium snapshot (JSON). Never rewritten after issuance.
    coverage_json: Mapped[str] = mapped_column(Text)
    premium_json: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="active")  # active|expired|cancelled
    issued_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Claim(Base):
    __tablename__ = "claims"

    __table_args__ = (Index("uq_claims_idempotency", "idempotency_key", unique=True,
                            sqlite_where=text("idempotency_key != ''")),)

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    policy_id: Mapped[int] = mapped_column(ForeignKey("policies.id"))
    incident_date: Mapped[str] = mapped_column(String(10))
    incident_location: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    claimant_name: Mapped[str] = mapped_column(String(120))
    claimed_amount_cents: Mapped[int] = mapped_column(Integer)
    assessed_amount_cents: Mapped[int] = mapped_column(Integer, default=0)
    recommendation: Mapped[str] = mapped_column(String(20), default="")  # approve|partial|reject
    reason_code: Mapped[str] = mapped_column(String(40), default="")
    status: Mapped[str] = mapped_column(String(30), default="registered")
    # registered|pending_approval|approved|rejected|settled|paid
    flags: Mapped[str] = mapped_column(Text, default="[]")  # JSON list
    calculation_json: Mapped[str] = mapped_column(Text, default="{}")
    assessed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    approved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(80), default="")
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(primary_key=True)
    claim_id: Mapped[int] = mapped_column(ForeignKey("claims.id"))
    amount_cents: Mapped[int] = mapped_column(Integer)
    reference: Mapped[str] = mapped_column(String(80), unique=True)
    paid_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(30))  # quote|policy|claim
    entity_id: Mapped[int] = mapped_column(Integer)
    from_status: Mapped[str] = mapped_column(String(30), default="")
    to_status: Mapped[str] = mapped_column(String(30))
    actor_id: Mapped[int] = mapped_column(Integer)
    reason_code: Mapped[str] = mapped_column(String(40), default="")
    detail: Mapped[str] = mapped_column(Text, default="")
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
