"""Retail-banking KPI segmentation model.

Adds:
  1. `retail_kpis`              — catalogue of 15 portfolio KPIs (the unit
                                  CRO/CRC committees actually look at), with
                                  min/max acceptable bands, direction, and
                                  which products each KPI applies to.

  2. `retail_kpi_observations`  — time-series of KPI values sliced by a
                                  6-dim segment (product, portfolio,
                                  portfolio2, customer_type, mob_bucket,
                                  rc_bucket) carried as JSONB. Pivoted
                                  model (Option B) — segments are query-
                                  time, not catalogue-time. Avoids the
                                  ~720-row Cartesian explosion.

  3. `macro_kpi_links`          — elasticities from the 5 retail T1 macros
                                  to each KPI. Mirrors macro_micro_links
                                  but at the broader KPI level.

KRI thresholds live in the existing `kri_thresholds` table — the seeder
auto-maps each KPI's min/max into green_max/amber_max so the review
queue picks them up without schema change.

Revision ID: f4c20a7b8e93
Revises: d7e92f15a3b1
Create Date: 2026-05-12
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "f4c20a7b8e93"
down_revision = "d7e92f15a3b1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. retail_kpis catalogue
    op.create_table(
        "retail_kpis",
        sa.Column("slug", sa.String(64), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column(
            "category_group",
            sa.String(32),
            nullable=False,
            comment="Acquisition | Performance | Arrears | NPL | Recovery | Profitability",
        ),
        sa.Column("description", sa.Text, nullable=True),
        sa.Column("unit", sa.String(32), nullable=False),
        sa.Column(
            "direction",
            sa.String(20),
            nullable=False,
            comment="higher_is_better | lower_is_better",
        ),
        sa.Column("min_acceptable", sa.Float, nullable=False),
        sa.Column("max_acceptable", sa.Float, nullable=False),
        # Which products this KPI applies to. Empty/null = all products.
        sa.Column(
            "product_applicability",
            postgresql.JSONB(),
            nullable=True,
            comment="list of product slugs (vehicle, home_loan, credit_card, personal_loan, od)",
        ),
        sa.Column("display_order", sa.Integer, nullable=False, server_default="100"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )

    # 2. retail_kpi_observations — pivoted segment-as-JSONB model
    op.create_table(
        "retail_kpi_observations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "kpi_slug",
            sa.String(64),
            sa.ForeignKey("retail_kpis.slug", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        # 6-dim segment context, e.g. {"product": "vehicle", "portfolio":
        # "AVAF", "portfolio2": "non_taxi", "customer_type": "ETB",
        # "mob_bucket": "gt_12", "rc_bucket": "low_1_4"}. Keys may be
        # omitted for "all" / aggregate observations. Indexed via GIN for
        # segment-filter queries.
        sa.Column("segment_jsonb", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("value", sa.Float, nullable=False),
        sa.Column("observed_at", sa.Date, nullable=False, index=True),
        sa.Column(
            "source_type",
            sa.String(40),
            nullable=False,
            server_default="manual",
            comment="ncr | absa_disclosure | manual | synthetic_anchored",
        ),
        sa.Column("source_doc", sa.Text, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
    )
    op.create_index(
        "ix_retail_kpi_obs_segment_gin",
        "retail_kpi_observations",
        ["segment_jsonb"],
        postgresql_using="gin",
    )
    op.create_index(
        "ix_retail_kpi_obs_kpi_observed",
        "retail_kpi_observations",
        ["kpi_slug", "observed_at"],
    )

    # 3. macro_kpi_links — elasticities from macros to KPIs
    op.create_table(
        "macro_kpi_links",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "macro_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("macro_variables.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "kpi_slug",
            sa.String(64),
            sa.ForeignKey("retail_kpis.slug", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("elasticity_curated", sa.Float, nullable=False),
        sa.Column("elasticity_fitted", sa.Float, nullable=True),
        sa.Column("fit_r2", sa.Float, nullable=True),
        sa.Column("fit_sample_n", sa.Integer, nullable=True),
        sa.Column("fit_method", sa.String(40), nullable=True),
        sa.Column("blend_weight_curated", sa.Float, nullable=False, server_default="1.0"),
        sa.Column("lag_months", sa.Integer, nullable=False, server_default="0"),
        sa.Column("rationale", sa.Text, nullable=False),
        sa.Column("literature_ref", sa.String(256), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.UniqueConstraint("macro_id", "kpi_slug", name="uq_macro_kpi_link"),
    )


def downgrade() -> None:
    op.drop_table("macro_kpi_links")
    op.drop_index("ix_retail_kpi_obs_kpi_observed", table_name="retail_kpi_observations")
    op.drop_index("ix_retail_kpi_obs_segment_gin", table_name="retail_kpi_observations")
    op.drop_table("retail_kpi_observations")
    op.drop_table("retail_kpis")
