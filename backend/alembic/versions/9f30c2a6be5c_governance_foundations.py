"""governance foundations

Adds the data layer for Model + Input Governance:

  - agent_runs          — per-invocation telemetry (who, what, how long)
  - internal_policies   — Absa-side policy catalog (risk appetite, underwriting,
                          product policies)
  - ingestion_sources   — RSS/NewsAPI/manual source catalog with trust tier
  - regulations.authority — issuer (PA, FSCA, SARB, IFRS, etc.)
  - risk_items.internal_refs_json / regulatory_refs_json — dual-framework tags
                          produced by the post-hoc framework matcher
  - raw_signals.source_id FK — links a signal to its authoritative source row

Forward-only: we do not backfill historic risk_items or raw_signals. Existing
rows keep their current columns; governance visibility begins with the next
signal processed after deploy.

Revision ID: 9f30c2a6be5c
Revises: e44a1b2c7d91
Create Date: 2026-04-20
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "9f30c2a6be5c"
down_revision: Union[str, None] = "e44a1b2c7d91"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── ingestion_sources ──────────────────────────────────────────
    op.create_table(
        "ingestion_sources",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(length=64), nullable=False, unique=True),
        sa.Column("display_name", sa.String(length=256), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),   # rss/newsapi/manual/upload
        sa.Column("url", sa.String(length=2048), nullable=True),
        sa.Column("jurisdiction", sa.String(length=64), nullable=True),
        # Trust tier: 1 = regulator/official, 2 = major publication, 3 = aggregator
        sa.Column("trust_tier", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_ingestion_sources_kind", "ingestion_sources", ["kind"])
    op.create_index("ix_ingestion_sources_trust_tier", "ingestion_sources", ["trust_tier"])

    # raw_signals → ingestion_sources (nullable FK; historic rows stay unlinked)
    op.add_column("raw_signals", sa.Column("source_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_raw_signals_source_id",
        "raw_signals", "ingestion_sources",
        ["source_id"], ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_raw_signals_source_id", "raw_signals", ["source_id"])

    # ── internal_policies ──────────────────────────────────────────
    op.create_table(
        "internal_policies",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(length=64), nullable=False, unique=True),
        sa.Column("name", sa.String(length=256), nullable=False),
        # Which owner / committee governs this policy
        sa.Column("owner", sa.String(length=128), nullable=True),
        sa.Column("document_ref", sa.String(length=256), nullable=True),
        sa.Column("effective_date", sa.Date(), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        # Matcher hints — same shape as regulations
        sa.Column("applicable_categories", sa.JSON(), nullable=True),
        sa.Column("applicable_subcategories", sa.JSON(), nullable=True),
        sa.Column("keyword_patterns", sa.JSON(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_internal_policies_category", "internal_policies", ["category"])

    # ── regulations: add issuing authority + version + keyword patterns ─────
    op.add_column("regulations", sa.Column("authority", sa.String(length=64), nullable=True))
    op.add_column("regulations", sa.Column("version", sa.String(length=32), nullable=True))
    op.add_column("regulations", sa.Column("keyword_patterns", sa.JSON(), nullable=True))

    # ── risk_items: dual-framework references (new canonical columns) ──────
    # The legacy regulations_json stays for backward compatibility — new code
    # writes to the two split columns. A future cleanup can drop regulations_json.
    op.add_column("risk_items", sa.Column("internal_refs_json", sa.JSON(), nullable=True))
    op.add_column("risk_items", sa.Column("regulatory_refs_json", sa.JSON(), nullable=True))

    # ── agent_runs ─────────────────────────────────────────────────
    op.create_table(
        "agent_runs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("agent_name", sa.String(length=64), nullable=False),
        # node_name disambiguates sub-steps inside a multi-node agent (e.g. "classify", "score")
        sa.Column("node_name", sa.String(length=64), nullable=True),
        sa.Column("model", sa.String(length=64), nullable=True),
        sa.Column("prompt_hash", sa.String(length=16), nullable=True),  # short hash for drift detection
        sa.Column("temperature", sa.Float(), nullable=True),
        sa.Column("max_tokens", sa.Integer(), nullable=True),
        sa.Column("tokens_in", sa.Integer(), nullable=True),
        sa.Column("tokens_out", sa.Integer(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("success", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("error_message", sa.Text(), nullable=True),
        # Linkage (any or all may be null)
        sa.Column("raw_signal_id", sa.Uuid(), sa.ForeignKey("raw_signals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("risk_item_id", sa.Uuid(), sa.ForeignKey("risk_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("shock_run_id", sa.Uuid(), sa.ForeignKey("shock_runs.id", ondelete="SET NULL"), nullable=True),
        # Small, truncated snippets for diagnostic review (not full payloads)
        sa.Column("input_preview", sa.Text(), nullable=True),
        sa.Column("output_preview", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_agent_runs_agent_name", "agent_runs", ["agent_name"])
    op.create_index("ix_agent_runs_raw_signal_id", "agent_runs", ["raw_signal_id"])
    op.create_index("ix_agent_runs_risk_item_id", "agent_runs", ["risk_item_id"])
    op.create_index("ix_agent_runs_shock_run_id", "agent_runs", ["shock_run_id"])
    op.create_index("ix_agent_runs_started_at", "agent_runs", ["started_at"])


def downgrade() -> None:
    op.drop_index("ix_agent_runs_started_at", table_name="agent_runs")
    op.drop_index("ix_agent_runs_shock_run_id", table_name="agent_runs")
    op.drop_index("ix_agent_runs_risk_item_id", table_name="agent_runs")
    op.drop_index("ix_agent_runs_raw_signal_id", table_name="agent_runs")
    op.drop_index("ix_agent_runs_agent_name", table_name="agent_runs")
    op.drop_table("agent_runs")

    op.drop_column("risk_items", "regulatory_refs_json")
    op.drop_column("risk_items", "internal_refs_json")

    op.drop_column("regulations", "keyword_patterns")
    op.drop_column("regulations", "version")
    op.drop_column("regulations", "authority")

    op.drop_index("ix_internal_policies_category", table_name="internal_policies")
    op.drop_table("internal_policies")

    op.drop_index("ix_raw_signals_source_id", table_name="raw_signals")
    op.drop_constraint("fk_raw_signals_source_id", "raw_signals", type_="foreignkey")
    op.drop_column("raw_signals", "source_id")

    op.drop_index("ix_ingestion_sources_trust_tier", table_name="ingestion_sources")
    op.drop_index("ix_ingestion_sources_kind", table_name="ingestion_sources")
    op.drop_table("ingestion_sources")
