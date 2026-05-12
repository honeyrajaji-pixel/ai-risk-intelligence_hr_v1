"""Add kpi_results_json to shock_runs (Portfolio KPI cascade output).

The macro shock simulator now produces three parallel result blobs per
horizon period:
  - macro_results_json  (existing)  — cascade through macro_links
  - micro_results_json  (existing)  — cascade through macro_micro_links
  - kpi_results_json    (new)       — cascade through macro_kpi_links

Without this column, projected portfolio-KPI movements can't be persisted
on a ShockRun, so historical runs would lose the new view on refresh.

Revision ID: a3b8d2e6c5f1
Revises: f4c20a7b8e93
Create Date: 2026-05-12
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "a3b8d2e6c5f1"
down_revision = "f4c20a7b8e93"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "shock_runs",
        sa.Column("kpi_results_json", postgresql.JSONB(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("shock_runs", "kpi_results_json")
