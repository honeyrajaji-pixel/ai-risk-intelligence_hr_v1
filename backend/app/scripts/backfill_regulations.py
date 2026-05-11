"""Backfill existing risks with regulation codes based on category matching.

Usage:
    python -m app.scripts.backfill_regulations
"""

import structlog
from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.risk import RiskItem
from app.models.regulation import Regulation

logger = structlog.get_logger()


def backfill():
    db = SyncSessionLocal()
    try:
        # Load all active regulations
        regs = db.execute(
            select(Regulation).where(Regulation.is_active == True)  # noqa: E712
        ).scalars().all()

        # Get risks without regulations
        risks = db.execute(
            select(RiskItem).where(RiskItem.regulations_json.is_(None))
        ).scalars().all()

        print(f"Backfilling {len(risks)} risks with regulation codes...")

        count = 0
        for risk in risks:
            category = risk.category.value if hasattr(risk.category, "value") else str(risk.category)
            subcategory = risk.subcategory

            matched = []
            for reg in regs:
                cats = reg.applicable_categories or []
                subcats = reg.applicable_subcategories or []
                if category in cats or (subcategory and subcategory in subcats):
                    matched.append(reg.code)

            if matched:
                risk.regulations_json = matched
                count += 1

            if count % 500 == 0 and count > 0:
                db.commit()
                print(f"  {count} updated...")

        db.commit()
        print(f"Done: {count} risks updated with regulation codes")
    finally:
        db.close()


if __name__ == "__main__":
    backfill()
