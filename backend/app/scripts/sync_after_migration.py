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
 10. Refresh live-feed macros               (incremental pull from Yahoo /
                                              SARB / StatsSA / etc. through
                                              today. Idempotent — same-day
                                              re-runs insert nothing. Brings
                                              Brent / USD-ZAR / JSE current
                                              every time you run sync.)
 11. Clean known-bad macro_series rows      (removes specific historical
                                              outliers we've identified, e.g.
                                              jse_allshare 2025-07-23 =
                                              179.80 — a Yahoo glitch. Safe
                                              to re-run; deletes are gated
                                              on the value still being
                                              pathological.)
 12. Macro forecast points + nowcast        (12-month baseline forecast +
                                              nowcast bridge from last_obs
                                              to today, per macro, using the
                                              model picked in
                                              macro_forecast_config — ARIMA
                                              / SARIMA / RWD. Fast (~3s).
                                              Required for the S2 Macro
                                              Forecast & Shock Trajectory
                                              panel.)

Every step is idempotent. Re-running is safe; nothing is overwritten on
rows that already match the seed. The script prints a summary at the end
so you can see what changed.

Default behaviour: runs steps 0-7 and 10-12 (cheap, deterministic
ones + the macro-data refresh that keeps charts current). Skips
steps 8 (macro history backfill, slow) and 9 (retail-KPI observations,
~16k rows). Re-enable them explicitly via flags or --only.

Usage:
    # default — runs 0-7 + 10-12 (skips 8 history + 9 KPI obs):
    python -m app.scripts.sync_after_migration

    # also regenerate macro history (slow, only when adapters/seed
    # algorithm changed):
    python -m app.scripts.sync_after_migration --with-history

    # also backfill the 16k retail-KPI observations (needed for the
    # Risk Appetite KPI dashboard + SD1 KPI line):
    python -m app.scripts.sync_after_migration --with-observations

    # run everything end-to-end on a fresh DB:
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


async def step_10_refresh_macros() -> dict:
    """Pull latest observations for live-feed macros (Yahoo, etc.) so
    the forecast panel doesn't start with stale data.

    Incremental: each macro is fetched only since its last_obs_date.
    Idempotent — re-running on the same day inserts nothing. Currently
    refreshes the 4 Yahoo dailies (Brent, USD/ZAR, JSE×2); other adapters
    (SARB / StatsSA / DMRE / GPR) route to manual JSON files and don't
    produce new rows here.
    """
    from app.scripts.refresh_macro_history import refresh_one
    from sqlalchemy import select
    from app.models.macro import MacroVariable

    inserted_total = 0
    per_macro: dict[str, int] = {}
    async with AsyncSessionLocal() as db:
        macros = (await db.execute(select(MacroVariable))).scalars().all()
        for v in macros:
            try:
                r = await refresh_one(db, v)
                if "inserted" in r:
                    inserted_total += r["inserted"]
                    if r["inserted"] > 0:
                        per_macro[v.code] = r["inserted"]
            except Exception:
                continue
    return {"inserted_total": inserted_total, "per_macro": per_macro}


async def step_11_macro_data_cleanup() -> dict:
    """Delete known-bad macro_series_points rows that arrived via adapter
    glitches. Each row's removal is gated on the value still being
    pathological, so this is safe to re-run after a future re-seed.

    Currently catches:
      - jse_allshare 2025-07-23 = 179.80 (Yahoo glitch; legitimate range
        for JSE All-Share is 60k–130k; the value is ~99.7% off median).
    """
    from sqlalchemy import select, delete, and_
    from datetime import date as _date
    from app.models.macro import MacroVariable, MacroSeriesPoint

    stats: dict[str, int] = {"jse_allshare_2025_07_23": 0}
    async with AsyncSessionLocal() as db:
        v = (await db.execute(
            select(MacroVariable).where(MacroVariable.code == "jse_allshare")
        )).scalar_one_or_none()
        if v is not None:
            result = await db.execute(
                delete(MacroSeriesPoint).where(and_(
                    MacroSeriesPoint.variable_id == v.id,
                    MacroSeriesPoint.observed_at == _date(2025, 7, 23),
                    MacroSeriesPoint.value < 1000,  # only delete if still pathological
                ))
            )
            stats["jse_allshare_2025_07_23"] = result.rowcount or 0
        await db.commit()
    return stats


async def step_12_macro_forecasts() -> dict:
    """Regenerate per-macro 12-month forecasts + nowcast bridge.

    Fast (~3s for all 13 macros). Reads
    data/seeds/macro_forecast_config.yaml to dispatch the appropriate
    model per macro and persists to macro_forecast_points. Each macro
    produces:
      - nowcast points (last_obs+1 → today) — source 'nowcast_<model>'
      - forecast points (today+1 → today+horizon) — source '<model>'

    Idempotent — existing rows for (variable, source) are wiped +
    recreated. Required for the S2 Macro Forecast & Shock Trajectory
    panel. Should run AFTER steps 10 (refresh) + 11 (cleanup) so the
    model fits on the freshest, cleanest history available.
    """
    from app.services.macro.forecast_service import generate_all
    async with AsyncSessionLocal() as db:
        results = await generate_all(db)
    ok = sum(1 for r in results if "n_points" in r)
    skipped = sum(1 for r in results if "skipped" in r)
    return {"macros_forecast": ok, "skipped": skipped, "total": len(results)}


def step_13_synth_kpi_series(db: SyncSession) -> dict:
    """Phase 4 — synthesise 10y monthly event-anchored KPI series.

    For each (kpi × product) in retail_kpi_catalogue.yaml, generate
    120 monthly observations from `today_year - 9` to today, with
    AR(1) noise + event-anchored stress drawn from
    `data/seeds/historic_events.yaml`. Rows are tagged
    `source_type = 'synthetic_event_anchored'` so they coexist with
    the pre-existing 'synthetic_anchored' quarterly seed without
    clobbering it. Idempotent — wipes prior `synthetic_event_anchored`
    rows for these slugs and re-inserts.

    The Phase 5/6 regression fitter consumes these monthly
    observations as the dependent variable.
    """
    # We invoke the script's main flow programmatically by importing
    # the synthesize_one helper. This keeps the CLI usable standalone
    # AND callable from sync_after_migration.
    from app.scripts.synthesize_kpi_series import (
        synthesize_one, _load_yaml, _month_starts,
        _KPI_PATH, _EVENTS_PATH, _AR1_RHO, _NOISE_SIGMA_FRAC,
        _CATEGORY_LAGS,
    )
    import json
    import random
    from datetime import date as _date
    from sqlalchemy import text as _text

    kpi_doc = _load_yaml(_KPI_PATH)
    events = (_load_yaml(_EVENTS_PATH).get("events") or [])
    months = _month_starts(_date.today().year - 9, 120)

    plan: list[tuple[str, str, str, str, float, float]] = []
    for kpi in kpi_doc.get("kpis", []):
        slug = kpi["slug"]
        direction = kpi["direction"]
        category = kpi["category_group"]
        min_v = float(kpi["min_acceptable"])
        max_v = float(kpi["max_acceptable"])
        for product in kpi.get("product_applicability") or [None]:
            plan.append((slug, product or "all", direction, category, min_v, max_v))

    slug_list = sorted({s for s, *_ in plan})
    db.execute(
        _text(
            "DELETE FROM retail_kpi_observations "
            "WHERE source_type = 'synthetic_event_anchored' "
            "AND kpi_slug = ANY(:slugs)"
        ),
        {"slugs": slug_list},
    )

    total = 0
    for slug, product, direction, category, min_v, max_v in plan:
        seed = 4242 + hash((slug, product)) % 100_000
        rng = random.Random(seed)
        series = synthesize_one(
            slug=slug, product=product, direction=direction,
            category=category, min_v=min_v, max_v=max_v,
            months=months, events=events, rng=rng,
        )
        seg = {"product": product} if product != "all" else {}
        rows = [
            {
                "kpi_slug": slug,
                "segment_jsonb": json.dumps(seg),
                "observed_at": d,
                "value": v,
                "source_type": "synthetic_event_anchored",
                "source_doc": (
                    f"Phase 4 synthesis (seed={seed}, AR1 rho={_AR1_RHO}, "
                    f"sigma={_NOISE_SIGMA_FRAC} x range, category={category}, "
                    f"lag={_CATEGORY_LAGS.get(category, 4)}mo)"
                ),
            }
            for d, v in series
        ]
        db.execute(
            _text(
                "INSERT INTO retail_kpi_observations "
                "(id, kpi_slug, segment_jsonb, observed_at, value, source_type, source_doc, created_at) "
                "SELECT gen_random_uuid(), :kpi_slug, CAST(:segment_jsonb AS jsonb), "
                ":observed_at, :value, :source_type, :source_doc, NOW()"
            ),
            rows,
        )
        total += len(rows)
    db.commit()
    return {"series": len(plan), "rows_inserted": total, "months_per_series": len(months)}


def step_14_fit_transmission(db: SyncSession) -> dict:
    """Phase 5 — fit Global -> SA macro regressions on macro_links.

    For every (driver.scope='global', target.scope='local') macro_links
    row, fits OLS with lag selection and log-difference option, writes
    back `elasticity_fitted`, `fit_r2`, `fit_sample_n`, `fit_method`
    (full equation string), `last_fitted_at`. Curated elasticities
    untouched. Idempotent.
    """
    from app.services.macro.transmission_fit import fit_all_global_to_local
    results = fit_all_global_to_local(db)
    ok = sum(1 for r in results if not r.get("skipped"))
    skipped = sum(1 for r in results if r.get("skipped"))
    return {"fitted": ok, "skipped": skipped, "total": len(results)}


def step_15_fit_kpi(db: SyncSession) -> dict:
    """Phase 6 — fit SA macro -> KPI regressions on macro_kpi_links.

    Uses the Phase 4 synthesised monthly KPI observations (averaged
    across products per month) as the dependent variable. OLS with
    lag selection + log-diff option. Writes back into
    macro_kpi_links.elasticity_fitted / fit_r2 / fit_sample_n /
    fit_method (full equation string). Idempotent.
    """
    from app.services.macro.kpi_fit import fit_all_macro_to_kpi
    results = fit_all_macro_to_kpi(db)
    ok = sum(1 for r in results if not r.get("skipped"))
    skipped = sum(1 for r in results if r.get("skipped"))
    return {"fitted": ok, "skipped": skipped, "total": len(results)}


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
    10: ("refresh live-feed macros (Yahoo etc.)",   "async"),
    11: ("clean known-bad macro_series rows",       "async"),
    12: ("macro forecast points (per-macro models)", "async"),
    13: ("synthesise monthly event-anchored KPI series (Phase 4)", "sync"),
    14: ("fit Global -> SA macro transmission regressions (Phase 5)", "sync"),
    15: ("fit SA macro -> KPI regressions (Phase 6)", "sync"),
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
                    elif step_num == 13:
                        results[step_num] = step_13_synth_kpi_series(db)
                    elif step_num == 14:
                        results[step_num] = step_14_fit_transmission(db)
                    elif step_num == 15:
                        results[step_num] = step_15_fit_kpi(db)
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
                elif step_num == 10:
                    results[step_num] = await step_10_refresh_macros()
                elif step_num == 11:
                    results[step_num] = await step_11_macro_data_cleanup()
                elif step_num == 12:
                    results[step_num] = await step_12_macro_forecasts()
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
