"""Incrementally refresh recent observations for live-feed macros.

For each macro whose `source_adapter` is a real fetcher (yahoo today;
sarb / statssa scrapers later), this script:

  1. Looks up the latest observed_at in macro_series_points
  2. Calls the adapter.fetch(since=last_obs + 1) to pull anything newer
  3. Inserts only rows whose observed_at > last_obs (the unique
     constraint protects against duplicates if we overshoot)

Idempotent: re-running on the same day is a no-op (no new data to pull).

Today's coverage:
  • yahoo:* macros — Brent / USD-ZAR / JSE All-Share / JSE Insurance
  • everything else — `manual` adapters return data from JSON files
    they were seeded with; calling .fetch() on them produces no new
    rows beyond the seed.

Usage:
    python -m app.scripts.refresh_macro_history
    python -m app.scripts.refresh_macro_history --only brent_crude,usd_zar
    python -m app.scripts.refresh_macro_history --yahoo-only
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import date, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import AsyncSessionLocal
from app.models.macro import MacroSeriesPoint, MacroVariable
from app.services.macro.sources import get_adapter


async def _last_obs_date(db: AsyncSession, variable_id) -> date | None:
    row = (
        await db.execute(
            select(MacroSeriesPoint.observed_at)
            .where(MacroSeriesPoint.variable_id == variable_id)
            .order_by(MacroSeriesPoint.observed_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    return row


async def refresh_one(db: AsyncSession, v: MacroVariable) -> dict:
    """Pull new observations for `v` since its last stored point.

    Returns a dict with `{code, adapter, inserted, last_obs_before, last_obs_after}`
    or `{code, skipped: <reason>}` when the macro can't be refreshed.
    """
    last = await _last_obs_date(db, v.id)
    if last is None:
        return {"code": v.code, "skipped": "no existing history; run the initial seeder first"}

    try:
        adapter = get_adapter(v.source_adapter)
    except ValueError as exc:
        return {"code": v.code, "skipped": f"adapter lookup failed: {exc}"}

    points = adapter.fetch(since=last + timedelta(days=1))
    new_points = [p for p in points if p.observed_at > last]
    if not new_points:
        return {
            "code": v.code,
            "adapter": v.source_adapter,
            "inserted": 0,
            "last_obs_before": last.isoformat(),
            "last_obs_after": last.isoformat(),
        }

    for p in new_points:
        db.add(
            MacroSeriesPoint(
                id=uuid4(),
                variable_id=v.id,
                observed_at=p.observed_at,
                value=p.value,
            )
        )
    await db.commit()
    new_last = max(p.observed_at for p in new_points)
    return {
        "code": v.code,
        "adapter": v.source_adapter,
        "inserted": len(new_points),
        "last_obs_before": last.isoformat(),
        "last_obs_after": new_last.isoformat(),
    }


async def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--only", type=str, default=None,
        help="Comma-separated macro codes (e.g. 'brent_crude,usd_zar').",
    )
    parser.add_argument(
        "--yahoo-only", action="store_true",
        help="Only refresh macros whose source_adapter starts with 'yahoo:'.",
    )
    args = parser.parse_args()

    only_codes = (
        {tok.strip() for tok in args.only.split(",") if tok.strip()}
        if args.only else None
    )

    print("=" * 72)
    print(f"refresh_macro_history — pulling new observations through {date.today()}")
    print("=" * 72)

    async with AsyncSessionLocal() as db:
        macros = (await db.execute(select(MacroVariable).order_by(MacroVariable.code))).scalars().all()
        results: list[dict] = []
        for v in macros:
            if only_codes and v.code not in only_codes:
                continue
            if args.yahoo_only and not v.source_adapter.startswith("yahoo:"):
                continue
            try:
                results.append(await refresh_one(db, v))
            except Exception as exc:
                results.append({"code": v.code, "skipped": f"error: {exc}"})

    inserted_total = sum(r.get("inserted", 0) for r in results)
    print(f"\nRefreshed {len(results)} macros — {inserted_total} new observations inserted.\n")
    for r in results:
        if "inserted" in r:
            arrow = (
                f"  {r['last_obs_before']} -> {r['last_obs_after']}"
                if r["inserted"] > 0
                else "  (already current)"
            )
            print(f"  ok   {r['code']:24s} {r['adapter']:28s} +{r['inserted']:>3} {arrow}")
        else:
            print(f"  skip {r['code']:24s} {r['skipped']}")
    print("=" * 72)


if __name__ == "__main__":
    asyncio.run(main())
