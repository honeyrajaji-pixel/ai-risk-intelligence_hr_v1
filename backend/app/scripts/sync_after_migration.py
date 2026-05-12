"""One-shot post-migration data sync.

Run this AFTER `alembic upgrade head` on any system pulling the
feature/domain-layer branch (or later). Alembic handles schema; this
script brings the data side up to the current state — including every
Phase 5 + Phase F + Phase F+ change made so far:

  0. Retire 3 duplicate composite KRIs       (Phase F — removes
                                              retail_credit_loss_ratio,
                                              retail_provision_coverage,
                                              retail_capital_consumption
                                              and their cascading refs.
                                              Must run BEFORE step 3.)
  1. Macro variables + macro graph reseed    (includes sarb_repo and
                                              sa_house_price_index; full
                                              macro_links graph; retail
                                              cascade edges live in step 3)
  2. Insurance domain baselines reseed       (idempotent — picks up any
                                              YAML edits)
  3. Phase 5 retail seeder                   (retail_banking domain,
                                              13 KRIs + 5 Phase F gap-fill
                                              KRIs — mortgage_pti and the
                                              4 per-product approval rates.
                                              Reads composes_kpi_slug from
                                              YAML so parent-child links to
                                              KPIs are populated. Picks up
                                              all 35 macro_micro_links incl.
                                              the 15 new gap-fill edges.)
  4. Core KRI thresholds seeder              (3 new insurance rows:
                                              catastrophe_exposure,
                                              underwriting_margin,
                                              reinsurance_cost)
  5. KRI direction fixes                     (6 existing rows whose bands
                                              are higher_is_better but
                                              stored as the default
                                              higher_is_worse)
  6. Retail KPI catalogue + macro elasticity (15 KPIs with min/max bands +
                                              composition_kind from Phase F;
                                              auto-mirrored into
                                              kri_thresholds; ~75 macro→KPI
                                              elasticities)
  7. Severity rubric backfill                (every RiskItem without
                                              severity_breakdown_json gets
                                              scored + its status flipped to
                                              pending_review when final ≥ 8)
  8. Macro series-point backfill (OPTIONAL)  (regenerates 10y monthly macro
                                              history — slow on cold DB;
                                              skip unless macro variables or
                                              the synthetic-anchored
                                              algorithm changed)
  9. Retail KPI observation backfill (OPT)   (~16k synthetic-anchored KPI
                                              observations across 13 segment
                                              slices — needed for the
                                              KPI/Risk Appetite dashboard
                                              and SD1's KPI series mode)

Every step is idempotent. Re-running is safe; nothing is overwritten on
rows that already match the seed. The script prints a summary at the end
so you can see what changed.

Default behaviour: runs steps 0-7 (the cheap, deterministic ones).
Skips steps 8 and 9 because both are slow / large-write. Re-enable them
explicitly via the flags below or include them in --only.

Usage:
    # default — runs steps 0-7 (skips 8 macro history + 9 KPI obs):
    python -m app.scripts.sync_after_migration

    # also regenerate macro history (slow):
    python -m app.scripts.sync_after_migration --with-history

    # also backfill the 16k retail-KPI observations (needed for the
    # Risk Appetite KPI dashboard + SD1 KPI line):
    python -m app.scripts.sync_after_migration --with-observations

    # run everything end-to-end:
    python -m app.scripts.sync_after_migration --with-history --with-observations

    # only run specific step numbers (e.g. just rubric + direction fixes):
    python -m app.scripts.sync_after_migration --only 5,7
"""
from __future__ import annotations

import argparse
import asyncio
from datetime import datetime, timezone
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session as SyncSession

from app.core.database import AsyncSessionLocal, SyncSessionLocal
from app.models.domain import Domain
from app.models.kri_threshold import KRIThreshold
from app.models.risk import RiskItem


# ──────────────────────────────────────────────────────────────────────
# Step 5 — direction corrections on inverted KRI threshold rows
# ──────────────────────────────────────────────────────────────────────
# Each of these has green_max > amber_max in the seed, which only makes
# sense for higher_is_better. The seed was using the default
# higher_is_worse → meaning was inverted on the projected-KRI evaluator.
DIRECTION_FIXES: list[tuple[str, str]] = [
    ("insurance",     "reserve_adequacy"),
    ("retail_banking", "affordability_index"),
    ("retail_banking", "digital_adoption_rate"),
    ("retail_banking", "consumer_confidence"),
    ("retail_banking", "branch_footfall"),
    ("treasury",       "liquidity_coverage_ratio"),
]


# Category → vertical mapping for the rubric (mirrors signal_service)
_CATEGORY_TO_VERTICAL = {
    "credit": "retail_banking",
    "fraud":  "retail_banking",
    "climate": "insurance",
    "cyber":  "insurance",
    "market": "insurance",
    "operational": "insurance",
    "model":  "insurance",
    "regulatory": "insurance",
}


# ──────────────────────────────────────────────────────────────────────
# Step runners
# ──────────────────────────────────────────────────────────────────────

async def step_0_retire_composite_kris() -> dict:
    """Phase F — retire the 3 duplicate composite KRIs and their references.

    Must run BEFORE step 3 (phase 5 retail seeder), otherwise the seeder
    would happily reseed them. With phase5_retail_micros.yaml now carrying
    `composites: []`, re-running the seeder after this step is a no-op for
    those rows.
    """
    from app.scripts.retire_composite_kris import main as _retire
    await _retire()
    return {"ran": True}


def step_1_macro_graph_seed(db: SyncSession) -> dict:
    """Reseed macro_variables + macro_links from YAML (idempotent upsert)."""
    from app.services.macro.seeder import seed_macro_graph
    return seed_macro_graph(db)


def step_2_insurance_baselines(db: SyncSession) -> dict:
    """Reseed insurance domain + micro-variables + baselines + KRIs."""
    from app.services.macro.seeder import seed_insurance_baselines
    return seed_insurance_baselines(db)


async def step_3_phase5_retail() -> dict:
    """Reseed phase 5 retail micros (picks up card_spend_velocity KRI)."""
    from app.scripts.seed_phase5_retail import main as _retail_main
    # The retail seeder's main() is async and writes its own log lines.
    # It returns nothing meaningful; we just signal "ran".
    await _retail_main()
    return {"ran": True}


def step_4_kri_thresholds(db: SyncSession) -> dict:
    """Add any new rows in seed_kri_thresholds.SEED_DATA missing in DB.

    Skip-on-exists semantics — won't overwrite analyst-tuned bands. The
    3 newly-added insurance rows (catastrophe_exposure, underwriting_margin,
    reinsurance_cost) will be inserted; existing rows untouched.
    """
    from app.scripts.seed_kri_thresholds import seed
    return seed()


async def step_5_direction_fixes() -> dict:
    """UPDATE direction='higher_is_better' on the 6 inverted rows."""
    stats = {"updated": 0, "already_correct": 0, "skipped_missing": 0}
    now = datetime.now(timezone.utc)
    async with AsyncSessionLocal() as db:
        for domain_slug, var_slug in DIRECTION_FIXES:
            d = (await db.execute(
                select(Domain).where(Domain.slug == domain_slug)
            )).scalar_one_or_none()
            if not d:
                stats["skipped_missing"] += 1
                continue
            row = (await db.execute(
                select(KRIThreshold).where(
                    KRIThreshold.domain_id == d.id,
                    KRIThreshold.variable_slug == var_slug,
                )
            )).scalar_one_or_none()
            if not row:
                stats["skipped_missing"] += 1
                continue
            if row.direction == "higher_is_better":
                stats["already_correct"] += 1
                continue
            row.direction = "higher_is_better"
            row.last_updated = now
            stats["updated"] += 1
        await db.commit()
    return stats


def step_6_retail_kpi_catalogue(db: SyncSession) -> dict:
    """Seed the 15-KPI catalogue + macro elasticity matrix.

    Idempotent — upserts by natural key. Auto-mirrors each KPI's
    min/max band into kri_thresholds so the alert review queue picks
    up breaches without further wiring.
    """
    from app.services.retail_kpi_seeder import seed_all
    return seed_all(db)


async def step_7_rubric_backfill() -> dict:
    """Score every risk_item missing severity_breakdown_json via the rubric.

    Sets severity to the rubric final, flips status to 'pending_review'
    when ≥ 8. Idempotent — re-running on an already-backfilled DB is a no-op.
    """
    from app.services.severity_rubric import score_risk
    stats = {"updated": 0, "queue": 0, "by_band": {}}
    async with AsyncSessionLocal() as db:
        rows = (await db.execute(
            select(RiskItem).where(RiskItem.severity_breakdown_json.is_(None))
        )).scalars().all()
        for r in rows:
            cat = r.category.value if hasattr(r.category, "value") else str(r.category)
            vertical = _CATEGORY_TO_VERTICAL.get(cat, "insurance")
            br = score_risk(
                category=cat,
                title=r.title,
                summary=r.summary,
                entities=r.entities_json,
                sentiment=r.sentiment,
                source_tier=None,
                source_reliability=None,
                source_name=None,
                regions=r.regions_json,
                published_at=r.published_at,
                vertical=vertical,
            )
            r.severity_breakdown_json = br.to_dict()
            r.severity = br.final_score
            r.severity_status = "pending_review" if br.final_score >= 8 else "auto"
            stats["updated"] += 1
            if r.severity_status == "pending_review":
                stats["queue"] += 1
            stats["by_band"][br.band] = stats["by_band"].get(br.band, 0) + 1
        await db.commit()
    return stats


def step_9_retail_kpi_observations(db: SyncSession) -> dict:
    """Generate synthetic-anchored historical observations for the 15-KPI
    catalogue across 13 segment slices. Idempotent — wipes existing rows
    per (kpi_slug, segment_jsonb) before re-inserting."""
    from app.services.retail_kpi_backfill import backfill_retail_kpi_history
    return backfill_retail_kpi_history(db)


async def step_8_macro_history(years: int = 10) -> dict:
    """Regenerate macro_series_points for all macros (~10 years monthly).

    Slow — runs the adapters end-to-end. Only needed if macros are new or
    the synthetic-anchored algorithm changed. Pass --with-history to run.
    """
    from app.scripts.seed_phase5_history import main as _history_main
    await _history_main(years=years)
    return {"years": years, "ran": True}


# ──────────────────────────────────────────────────────────────────────
# Orchestrator
# ──────────────────────────────────────────────────────────────────────

STEPS = {
    0: ("retire duplicate composite KRIs (Phase F)", "async"),
    1: ("macro graph reseed",                       "sync"),
    2: ("insurance baselines",                      "sync"),
    3: ("phase 5 retail seeder",                    "async"),
    4: ("KRI thresholds seeder",                    "sync"),
    5: ("KRI direction fixes",                      "async"),
    6: ("retail KPI catalogue + elasticities",      "sync"),
    7: ("severity rubric backfill",                 "async"),
    8: ("macro series-point backfill (slow)",       "async"),
    9: ("retail KPI observations (slow)",           "sync"),
}


def _parse_only(s: str | None) -> set[int] | None:
    if not s:
        return None
    out: set[int] = set()
    for tok in s.split(","):
        tok = tok.strip()
        if tok:
            out.add(int(tok))
    return out


async def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--with-history",
        action="store_true",
        help="Also run step 8 (macro series-point backfill, slow).",
    )
    parser.add_argument(
        "--with-observations",
        action="store_true",
        help="Also run step 9 (retail-KPI observation backfill, ~16k rows).",
    )
    parser.add_argument(
        "--only",
        type=str,
        default=None,
        help="Comma-separated step numbers to run (e.g. '5,6'). Skips others.",
    )
    parser.add_argument(
        "--years",
        type=int,
        default=10,
        help="Years of history when step 7 runs.",
    )
    args = parser.parse_args()

    only = _parse_only(args.only)
    run_history = args.with_history or (only is not None and 8 in only)
    run_observations = getattr(args, "with_observations", False) or (only is not None and 9 in only)

    def should_run(step: int) -> bool:
        if only is not None:
            return step in only
        if step == 8:
            return run_history
        if step == 9:
            return run_observations
        return True

    print("=" * 72)
    print("sync_after_migration — bringing data state up to feature/domain-layer")
    print("=" * 72)

    results: dict[int, dict] = {}
    started = datetime.now(timezone.utc)

    for step_num, (label, mode) in STEPS.items():
        if not should_run(step_num):
            print(f"[{step_num}] skip  — {label}")
            continue
        print(f"[{step_num}] run   — {label} …", flush=True)
        try:
            if mode == "sync":
                with SyncSessionLocal() as db:
                    if step_num == 1:
                        results[step_num] = step_1_macro_graph_seed(db)
                    elif step_num == 2:
                        results[step_num] = step_2_insurance_baselines(db)
                    elif step_num == 4:
                        results[step_num] = step_4_kri_thresholds(db)
                    elif step_num == 6:
                        results[step_num] = step_6_retail_kpi_catalogue(db)
                    elif step_num == 9:
                        results[step_num] = step_9_retail_kpi_observations(db)
            else:
                if step_num == 0:
                    results[step_num] = await step_0_retire_composite_kris()
                elif step_num == 3:
                    results[step_num] = await step_3_phase5_retail()
                elif step_num == 5:
                    results[step_num] = await step_5_direction_fixes()
                elif step_num == 7:
                    results[step_num] = await step_7_rubric_backfill()
                elif step_num == 8:
                    results[step_num] = await step_8_macro_history(years=args.years)
            print(f"      ok    — {results[step_num]}")
        except Exception as exc:
            print(f"      FAIL  — {exc}")
            # Continue with later steps; the user can re-run.

    elapsed = (datetime.now(timezone.utc) - started).total_seconds()
    print("=" * 72)
    print(f"Done in {elapsed:.1f}s")
    print("Summary:")
    for k, v in results.items():
        print(f"  step {k} ({STEPS[k][0]}): {v}")
    print("=" * 72)


if __name__ == "__main__":
    asyncio.run(main())
