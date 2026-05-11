"""unique raw_signal_id on risk_items

Enforces at the DB layer that a raw_signal can produce at most one
risk_item. Together with the pre-insert guard in signal_service, this
closes the duplicate-risk regression path: a stale Celery retry will
either be short-circuited by the guard or fail-fast with an
IntegrityError instead of silently creating a duplicate.

Prerequisite: run cleanup_duplicate_risks once to clear any existing
collisions, otherwise this migration will raise on the CREATE UNIQUE.

Revision ID: e44a1b2c7d91
Revises: 904b2d9c8d15
Create Date: 2026-04-20
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "e44a1b2c7d91"
down_revision: Union[str, None] = "904b2d9c8d15"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The existing non-unique index on raw_signal_id stays — a UNIQUE
    # constraint creates its own implicit unique index, but dropping the
    # non-unique one first avoids two redundant indexes on the column.
    op.drop_index("ix_risk_items_raw_signal_id", table_name="risk_items")
    op.create_unique_constraint(
        "uq_risk_items_raw_signal_id",
        "risk_items",
        ["raw_signal_id"],
    )


def downgrade() -> None:
    op.drop_constraint("uq_risk_items_raw_signal_id", "risk_items", type_="unique")
    op.create_index(
        "ix_risk_items_raw_signal_id",
        "risk_items",
        ["raw_signal_id"],
    )
