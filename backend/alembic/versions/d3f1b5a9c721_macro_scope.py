"""Macro scope tagging (global vs local).

Adds a `scope` column to `macro_variables` so the system can
distinguish global macros (oil, USD index, GPR, global rates, risk
sentiment) from SA-local macros (sarb_repo, sa_unemployment,
sa_cpi_yoy, usd_zar, sa_house_price_index, etc.).

The distinction is *orthogonal to* the existing `tier` column (which
encodes "primary visible" vs "secondary computed"). A tier-1 driver
can be either global or local; a tier-2 transmission target is
typically local. We add a new dedicated field rather than overload
tier so the existing tier semantics stay untouched.

This metadata is what the Phase 5 transmission-fitter (Global → SA
macro regression) will read to pick its independents (`scope='global'`)
and its target candidates (`scope='local'`).

Schema:
  macro_variables.scope  TEXT NOT NULL DEFAULT 'local'
                         CHECK (scope IN ('global','local'))

Existing rows are tagged via the seed loader on the next
`sync_after_migration`; the migration only sets the column up.
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "d3f1b5a9c721"
down_revision = "c9a47d2e8b13"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add nullable first so existing rows accept the default, then
    # backfill, then enforce NOT NULL + CHECK.
    op.add_column(
        "macro_variables",
        sa.Column("scope", sa.String(length=16), nullable=True),
    )
    op.execute("UPDATE macro_variables SET scope = 'local' WHERE scope IS NULL")
    op.alter_column(
        "macro_variables",
        "scope",
        existing_type=sa.String(length=16),
        nullable=False,
        server_default=sa.text("'local'"),
    )
    op.create_check_constraint(
        "ck_macro_variables_scope_valid",
        "macro_variables",
        "scope IN ('global', 'local')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_macro_variables_scope_valid", "macro_variables", type_="check")
    op.drop_column("macro_variables", "scope")
