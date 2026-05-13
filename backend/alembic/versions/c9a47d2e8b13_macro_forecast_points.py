"""Macro forecast points — 12-month baseline forecast for every macro.

Per-macro forecasts (central + 80% confidence interval) are produced by
the forecast service (ARIMA / SARIMA / random-walk-with-drift / manual
external paste) and used by the new "S2 — Macro Forecast & Shock
Trajectory" panel to:

  • show where each macro is heading absent any shock,
  • show how a user's shock shifts that trajectory month-by-month.

Schema:
  macro_forecast_points
    id              uuid pk
    variable_id     uuid fk → macro_variables.id  (CASCADE on delete)
    horizon_month   date  (1st of month — e.g. 2026-06-01)
    central         float (point estimate)
    lo_80           float (20th percentile)
    hi_80           float (80th percentile)
    source          text  ('arima' | 'sarima' | 'random_walk_drift' |
                           'manual' | 'sarb_mpc' | 'imf_weo' | 'eia_steo')
    source_ref      text  ('ARIMA(1,1,1) v1' | 'SARB MPC Mar-2026' | …)
    generated_at    timestamptz  (when the forecast was produced)

Constraints:
  • unique (variable_id, horizon_month, source) — multiple sources can
    coexist for the same macro/month; one selected as 'best' by the API
    layer (per a small config table or YAML).
  • index on (variable_id, horizon_month) for fast lookup.
  • index on source for filtering.

Revision ID: c9a47d2e8b13
Revises: b5e8c4f29107
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "c9a47d2e8b13"
down_revision = "b5e8c4f29107"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "macro_forecast_points",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column(
            "variable_id",
            sa.UUID(),
            sa.ForeignKey("macro_variables.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("horizon_month", sa.Date(), nullable=False),
        sa.Column("central", sa.Float(), nullable=False),
        sa.Column("lo_80", sa.Float(), nullable=False),
        sa.Column("hi_80", sa.Float(), nullable=False),
        sa.Column(
            "source",
            sa.String(length=32),
            nullable=False,
            comment="arima | sarima | random_walk_drift | manual | sarb_mpc | imf_weo | eia_steo",
        ),
        sa.Column(
            "source_ref",
            sa.String(length=128),
            nullable=True,
            comment="Human-readable source description e.g. 'SARB MPC Mar-2026' or 'ARIMA(1,1,1) v1'",
        ),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "variable_id",
            "horizon_month",
            "source",
            name="uq_macro_forecast_var_month_source",
        ),
    )
    op.create_index(
        "ix_macro_forecast_var_month",
        "macro_forecast_points",
        ["variable_id", "horizon_month"],
    )
    op.create_index(
        "ix_macro_forecast_source",
        "macro_forecast_points",
        ["source"],
    )


def downgrade() -> None:
    op.drop_index("ix_macro_forecast_source", table_name="macro_forecast_points")
    op.drop_index("ix_macro_forecast_var_month", table_name="macro_forecast_points")
    op.drop_table("macro_forecast_points")
