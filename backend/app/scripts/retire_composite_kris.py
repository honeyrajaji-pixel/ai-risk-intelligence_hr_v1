"""Phase F — retire the 3 duplicate composite KRIs.

These were exact duplicates of the new retail KPIs:
  - retail_credit_loss_ratio   ↔ loan_loss_ratio (KPI)
  - retail_provision_coverage  ↔ ecl_coverage (KPI)
  - retail_capital_consumption ↔ rorc-shaped capital (KPI side)

Parent-child composition now lives in `domain_micro_variables.composes_kpi_slug`.
This script removes the duplicate rows (and everything that referenced them)
in dependency order. Idempotent — re-running on a cleaned DB reports zero
deletions per category.
"""
from __future__ import annotations

import asyncio
from sqlalchemy import delete, select

from app.core.database import AsyncSessionLocal
from app.models.composite_kri import CompositeKriRule
from app.models.domain import Domain, DomainMicroVariable
from app.models.kri_threshold import KRIThreshold
from app.models.macro import MacroMicroLink, MicroVariableBaseline


DUPLICATE_COMPOSITE_SLUGS = [
    "retail_credit_loss_ratio",
    "retail_provision_coverage",
    "retail_capital_consumption",
]


async def main():
    stats = {
        "composite_rules_deleted": 0,
        "macro_micro_links_deleted": 0,
        "kri_thresholds_deleted": 0,
        "baselines_deleted": 0,
        "micros_deleted": 0,
    }
    async with AsyncSessionLocal() as db:
        retail = (await db.execute(
            select(Domain).where(Domain.slug == "retail_banking")
        )).scalar_one_or_none()
        if retail is None:
            print("retail_banking domain not found — nothing to do")
            return

        # Find the 3 micros by slug (may not exist if already retired)
        micros = (await db.execute(
            select(DomainMicroVariable).where(
                DomainMicroVariable.domain_id == retail.id,
                DomainMicroVariable.slug.in_(DUPLICATE_COMPOSITE_SLUGS),
            )
        )).scalars().all()
        if not micros:
            print("No duplicate composite micros found — already retired")
            return

        micro_ids = [m.id for m in micros]
        print(f"Found {len(micros)} duplicate composites: {[m.slug for m in micros]}")

        # 1. Delete composite_kri_rules where any of these are target OR constituent
        deleted = await db.execute(
            delete(CompositeKriRule).where(
                (CompositeKriRule.target_micro_id.in_(micro_ids))
                | (CompositeKriRule.constituent_micro_id.in_(micro_ids))
            )
        )
        stats["composite_rules_deleted"] = deleted.rowcount or 0

        # 2. Delete macro_micro_links pointing at these
        deleted = await db.execute(
            delete(MacroMicroLink).where(MacroMicroLink.micro_id.in_(micro_ids))
        )
        stats["macro_micro_links_deleted"] = deleted.rowcount or 0

        # 3. Delete KRI thresholds for these slugs in retail_banking
        deleted = await db.execute(
            delete(KRIThreshold).where(
                KRIThreshold.domain_id == retail.id,
                KRIThreshold.variable_slug.in_(DUPLICATE_COMPOSITE_SLUGS),
            )
        )
        stats["kri_thresholds_deleted"] = deleted.rowcount or 0

        # 4. Delete baselines
        deleted = await db.execute(
            delete(MicroVariableBaseline).where(
                MicroVariableBaseline.micro_id.in_(micro_ids)
            )
        )
        stats["baselines_deleted"] = deleted.rowcount or 0

        # 5. Delete the DomainMicroVariable rows themselves
        deleted = await db.execute(
            delete(DomainMicroVariable).where(
                DomainMicroVariable.id.in_(micro_ids)
            )
        )
        stats["micros_deleted"] = deleted.rowcount or 0

        await db.commit()

    print("Cleanup complete:")
    for k, v in stats.items():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    asyncio.run(main())
