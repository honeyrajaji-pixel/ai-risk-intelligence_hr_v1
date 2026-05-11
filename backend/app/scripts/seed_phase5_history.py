"""Backfill macro_series_points for all Phase 5 macro + retail KRI variables.

Usage:
    python -m app.scripts.seed_phase5_history [--years 10]

Runs the 4 adapters in priority order, writes points to macro_series_points
with full provenance. Idempotent — re-running overwrites existing points
(so synthetic-anchored series regenerate deterministically from the seed).
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import date, timedelta

from sqlalchemy import delete, select

from app.core.database import AsyncSessionLocal
from app.models import MacroSeriesPoint, MacroVariable, DomainMicroVariable
from app.services.macro.adapters import (
    NCRAggregateAdapter,
    SARBAdapter,
    StatsSAAdapter,
    SyntheticAnchoredAdapter,
)

# Variable → which adapter owns it
_ADAPTER_OWNERSHIP = {
    "sa_cpi_yoy":                   "statssa",
    "sa_unemployment":              "statssa",
    "sa_repo_rate":                 "sarb",
    "sarb_repo":                    "sarb",          # alias
    "sa_10y_bond_yield":            "sarb",
    "usd_zar":                      "sarb",
    "sa_house_price_index":         "synthetic",
    # All retail KRIs route to the synthetic-anchored adapter
    "mortgage_npl_ratio":           "synthetic",
    "mortgage_arrears_90d":         "synthetic",
    "mortgage_ltv_migration":       "synthetic",
    "mortgage_ecl_coverage":        "synthetic",
    "vehicle_npl_ratio":            "synthetic",
    "vehicle_arrears_30d":          "synthetic",
    "vehicle_write_off_ratio":      "synthetic",
    "unsecured_npl_ratio":          "synthetic",
    "unsecured_dsti":               "synthetic",
    "unsecured_balance_growth":     "synthetic",
    "card_npl_ratio":               "synthetic",
    "card_revolver_rate":           "synthetic",
    "card_spend_velocity":          "synthetic",
}


async def _anchor_provider(code: str, start: date, end: date):
    """Used by the SyntheticAnchoredAdapter — provides anchor points
    from whichever adapter owns the anchor variable."""
    owner = _ADAPTER_OWNERSHIP.get(code)
    if owner == "statssa":
        return await StatsSAAdapter().fetch(code, start, end)
    if owner == "sarb":
        return await SARBAdapter().fetch(code, start, end)
    if owner in ("ncr", None):
        return await NCRAggregateAdapter().fetch(code, start, end)
    return []


async def main(years: int = 10) -> None:
    end = date.today()
    start = end - timedelta(days=365 * years)

    statssa = StatsSAAdapter()
    sarb = SARBAdapter()
    ncr = NCRAggregateAdapter()
    synthetic = SyntheticAnchoredAdapter(anchor_provider=_anchor_provider, seed=42)

    total_points = 0
    async with AsyncSessionLocal() as db:
        # 1. Macros owned by StatsSA / SARB
        macro_rows = (await db.execute(select(MacroVariable))).scalars().all()
        for m in macro_rows:
            owner = _ADAPTER_OWNERSHIP.get(m.code)
            if owner == "statssa":
                points = statssa.to_monthly(
                    await statssa.fetch(m.code, start, end)
                )
            elif owner == "sarb":
                points = await sarb.fetch(m.code, start, end)
            elif owner == "synthetic":
                points = await synthetic.fetch(m.code, start, end)
            else:
                continue

            if not points:
                print(f"  {m.code:32s} skipped (no data from adapter)")
                continue

            # Idempotent: delete existing then insert
            await db.execute(
                delete(MacroSeriesPoint).where(MacroSeriesPoint.variable_id == m.id)
            )
            for p in points:
                db.add(
                    MacroSeriesPoint(
                        variable_id=m.id,
                        observed_at=p.observed_at,
                        value=p.value,
                    )
                )
            total_points += len(points)
            print(f"  {m.code:32s} {len(points):4d} points · {p.source_type}")

        # 2. Retail micros — synthetic_anchored against NCR/StatsSA/SARB
        retail_micros = (
            await db.execute(
                select(DomainMicroVariable).join(
                    DomainMicroVariable.domain
                ).where(DomainMicroVariable.domain.has(slug="retail_banking"))
            )
        ).scalars().all()
        # Note: we don't currently persist per-micro series points (only
        # current_value via KRIThreshold). Sprint 1 leaves micro history as
        # part of the synthetic-anchored chart that the UI renders on demand
        # from the adapter. If a future Sprint adds a micro_series_points
        # table, this loop populates it.
        print(f"  {len(retail_micros)} retail micros — history available on demand")

        await db.commit()
    print(f"DONE — {total_points} macro points written")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", type=int, default=10)
    args = ap.parse_args()
    asyncio.run(main(years=args.years))
