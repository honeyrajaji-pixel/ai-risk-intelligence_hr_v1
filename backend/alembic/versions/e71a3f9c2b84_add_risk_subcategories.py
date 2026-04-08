"""Add risk subcategories table and subcategory/tags fields to risk_items

Revision ID: e71a3f9c2b84
Revises: c60b57d78bcb
Create Date: 2026-03-10 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e71a3f9c2b84"
down_revision: Union[str, None] = "c60b57d78bcb"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ── Seed data for the 39 reference subcategories ────────────────────────

SEED_SUBCATEGORIES = [
    # Credit
    {"slug": "consumer_stress", "label": "Consumer Stress", "primary_categories": '["credit", "market"]', "color": "#ef4444"},
    {"slug": "corporate_defaults", "label": "Corporate Defaults", "primary_categories": '["credit"]', "color": "#dc2626"},
    {"slug": "npl_increase", "label": "NPL / Loan Loss Increase", "primary_categories": '["credit"]', "color": "#b91c1c"},
    {"slug": "concentration_risk", "label": "Portfolio Concentration", "primary_categories": '["credit", "market"]', "color": "#991b1b"},
    {"slug": "credit_deterioration", "label": "Credit Deterioration", "primary_categories": '["credit"]', "color": "#7f1d1d"},
    # Fraud
    {"slug": "card_fraud", "label": "Card Fraud", "primary_categories": '["fraud"]', "color": "#f97316"},
    {"slug": "identity_fraud", "label": "Identity Fraud", "primary_categories": '["fraud"]', "color": "#ea580c"},
    {"slug": "money_laundering", "label": "Money Laundering / AML", "primary_categories": '["fraud"]', "color": "#c2410c"},
    {"slug": "insider_fraud", "label": "Insider Fraud", "primary_categories": '["fraud"]', "color": "#9a3412"},
    {"slug": "cyber_fraud", "label": "Cyber-Enabled Fraud", "primary_categories": '["fraud", "cyber"]', "color": "#7c2d12"},
    {"slug": "sanctions_evasion", "label": "Sanctions Evasion", "primary_categories": '["fraud", "regulatory"]', "color": "#fb923c"},
    {"slug": "market_manipulation", "label": "Market Manipulation", "primary_categories": '["fraud", "market"]', "color": "#fdba74"},
    # Market
    {"slug": "interest_rate_risk", "label": "Interest Rate Risk", "primary_categories": '["market"]', "color": "#eab308"},
    {"slug": "fx_risk", "label": "FX / Currency Risk", "primary_categories": '["market"]', "color": "#ca8a04"},
    {"slug": "commodity_risk", "label": "Commodity Risk", "primary_categories": '["market"]', "color": "#a16207"},
    {"slug": "geopolitical_risk", "label": "Geopolitical Risk", "primary_categories": '["market", "regulatory"]', "color": "#854d0e"},
    {"slug": "us_tariff", "label": "US Tariff / Trade War", "primary_categories": '["market", "regulatory"]', "color": "#713f12"},
    {"slug": "macroeconomic_development", "label": "Macroeconomic Development", "primary_categories": '["market", "credit"]', "color": "#facc15"},
    {"slug": "increased_competition", "label": "Increased Competition", "primary_categories": '["market", "operational"]', "color": "#fde047"},
    # Operational
    {"slug": "third_party_resilience", "label": "Third Party Operational Resilience", "primary_categories": '["operational"]', "color": "#22c55e"},
    {"slug": "business_interruption", "label": "Business Interruption", "primary_categories": '["operational"]', "color": "#16a34a"},
    {"slug": "skill_shortage", "label": "Skill Shortage", "primary_categories": '["operational"]', "color": "#15803d"},
    {"slug": "process_failure", "label": "Process / Control Failure", "primary_categories": '["operational"]', "color": "#166534"},
    {"slug": "data_quality", "label": "Data Quality", "primary_categories": '["operational", "model"]', "color": "#14532d"},
    {"slug": "system_outage", "label": "System Outage", "primary_categories": '["operational", "cyber"]', "color": "#4ade80"},
    # Model
    {"slug": "model_drift", "label": "Model Drift / Degradation", "primary_categories": '["model"]', "color": "#a855f7"},
    {"slug": "model_validation", "label": "Model Validation", "primary_categories": '["model"]', "color": "#9333ea"},
    {"slug": "ai_risk", "label": "AI Risk", "primary_categories": '["model", "cyber", "operational"]', "color": "#7e22ce"},
    {"slug": "limit_breach", "label": "Risk Limit Breach", "primary_categories": '["model", "operational"]', "color": "#6b21a8"},
    # Regulatory
    {"slug": "new_regulation", "label": "New Regulation", "primary_categories": '["regulatory"]', "color": "#3b82f6"},
    {"slug": "enforcement_action", "label": "Regulatory Enforcement", "primary_categories": '["regulatory"]', "color": "#2563eb"},
    {"slug": "compliance_failure", "label": "Compliance Failure", "primary_categories": '["regulatory"]', "color": "#1d4ed8"},
    # Climate
    {"slug": "esg_risk", "label": "ESG Risk", "primary_categories": '["climate", "regulatory"]', "color": "#14b8a6"},
    {"slug": "physical_climate_risk", "label": "Physical Climate Risk", "primary_categories": '["climate"]', "color": "#0d9488"},
    {"slug": "transition_risk", "label": "Climate Transition Risk", "primary_categories": '["climate", "market"]', "color": "#0f766e"},
    # Cyber
    {"slug": "data_breach", "label": "Data Breach", "primary_categories": '["cyber"]', "color": "#ec4899"},
    {"slug": "ransomware", "label": "Ransomware", "primary_categories": '["cyber"]', "color": "#db2777"},
    {"slug": "supply_chain_attack", "label": "Supply Chain Cyber Attack", "primary_categories": '["cyber", "operational"]', "color": "#be185d"},
    {"slug": "ddos", "label": "DDoS / Service Disruption", "primary_categories": '["cyber", "operational"]', "color": "#9d174d"},
]


def upgrade() -> None:
    # 1. Create risk_subcategories reference table
    op.create_table(
        "risk_subcategories",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("slug", sa.String(64), nullable=False),
        sa.Column("label", sa.String(128), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("primary_categories", sa.JSON(), nullable=True),
        sa.Column("color", sa.String(20), nullable=True),
        sa.Column("is_seed", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_risk_subcategories_slug", "risk_subcategories", ["slug"])

    # 2. Add subcategory & tags_json columns to risk_items
    op.add_column("risk_items", sa.Column("subcategory", sa.String(128), nullable=True))
    op.add_column("risk_items", sa.Column("tags_json", sa.JSON(), nullable=True))
    op.create_index("ix_risk_items_subcategory", "risk_items", ["subcategory"])

    # 3. Seed the 39 reference subcategories
    subcategories_table = sa.table(
        "risk_subcategories",
        sa.column("slug", sa.String),
        sa.column("label", sa.String),
        sa.column("primary_categories", sa.JSON),
        sa.column("color", sa.String),
        sa.column("is_seed", sa.Boolean),
    )
    rows = [
        {
            "slug": s["slug"],
            "label": s["label"],
            "primary_categories": s["primary_categories"],
            "color": s["color"],
            "is_seed": True,
        }
        for s in SEED_SUBCATEGORIES
    ]
    op.bulk_insert(subcategories_table, rows)


def downgrade() -> None:
    op.drop_index("ix_risk_items_subcategory", table_name="risk_items")
    op.drop_column("risk_items", "tags_json")
    op.drop_column("risk_items", "subcategory")
    op.drop_index("ix_risk_subcategories_slug", table_name="risk_subcategories")
    op.drop_table("risk_subcategories")
