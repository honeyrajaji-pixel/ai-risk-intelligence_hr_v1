"""Initial seed of macro_series_points from offline-safe adapters.

Walks every MacroVariable, resolves its `source_adapter` via the
`sources.get_adapter` dispatcher (which routes SARB / StatsSA / DMRE / GPR
specs to ManualAdapter + JSON files in `data/manual_series/`), and inserts
all points dated within the last N years. Yahoo-backed macros are best-
effort: if the network is unavailable, they're skipped.

Idempotent — relies on the unique (variable_id, observed_at) constraint.

Usage:
    python -m app.scripts.seed_manual_macro_history [--years 10]
"""

from __future__ import annotations

import argparse
import asyncio
from datetime import date, timedelta
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.database import AsyncSessionLocal
from app.models.macro import MacroSeriesPoint, MacroVariable
from app.services.macro.sources import get_adapter


async def main(years: int = 10) -> None:
    since = date.today() - timedelta(days=365 * years)
    inserted_total = 0
    per: dict[str, int] = {}

    async with AsyncSessionLocal() as db:
        macros = (await db.execute(select(MacroVariable))).scalars().all()
        for m in macros:
            try:
                adapter = get_adapter(m.source_adapter)
            except Exception as exc:
                per[m.code] = -1
                print(f"  {m.code:30s} skipped — adapter resolve: {exc}")
                continue

            try:
                points = adapter.fetch(since=since)
            except Exception as exc:
                per[m.code] = -1
                print(f"  {m.code:30s} skipped — fetch error: {exc}")
                continue

            if not points:
                per[m.code] = 0
                print(f"  {m.code:30s} no points returned")
                continue

            rows = [
                {
                    "id": uuid4(),
                    "variable_id": m.id,
                    "observed_at": p.observed_at,
                    "value": p.value,
                }
                for p in points
            ]
            stmt = (
                pg_insert(MacroSeriesPoint)
                .values(rows)
                .on_conflict_do_nothing(
                    index_elements=["variable_id", "observed_at"]
                )
            )
            res = await db.execute(stmt)
            await db.commit()
            n = res.rowcount or 0
            inserted_total += n
            per[m.code] = n
            print(f"  {m.code:30s} {n:5d} points inserted ({len(points)} fetched)")

    print(f"\nDONE — {inserted_total} total points across {len(per)} variables")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--years", type=int, default=10)
    asyncio.run(main(p.parse_args().years))
