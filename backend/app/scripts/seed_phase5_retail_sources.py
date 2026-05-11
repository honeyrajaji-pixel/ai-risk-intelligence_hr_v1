"""Upsert retail-banking sources into the DataSource registry.

Verifies each feed is live + parseable before insert. Fails loudly if a
URL is dead so we never add a dead source blindly.

Usage:
    python -m app.scripts.seed_phase5_retail_sources
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

import feedparser
import yaml
from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.models import DataSource

_SEED = (
    Path(__file__).parent.parent.parent
    / "data" / "seeds" / "phase5_retail_banking_sources.yaml"
)


def _verify(url: str) -> tuple[bool, str]:
    try:
        parsed = feedparser.parse(url)
        if parsed.bozo and not parsed.entries:
            return False, f"bozo with no entries: {parsed.bozo_exception}"
        if not parsed.entries:
            return False, "no entries"
        return True, f"{len(parsed.entries)} entries"
    except Exception as e:
        return False, f"exception: {e}"


async def main() -> None:
    with _SEED.open() as f:
        data = yaml.safe_load(f)

    verified: list[dict] = []
    failed: list[tuple[str, str]] = []
    for entry in data["sources"]:
        ok, note = _verify(entry["url"])
        status = "OK" if ok else "FAIL"
        print(f"  [{status}] {entry['name']:48s} {note}")
        if ok:
            verified.append(entry)
        else:
            failed.append((entry["name"], note))

    if failed:
        print(f"\n{len(failed)} feeds failed verification — fix URLs before re-running.")
        sys.exit(1)

    async with AsyncSessionLocal() as db:
        for entry in verified:
            existing = (
                await db.execute(
                    select(DataSource).where(DataSource.url == entry["url"])
                )
            ).scalar_one_or_none()
            if existing is None:
                db.add(
                    DataSource(
                        name=entry["name"],
                        url=entry["url"],
                        source_type=entry["source_type"],
                        is_active=True,
                        config_json={
                            "category_hint": entry.get("category_hint"),
                            "description": entry.get("description"),
                        },
                    )
                )
            else:
                existing.name = entry["name"]
                existing.is_active = True
                existing.config_json = {
                    **(existing.config_json or {}),
                    "category_hint": entry.get("category_hint"),
                    "description": entry.get("description"),
                }
        await db.commit()
    print(f"\nDONE — {len(verified)} sources upserted")


if __name__ == "__main__":
    asyncio.run(main())
