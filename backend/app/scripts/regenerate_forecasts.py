"""Regenerate macro forecasts and persist to macro_forecast_points.

Reads `data/seeds/macro_forecast_config.yaml`, fits the configured
model per macro, and replaces any existing rows for (variable_id,
source). Idempotent — re-running on the same history is a no-op
(rows are wiped + recreated).

Usage:
    # All configured macros
    python -m app.scripts.regenerate_forecasts

    # Just one or two
    python -m app.scripts.regenerate_forecasts --only usd_zar,sa_cpi_yoy
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timezone

from app.core.database import AsyncSessionLocal
from app.services.macro.forecast_service import (
    generate_all,
    generate_for_macro,
    load_config,
)


def _parse_only(s: str | None) -> set[str] | None:
    if not s:
        return None
    return {tok.strip() for tok in s.split(",") if tok.strip()}


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--only",
        type=str,
        default=None,
        help="Comma-separated macro codes to regenerate (e.g. 'usd_zar,sa_cpi_yoy').",
    )
    args = parser.parse_args()
    only = _parse_only(args.only)

    started = datetime.now(timezone.utc)
    print("=" * 72)
    print("regenerate_forecasts — fitting per-macro models from config")
    print("=" * 72)

    async with AsyncSessionLocal() as db:
        if only:
            results = []
            for code in only:
                results.append(await generate_for_macro(code, db))
        else:
            results = await generate_all(db)

    elapsed = (datetime.now(timezone.utc) - started).total_seconds()
    ok = [r for r in results if "n_points" in r]
    skipped = [r for r in results if "skipped" in r]
    print(f"\nGenerated forecasts for {len(ok)} macros in {elapsed:.1f}s "
          f"({len(skipped)} skipped).\n")
    for r in ok:
        cadence = r.get("cadence", "monthly")
        nowcast = r.get("n_nowcast", 0)
        nowcast_str = f"+{nowcast}nowcast " if nowcast > 0 else "          "
        print(
            f"  ok  {r['code']:24s} {r['model']:18s} {cadence:9s}  "
            f"{r['n_points']:>3}fc {nowcast_str} history={r['history_obs']:>4} "
            f"· ref={r['ref']}"
        )
    if skipped:
        print()
        for r in skipped:
            print(f"  skip {r['code']:24s} {r['skipped']}")
    print("=" * 72)


if __name__ == "__main__":
    asyncio.run(main())
