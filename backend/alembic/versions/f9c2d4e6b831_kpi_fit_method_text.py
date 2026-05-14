"""Widen macro_kpi_links.fit_method from VARCHAR to TEXT.

Phase 6 stores the full human-readable equation string in
fit_method (parallel to the Phase 5 widening of macro_links and
macro_micro_links).
"""
from alembic import op
import sqlalchemy as sa


revision = "f9c2d4e6b831"
down_revision = "e7a1c5b3f8d2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "macro_kpi_links",
        "fit_method",
        existing_type=sa.String(length=32),
        type_=sa.Text(),
    )


def downgrade() -> None:
    op.execute("UPDATE macro_kpi_links SET fit_method = LEFT(fit_method, 32) WHERE fit_method IS NOT NULL")
    op.alter_column(
        "macro_kpi_links",
        "fit_method",
        existing_type=sa.Text(),
        type_=sa.String(length=32),
    )
