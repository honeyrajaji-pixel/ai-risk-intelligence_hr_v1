"""Widen macro_links.fit_method (and macro_micro_links.fit_method)
from VARCHAR(32) to TEXT so the Phase 5/6 transmission fitter can
store the full human-readable equation string.

The 32-char limit was a v1 placeholder when fit_method only held a
short tag like 'ols_lag3'. Phase 5/6 stores the full equation:

    Δlog(sa_fuel_pump_price) = +0.012 +0.45·Δlog(brent_crude)(t-1)
    [ols_logdiff_lag1 | n=75 | adj_R²=0.59]

…which is ~150 chars. TEXT removes the constraint and is the
canonical SQL type for free-form annotations.
"""
from alembic import op
import sqlalchemy as sa


revision = "e7a1c5b3f8d2"
down_revision = "d3f1b5a9c721"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "macro_links",
        "fit_method",
        existing_type=sa.String(length=32),
        type_=sa.Text(),
    )
    op.alter_column(
        "macro_micro_links",
        "fit_method",
        existing_type=sa.String(length=32),
        type_=sa.Text(),
    )


def downgrade() -> None:
    op.execute("UPDATE macro_links SET fit_method = LEFT(fit_method, 32) WHERE fit_method IS NOT NULL")
    op.execute("UPDATE macro_micro_links SET fit_method = LEFT(fit_method, 32) WHERE fit_method IS NOT NULL")
    op.alter_column(
        "macro_links",
        "fit_method",
        existing_type=sa.Text(),
        type_=sa.String(length=32),
    )
    op.alter_column(
        "macro_micro_links",
        "fit_method",
        existing_type=sa.Text(),
        type_=sa.String(length=32),
    )
