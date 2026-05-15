"""Seed synthetic RiskItem + RawSignal history for severity-regime work.

Generates ~10 years of monthly risk items with severity 1-10 drawn from a
slowly-drifting regime distribution, so the resulting severity-quintile
series has real structure (not pure noise). The 1-10 scale matches the
production severity_scorer (`agents/tools/severity_scorer.py`) and the
frontend severityColor / severityLabel thresholds (info<=4, warn 5-7,
critical>=8). Replace with real ingested signals once OpenAI / RSS
pipelines are wired.

Idempotent in spirit: skips re-insertion if `agent_used = 'synthetic_seed'`
rows already cover the target span.

Usage:
    python -m app.scripts.seed_synthetic_risk_history [--years 10] [--per-month 12]
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import math
import random
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import select, func

from app.core.database import AsyncSessionLocal
from app.models.risk import RiskCategory, RiskItem
from app.models.signal import RawSignal, SignalSource

SEED_AGENT = "synthetic_seed"
SOURCE_ENUM = SignalSource.RSS_REUTERS
CATEGORIES = list(RiskCategory)


def _regime_sev_dist(regime: float) -> list[float]:
    """Return P(severity = 1..10) for a given regime value in [-1, 1].

    A discretized Gaussian whose mean slides with the regime (~3 in calm
    periods, ~7 in stressed periods) and whose tails reach 1 and 10. Sum = 1.0.
    """
    r = max(-1.0, min(1.0, regime))
    mean = 5.0 + 2.5 * r
    sigma = 1.8
    weights = [math.exp(-((i - mean) ** 2) / (2 * sigma * sigma)) for i in range(1, 11)]
    total = sum(weights)
    return [w / total for w in weights]


async def main(years: int = 10, per_month: int = 12) -> None:
    rng = random.Random(42)
    end_month = date.today().replace(day=1)
    start_month = (end_month - timedelta(days=365 * years)).replace(day=1)

    async with AsyncSessionLocal() as db:
        existing = (
            await db.execute(
                select(func.count())
                .select_from(RiskItem)
                .where(RiskItem.agent_used == SEED_AGENT)
            )
        ).scalar_one()
        if existing and existing > years * 12 * per_month * 0.8:
            print(f"  {existing} synthetic rows already present — skipping")
            return

        regime = 0.0
        inserted = 0
        month = start_month
        while month <= end_month:
            regime += rng.gauss(0, 0.25)
            regime = max(-1.0, min(1.0, regime * 0.95))
            probs = _regime_sev_dist(regime)

            for _ in range(per_month):
                day_offset = rng.randint(0, 27)
                pub = datetime.combine(
                    month + timedelta(days=day_offset),
                    datetime.min.time(),
                    tzinfo=timezone.utc,
                )
                sev = rng.choices(list(range(1, 11)), weights=probs, k=1)[0]
                cat = rng.choice(CATEGORIES)
                title = f"[synthetic] {cat.value} signal {pub.date().isoformat()} #{rng.randint(1000, 9999)}"
                content = (
                    f"Synthetic seed item. Category={cat.value}. Severity={sev}. "
                    f"Regime={regime:+.2f}. Published {pub.date()}."
                )
                content_hash = hashlib.sha256(
                    f"{title}|{pub.isoformat()}".encode()
                ).hexdigest()

                signal = RawSignal(
                    id=uuid4(),
                    source=SOURCE_ENUM,
                    source_url=None,
                    title=title,
                    content=content,
                    published_at=pub,
                    content_hash=content_hash,
                    metadata_json={"synthetic": True},
                    is_processed=True,
                )
                db.add(signal)
                await db.flush()

                item = RiskItem(
                    id=uuid4(),
                    raw_signal_id=signal.id,
                    category=cat,
                    severity=sev,
                    confidence=round(rng.uniform(0.6, 0.95), 2),
                    title=title,
                    summary=content,
                    entities_json=[],
                    regions_json=["ZA"],
                    sentiment=round(rng.uniform(-1, 1), 2),
                    alert_level="info" if sev <= 4 else "warning" if sev <= 7 else "critical",
                    agent_used=SEED_AGENT,
                    processing_metadata={"regime": regime, "probs": probs},
                    published_at=pub,
                )
                db.add(item)
                inserted += 1

            await db.commit()
            month = (month + timedelta(days=32)).replace(day=1)

        print(f"DONE — inserted {inserted} synthetic risk_items over {years}y")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--years", type=int, default=10)
    p.add_argument("--per-month", type=int, default=12)
    args = p.parse_args()
    asyncio.run(main(args.years, args.per_month))
