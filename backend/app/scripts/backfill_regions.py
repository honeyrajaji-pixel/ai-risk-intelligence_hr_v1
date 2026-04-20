"""Backfill region_inferencer rules across existing risk_items.

Re-runs the deterministic SA region-inferencer over every existing
risk_item. Adds "South Africa" to `regions_json` where entities /
title / summary clearly implicate SA but the original classification
missed it.

Safe to re-run: idempotent per row (inferencer skips rows that already
carry SA).

Usage:
    python -m app.scripts.backfill_regions
    python -m app.scripts.backfill_regions --dry-run
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter

import structlog
from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.risk import RiskItem
from app.services.region_inferencer import infer_regions

logger = structlog.get_logger()


def run(dry_run: bool = False) -> dict:
    db = SyncSessionLocal()
    stats = Counter()
    trigger_hist: Counter = Counter()
    samples: list[dict] = []

    try:
        rows = db.execute(select(RiskItem)).scalars().all()
        stats["scanned"] = len(rows)

        for r in rows:
            result = infer_regions(
                title=r.title,
                summary=r.summary,
                entities_json=r.entities_json,
                existing_regions=r.regions_json,
            )
            if not result.changed:
                continue
            stats["updated"] += 1
            # Histogram of which triggers fired across the population
            for trig in result.triggers:
                prefix = trig.split(":", 1)[0]
                trigger_hist[prefix] += 1

            # Keep a small sample set for the report
            if len(samples) < 10:
                samples.append({
                    "id": str(r.id),
                    "title": (r.title or "")[:80],
                    "before": list(r.regions_json or []),
                    "after": result.regions,
                    "triggers": result.triggers[:5],
                })

            if not dry_run:
                r.regions_json = result.regions

        if not dry_run:
            db.commit()
        return {
            "scanned": stats["scanned"],
            "updated": stats["updated"],
            "dry_run": dry_run,
            "trigger_histogram": dict(trigger_hist),
            "sample_updates": samples,
        }
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Preview without committing.")
    args = parser.parse_args()
    result = run(dry_run=args.dry_run)
    print(json.dumps(result, indent=2, default=str))
