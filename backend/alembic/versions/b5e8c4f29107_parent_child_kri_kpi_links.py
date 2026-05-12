"""Parent-child KRI ↔ KPI relationship.

Phase F refactor: stop double-representing the same metric. KPIs are the
portfolio-level headline; KRIs are sub-signals — some are per-product
constituents that *compose up* into a KPI, others are pure behavioural
leading indicators with no KPI peer.

Adds:
  • retail_kpis.composition_kind  — 'aggregate_of_micros' | 'direct_signal'
                                     | 'behavioural'  (visible in the UI to
                                     explain what kind of metric this is)
  • domain_micro_variables.composes_kpi_slug — FK-by-string to the KPI slug
                                     a per-product KRI rolls into. NULL for
                                     behavioural / standalone KRIs.

The string FK (not a UUID FK) keeps the migration simple — retail_kpis uses
slug as its primary key and the cross-domain table doesn't need cascade.

Revision ID: b5e8c4f29107
Revises: a3b8d2e6c5f1
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "b5e8c4f29107"
down_revision = "a3b8d2e6c5f1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "retail_kpis",
        sa.Column(
            "composition_kind",
            sa.String(length=32),
            nullable=False,
            server_default="direct_signal",
            comment="aggregate_of_micros | direct_signal | behavioural",
        ),
    )
    op.add_column(
        "domain_micro_variables",
        sa.Column(
            "composes_kpi_slug",
            sa.String(length=64),
            nullable=True,
            comment="slug of the retail KPI this KRI is a constituent of; NULL = standalone",
        ),
    )
    op.create_index(
        "ix_micro_composes_kpi",
        "domain_micro_variables",
        ["composes_kpi_slug"],
    )


def downgrade() -> None:
    op.drop_index("ix_micro_composes_kpi", table_name="domain_micro_variables")
    op.drop_column("domain_micro_variables", "composes_kpi_slug")
    op.drop_column("retail_kpis", "composition_kind")
