"""phase5_retail_vertical

Revision ID: c053ffbbfb5d
Revises: 9f30c2a6be5c
Create Date: 2026-05-11 15:50:16.390565

Sprint 1 schema additions:
  1. Three new columns on `domains`: is_vertical, default_t1_codes_json, display_order
  2. New table `vertical_user_shockable` (vertical_id, macro_id)
  3. New table `composite_kri_rules` (target/constituent micro ids + weight + rationale)
  4. Backfill the existing `insurance` Domain row with sane vertical metadata
  5. Insert the new `retail_banking` Domain row (just the row — child rows are
     inserted by the seed script in Task 17)
  6. Backfill `vertical_user_shockable` for insurance T1 (4 rows)
  7. Backfill `composite_kri_rules` from the 3 existing hardcoded insurance composites
     (10 rows)
  8. Insert `sa_house_price_index` macro variable if not present (Tier 1)
  9. Also normalise ingestion_sources + internal_policies slug constraints to
     use named indexes (detected by autogenerate alongside the main changes)
"""
from __future__ import annotations

import json
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

# Keep auto-generated identifiers
revision = "c053ffbbfb5d"
down_revision = "9f30c2a6be5c"
branch_labels = None
depends_on = None


INSURANCE_T1_CODES = ["brent_crude", "usd_zar", "gpr_index", "global_reins_index"]
RETAIL_T1_CODES = [
    "sarb_repo",
    "sa_house_price_index",
    "sa_unemployment",
    "usd_zar",
    "gpr_index",
]

INSURANCE_COMPOSITES = [
    # (composite_slug, [(constituent_slug, weight), ...], rationale, literature_ref)
    (
        "motor_combined_ratio",
        [
            ("motor_claims_severity", 0.40),
            ("motor_claims_frequency", 0.25),
            ("vehicle_theft_loss_ratio", 0.10),
            ("operating_expense_ratio", 0.25),
        ],
        "Motor combined ratio = severity + frequency + theft + opex weighted blend",
        "ABSA AR2024 p.137 (motor book mix)",
    ),
    (
        "property_combined_ratio",
        [
            ("property_repair_cost_index", 0.45),
            ("reinsurance_cost_passthrough", 0.30),
            ("operating_expense_ratio", 0.25),
        ],
        "Property combined ratio = repair index + reinsurance pass-through + opex",
        "ABSA AR2024 p.137",
    ),
    (
        "life_solvency_capital_ratio",
        [
            ("life_asset_value", 0.55),
            ("life_liability_value", -0.55),  # signed: liability up = SCR down
            ("investment_portfolio_yield", 0.10),
        ],
        "SCR ratio responds inversely to liability change and positively to assets",
        "Solvency II / SAM technical specification",
    ),
]


def upgrade() -> None:
    # ── Tables ─────────────────────────────────────────────────────────
    op.create_table(
        "vertical_user_shockable",
        sa.Column("vertical_id", sa.Uuid(), nullable=False),
        sa.Column("macro_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["vertical_id"], ["domains.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["macro_id"], ["macro_variables.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("vertical_id", "macro_id"),
    )

    op.create_table(
        "composite_kri_rules",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("target_micro_id", sa.Uuid(), nullable=False),
        sa.Column("constituent_micro_id", sa.Uuid(), nullable=False),
        sa.Column("weight", sa.Float(), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("literature_ref", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("CURRENT_TIMESTAMP"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["target_micro_id"], ["domain_micro_variables.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["constituent_micro_id"],
            ["domain_micro_variables.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "target_micro_id",
            "constituent_micro_id",
            name="uq_composite_target_constituent_pair",
        ),
    )
    op.create_index(
        op.f("ix_composite_kri_rules_target_micro_id"),
        "composite_kri_rules",
        ["target_micro_id"],
        unique=False,
    )

    # ── Columns on domains ─────────────────────────────────────────────
    op.add_column(
        "domains",
        sa.Column(
            "is_vertical",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
    )
    op.add_column(
        "domains",
        sa.Column(
            "default_t1_codes_json",
            sa.JSON(),
            nullable=False,
            server_default=sa.text("'[]'"),
        ),
    )
    op.add_column(
        "domains",
        sa.Column(
            "display_order",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("100"),
        ),
    )

    # ── ingestion_sources / internal_policies slug index normalisation ──
    # autogenerate detected these: drop old unnamed unique constraints,
    # replace with named indexes (both are still effectively unique=True).
    op.drop_constraint(op.f("ingestion_sources_slug_key"), "ingestion_sources", type_="unique")
    op.create_index(op.f("ix_ingestion_sources_slug"), "ingestion_sources", ["slug"], unique=True)
    op.drop_constraint(op.f("internal_policies_slug_key"), "internal_policies", type_="unique")
    op.create_index(op.f("ix_internal_policies_slug"), "internal_policies", ["slug"], unique=True)

    # ── Backfill: insurance Domain ─────────────────────────────────────
    conn = op.get_bind()
    conn.execute(
        sa.text(
            """
            UPDATE domains
               SET is_vertical = TRUE,
                   default_t1_codes_json = :codes,
                   display_order = 10
             WHERE slug = 'insurance'
            """
        ),
        {"codes": json.dumps(INSURANCE_T1_CODES)},
    )

    # ── Insert retail_banking Domain (just the parent row) ─────────────
    retail_id = uuid4()
    conn.execute(
        sa.text(
            """
            INSERT INTO domains
                (id, slug, name, description, is_active, is_vertical,
                 default_t1_codes_json, display_order, created_at, updated_at)
            VALUES
                (:id, 'retail_banking', 'Retail Banking',
                 'Personal lending portfolio — secured + unsecured + revolving',
                 TRUE, TRUE, :codes, 20,
                 CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            ON CONFLICT (slug) DO NOTHING
            """
        ),
        {"id": str(retail_id), "codes": json.dumps(RETAIL_T1_CODES)},
    )

    # ── Backfill: insurance vertical_user_shockable ────────────────────
    conn.execute(
        sa.text(
            """
            INSERT INTO vertical_user_shockable
                (vertical_id, macro_id, created_at, updated_at)
            SELECT d.id, m.id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
              FROM domains d
              CROSS JOIN macro_variables m
             WHERE d.slug = 'insurance' AND m.code = ANY(:codes)
            ON CONFLICT DO NOTHING
            """
        ),
        {"codes": INSURANCE_T1_CODES},
    )

    # ── Backfill: insurance composite_kri_rules ────────────────────────
    for composite_slug, parts, rationale, lit_ref in INSURANCE_COMPOSITES:
        # Resolve target micro id (assumes it exists from prior seeds)
        target_row = conn.execute(
            sa.text(
                "SELECT id FROM domain_micro_variables WHERE slug = :s LIMIT 1"
            ),
            {"s": composite_slug},
        ).first()
        if target_row is None:
            continue  # composite micro hasn't been seeded yet — skip
        target_id = target_row[0]
        for constituent_slug, weight in parts:
            constituent_row = conn.execute(
                sa.text(
                    "SELECT id FROM domain_micro_variables WHERE slug = :s LIMIT 1"
                ),
                {"s": constituent_slug},
            ).first()
            if constituent_row is None:
                continue
            conn.execute(
                sa.text(
                    """
                    INSERT INTO composite_kri_rules
                        (id, target_micro_id, constituent_micro_id, weight,
                         rationale, literature_ref, created_at, updated_at)
                    VALUES
                        (:id, :tgt, :con, :w, :r, :lr,
                         CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ON CONFLICT (target_micro_id, constituent_micro_id) DO NOTHING
                    """
                ),
                {
                    "id": str(uuid4()),
                    "tgt": target_id,
                    "con": constituent_row[0],
                    "w": weight,
                    "r": rationale,
                    "lr": lit_ref,
                },
            )

    # ── Insert sa_house_price_index macro variable if missing ──────────
    conn.execute(
        sa.text(
            """
            INSERT INTO macro_variables
                (id, code, name, tier, unit, cadence, source_adapter,
                 is_user_shockable, description, created_at, updated_at)
            SELECT
                :id, 'sa_house_price_index', 'SA House Price Index',
                1, 'index', 'monthly', 'synthetic_anchored:hpi',
                FALSE, 'Composite SA residential property price index',
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
            WHERE NOT EXISTS (
                SELECT 1 FROM macro_variables WHERE code = 'sa_house_price_index'
            )
            """
        ),
        {"id": str(uuid4())},
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_internal_policies_slug"), table_name="internal_policies")
    op.create_unique_constraint(op.f("internal_policies_slug_key"), "internal_policies", ["slug"])
    op.drop_index(op.f("ix_ingestion_sources_slug"), table_name="ingestion_sources")
    op.create_unique_constraint(op.f("ingestion_sources_slug_key"), "ingestion_sources", ["slug"])

    op.drop_index(
        op.f("ix_composite_kri_rules_target_micro_id"),
        table_name="composite_kri_rules",
    )
    op.drop_table("composite_kri_rules")
    op.drop_table("vertical_user_shockable")

    op.drop_column("domains", "display_order")
    op.drop_column("domains", "default_t1_codes_json")
    op.drop_column("domains", "is_vertical")

    # Note: we deliberately don't roll back the retail_banking Domain row or
    # the sa_house_price_index row — they're harmless if left behind and may
    # be referenced by later migrations.
