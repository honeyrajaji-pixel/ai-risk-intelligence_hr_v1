"""severity rubric breakdown + audit log

Adds to support the 6-factor transparent severity rubric + HITL overrides:

1. `risk_items.severity_breakdown_json` (JSON, nullable) — holds the per-
   component scores, weights, rationale, and the composed final score. NULL
   for legacy rows the backfill couldn't reach.

2. `risk_items.severity_status` (varchar) — one of:
       'auto'              — rubric produced the score, no human review
       'pending_review'    — final ≥ 8, sitting in the review queue
       'analyst_approved'  — reviewed, score left unchanged
       'analyst_adjusted'  — reviewed, score (or a component) overridden

3. `severity_audit_log` — append-only log of every component change. One
   row per change event. The breakdown_json on risk_items is the "current
   state"; this table is the "history".

Revision ID: d7e92f15a3b1
Revises: c053ffbbfb5d
Create Date: 2026-05-11
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "d7e92f15a3b1"
down_revision = "c053ffbbfb5d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Two new columns on risk_items
    op.add_column(
        "risk_items",
        sa.Column("severity_breakdown_json", postgresql.JSONB(), nullable=True),
    )
    op.add_column(
        "risk_items",
        sa.Column(
            "severity_status",
            sa.String(length=24),
            nullable=False,
            server_default="auto",
        ),
    )
    op.create_index(
        "ix_risk_items_severity_status",
        "risk_items",
        ["severity_status"],
    )

    # 2. Audit log table
    op.create_table(
        "severity_audit_log",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "risk_item_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("risk_items.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        # Free-form analyst identifier — we don't have auth yet, so we accept
        # whatever the UI sends (defaults to "analyst" if unspecified). Once
        # auth lands, this becomes a FK to users.id.
        sa.Column("analyst_id", sa.String(length=128), nullable=False),
        sa.Column("analyst_name", sa.String(length=128), nullable=True),
        # Which component was changed: 'category', 'entities', 'sentiment',
        # 'source', 'geo', 'time', 'freshness_adj', 'final', 'status'
        sa.Column("component", sa.String(length=32), nullable=False),
        # Stored as strings so we don't lose precision on the freshness adj
        # (which is integer) vs sentiment (float). Caller parses by component.
        sa.Column("old_value", sa.String(length=64), nullable=True),
        sa.Column("new_value", sa.String(length=64), nullable=False),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )


def downgrade() -> None:
    op.drop_table("severity_audit_log")
    op.drop_index("ix_risk_items_severity_status", table_name="risk_items")
    op.drop_column("risk_items", "severity_status")
    op.drop_column("risk_items", "severity_breakdown_json")
