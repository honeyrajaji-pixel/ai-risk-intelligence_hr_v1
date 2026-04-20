"""Governance data model.

Three tables live here (plus extensions to existing `regulations` + `risk_items`
+ `raw_signals`):

  IngestionSource  — authoritative catalog of input sources (RSS, NewsAPI,
                     manual). Every new raw_signal links back via source_id.
                     Carries a trust_tier so Input Governance can colour-code.

  InternalPolicy   — Absa-side policy catalog (group risk appetite, product
                     underwriting rules, operational policies). Mirrored
                     shape to Regulation so the framework matcher treats
                     them symmetrically.

  AgentRun         — per-invocation telemetry for every LLM call that agents
                     make. Drives the Agent Inventory and per-artifact
                     lineage drawer in Model Governance.
"""

from datetime import date, datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class IngestionSource(Base, TimestampMixin):
    """Authoritative source catalog for Input Governance."""

    __tablename__ = "ingestion_sources"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(256))
    kind: Mapped[str] = mapped_column(String(32), index=True)  # rss/newsapi/manual/upload
    url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    jurisdiction: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # 1 = regulator / official; 2 = major publication / wire service;
    # 3 = aggregator / blog / commentary.
    trust_tier: Mapped[int] = mapped_column(Integer, default=3, index=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class InternalPolicy(Base, TimestampMixin):
    """Internal (bank-specific) policies the framework matcher applies."""

    __tablename__ = "internal_policies"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(256))
    owner: Mapped[str | None] = mapped_column(String(128), nullable=True)
    document_ref: Mapped[str | None] = mapped_column(String(256), nullable=True)
    effective_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Matcher hints — mirrors Regulation columns for symmetrical handling.
    applicable_categories: Mapped[list | None] = mapped_column(JSON, nullable=True)
    applicable_subcategories: Mapped[list | None] = mapped_column(JSON, nullable=True)
    keyword_patterns: Mapped[list | None] = mapped_column(JSON, nullable=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class AgentRun(Base):
    """Telemetry row for a single LLM call made by an agent step."""

    __tablename__ = "agent_runs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)

    # Identity of the step that executed
    agent_name: Mapped[str] = mapped_column(String(64), index=True)
    node_name: Mapped[str | None] = mapped_column(String(64), nullable=True)

    # Model / prompt fingerprint
    model: Mapped[str | None] = mapped_column(String(64), nullable=True)
    prompt_hash: Mapped[str | None] = mapped_column(String(16), nullable=True)
    temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    max_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Usage + timing
    tokens_in: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tokens_out: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Artifact linkage — any/all may be null depending on context.
    raw_signal_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("raw_signals.id", ondelete="SET NULL"), nullable=True, index=True
    )
    risk_item_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("risk_items.id", ondelete="SET NULL"), nullable=True, index=True
    )
    shock_run_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("shock_runs.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Truncated previews — enough for an auditor to sanity-check without
    # persisting full prompt + completion text (which can be huge).
    input_preview: Mapped[str | None] = mapped_column(Text, nullable=True)
    output_preview: Mapped[str | None] = mapped_column(Text, nullable=True)

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=datetime.utcnow, index=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
