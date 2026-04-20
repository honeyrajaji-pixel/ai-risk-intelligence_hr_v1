"""add shock_run source provenance

Adds two nullable columns to shock_runs so we can trace a run back to the
threat cluster that triggered it (Prism bridge).

  source_type            — e.g. 'threat_cluster' | 'manual' | NULL
  source_snapshot_json   — full snapshot of the source entity at click time
                           (denormalised; cluster can re-cluster freely later)

Revision ID: 904b2d9c8d15
Revises: 3b3e06585e58
Create Date: 2026-04-20
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "904b2d9c8d15"
down_revision: Union[str, None] = "3b3e06585e58"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "shock_runs",
        sa.Column("source_type", sa.String(length=32), nullable=True),
    )
    op.add_column(
        "shock_runs",
        sa.Column("source_snapshot_json", sa.JSON(), nullable=True),
    )
    op.create_index(
        "ix_shock_runs_source_type",
        "shock_runs",
        ["source_type"],
    )


def downgrade() -> None:
    op.drop_index("ix_shock_runs_source_type", table_name="shock_runs")
    op.drop_column("shock_runs", "source_snapshot_json")
    op.drop_column("shock_runs", "source_type")
