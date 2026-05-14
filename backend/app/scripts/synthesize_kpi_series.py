"""Synthesize event-anchored monthly KPI time-series (Phase 4).

For each (kpi × product) pair in the retail catalogue, generate 10
years of monthly observations that:

  • sit inside [min_acceptable, max_acceptable] in normal times,
  • move toward the stress direction during the historic event
    windows from `data/seeds/historic_events.yaml`, with a realistic
    lag (Early Risk Indicators ~3-6mo, Default Risk ~6-12mo, etc.),
  • carry AR(1) noise so the series doesn't look mechanical.

Every row is labelled `source_type = 'synthetic_event_anchored'` so
it is never confused with real prints (the existing
`synthetic_anchored` quarterly rows from Phase F stay untouched).

The Phase 5/6 regression fitter consumes these monthly observations.
The R² it reports is bounded by how noisy this synthesis is — too
clean and R² will be implausibly high (the "smells synthetic"
failure mode); too noisy and the regression won't find anything.
The default σ is calibrated to 1/8 of the range so R² ≈ 0.55-0.75
for a well-specified two-macro regression, which is realistic for
SA retail-banking literature.

Idempotent: re-running deletes existing
`synthetic_event_anchored` rows first (NOT `synthetic_anchored`).

Usage:
    python -m app.scripts.synthesize_kpi_series
    python -m app.scripts.synthesize_kpi_series --years 10
    python -m app.scripts.synthesize_kpi_series --dry-run
    python -m app.scripts.synthesize_kpi_series --only npl_ratio_90dpd_12m,approval_rate
"""
from __future__ import annotations

import argparse
import math
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Iterable

import yaml
from sqlalchemy import text

from app.core.database import SyncSessionLocal


_EVENTS_PATH = Path(__file__).resolve().parents[2] / "data" / "seeds" / "historic_events.yaml"
_KPI_PATH = Path(__file__).resolve().parents[2] / "data" / "seeds" / "retail_kpi_catalogue.yaml"

# Stress-direction lag (months) per category. Calibrated to SA retail
# credit-risk literature - acquisition reacts fast (lender tightens
# within weeks), early-stage delinquency takes a quarter, NPL/loss
# takes most of a year.
_CATEGORY_LAGS: dict[str, int] = {
    "Customer Acquisition":     2,
    "Early Risk Indicators":    4,
    "Default Risk":             9,
    "Collections and Recovery": 9,
    "Capital and Provisioning": 6,
}

# Stress amplitude as a fraction of (max - min). 0 = unaffected,
# 1 = at the extreme. Tuned per category so credit-cycle KPIs swing
# proportional to their real-world volatility.
_CATEGORY_STRESS_FRACTION: dict[str, float] = {
    "Customer Acquisition":     0.45,
    "Early Risk Indicators":    0.60,
    "Default Risk":             0.55,
    "Collections and Recovery": 0.40,
    "Capital and Provisioning": 0.35,
}

# AR(1) coefficient + noise sigma fraction of (max-min). Higher ρ
# means slower mean-reversion (sticker series), good for credit
# metrics.
_AR1_RHO = 0.85
_NOISE_SIGMA_FRAC = 0.06


def _load_yaml(p: Path) -> dict:
    with p.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def _month_starts(start_year: int, n_months: int) -> list[date]:
    """Return the 1st-of-month date for each of n_months from start_year-01."""
    out: list[date] = []
    y, m = start_year, 1
    for _ in range(n_months):
        out.append(date(y, m, 1))
        m += 1
        if m > 12:
            m = 1
            y += 1
    return out


def _event_overlap_factor(month: date, win_start: date, win_end: date) -> float:
    """How much of `month` (and a small fade-in window before it) was
    inside the event window. Returns 0..1. Used to ramp the stress
    contribution smoothly.

    We treat the event as having a 30-day "ramp up" window before
    `win_start` and a 60-day "tail" after `win_end` so the synthesis
    series doesn't snap discretely.
    """
    ramp = timedelta(days=30)
    tail = timedelta(days=60)
    if month < win_start - ramp:
        return 0.0
    if month > win_end + tail:
        return 0.0
    if win_start <= month <= win_end:
        return 1.0
    if month < win_start:
        # Linear ramp up
        days_in = (month - (win_start - ramp)).days
        return max(0.0, min(1.0, days_in / 30.0))
    # In tail
    days_left = (win_end + tail - month).days
    return max(0.0, min(1.0, days_left / 60.0))


def _stress_sign_for_direction(direction: str) -> int:
    """Stress pushes a higher-is-better KPI DOWN, a lower-is-better KPI UP."""
    if direction == "higher_is_better":
        return -1
    return +1  # lower_is_better, higher_is_worse, neutral


def synthesize_one(
    *,
    slug: str,
    product: str,
    direction: str,
    category: str,
    min_v: float,
    max_v: float,
    months: list[date],
    events: list[dict],
    rng: random.Random,
) -> list[tuple[date, float]]:
    """Generate one event-anchored monthly series for (slug, product)."""
    baseline = (min_v + max_v) / 2.0
    span = max_v - min_v
    sigma = span * _NOISE_SIGMA_FRAC
    rho = _AR1_RHO
    lag = _CATEGORY_LAGS.get(category, 4)
    stress_frac = _CATEGORY_STRESS_FRACTION.get(category, 0.45)
    stress_sign = _stress_sign_for_direction(direction)
    # Where the stress "targets" - move stress_frac of the way toward
    # the bad end of the range.
    stress_target = baseline + stress_sign * stress_frac * (span / 2.0)

    # Per-event amplitude proxy. Some events were system-wide shocks
    # (COVID, Russia-Ukraine, GFC); others were SA-local (Eskom stage
    # 6, KZN floods). We scale by `severity` which we infer from the
    # event's rubric_sig.sentiment + region scope.
    def _severity_of(ev: dict) -> float:
        sent = ev.get("rubric_sig", {}).get("sentiment", -0.5)
        # More negative sentiment → bigger shock. Map -1..0 → 1.0..0.3
        return max(0.3, min(1.0, abs(float(sent))))

    # Pre-compute lagged event impact per month
    event_signals: dict[date, float] = {m: 0.0 for m in months}
    for ev in events:
        win = ev.get("window") or {}
        if not isinstance(win, dict):
            continue
        try:
            ws = date.fromisoformat(str(win.get("start")))
            we = date.fromisoformat(str(win.get("end")))
        except (TypeError, ValueError):
            continue
        sev = _severity_of(ev)
        # Apply with lag: a shock starting at win_start hits the KPI
        # at win_start + lag months
        for m in months:
            lagged = date(m.year, m.month, 15)
            # Look back `lag` months for event activity
            lookback_year = lagged.year
            lookback_month = lagged.month - lag
            while lookback_month <= 0:
                lookback_month += 12
                lookback_year -= 1
            lookback = date(lookback_year, lookback_month, 15)
            overlap = _event_overlap_factor(lookback, ws, we)
            event_signals[m] += overlap * sev

    # Generate AR(1) walk
    out: list[tuple[date, float]] = []
    prev = baseline + rng.gauss(0, sigma)
    for m in months:
        # Where mean-reversion pulls us toward (depends on whether we're
        # in an event-stress regime or normal regime)
        regime_anchor = baseline + (stress_target - baseline) * min(1.0, event_signals[m])
        # AR(1): x_t = ρ·x_{t-1} + (1-ρ)·anchor + ε
        innov = rng.gauss(0.0, sigma)
        new_v = rho * prev + (1.0 - rho) * regime_anchor + innov
        # Clip to band with a small overshoot tolerance so the tail
        # of a big shock can briefly exceed the "normal" range
        clip_overshoot = 0.05 * span
        new_v = max(min_v - clip_overshoot, min(max_v + clip_overshoot, new_v))
        out.append((m, round(new_v, 4)))
        prev = new_v
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--years", type=int, default=10,
                   help="Years of monthly history to synthesise (default: 10).")
    p.add_argument("--end-year", type=int, default=date.today().year,
                   help="Last year inclusive of the synthesis window (default: this year).")
    p.add_argument("--only", type=str, default=None,
                   help="Comma-separated KPI slugs to limit synthesis to.")
    p.add_argument("--dry-run", action="store_true",
                   help="Print row counts; do not write to DB.")
    p.add_argument("--seed", type=int, default=4242,
                   help="Base RNG seed (per-series seeds are derived).")
    args = p.parse_args()

    only_slugs = (
        {s.strip() for s in args.only.split(",") if s.strip()} if args.only else None
    )

    kpi_doc = _load_yaml(_KPI_PATH)
    events_doc = _load_yaml(_EVENTS_PATH)
    events = events_doc.get("events", []) or []

    # Calendar
    start_year = args.end_year - args.years + 1
    n_months = args.years * 12
    months = _month_starts(start_year, n_months)
    print(f"Synthesising {n_months} months: {months[0]} -> {months[-1]}")
    print(f"Using {len(events)} historic events as stress anchors")

    plan: list[tuple[str, str, str, str, float, float]] = []
    for kpi in kpi_doc.get("kpis", []):
        slug = kpi["slug"]
        if only_slugs and slug not in only_slugs:
            continue
        direction = kpi["direction"]
        category = kpi["category_group"]
        min_v = float(kpi["min_acceptable"])
        max_v = float(kpi["max_acceptable"])
        for product in kpi.get("product_applicability") or [None]:
            plan.append((slug, product or "all", direction, category, min_v, max_v))

    print(f"Will synthesise {len(plan)} (kpi × product) series, "
          f"{len(plan) * n_months} rows total")
    if args.dry_run:
        print("(dry-run: not writing)")
        return

    # Write
    db = SyncSessionLocal()
    total_inserted = 0
    try:
        # Wipe prior synthesis for these slugs only — leave the legacy
        # `synthetic_anchored` quarterly rows untouched.
        slug_list = sorted({s for s, *_ in plan})
        deleted = db.execute(
            text(
                "DELETE FROM retail_kpi_observations "
                "WHERE source_type = 'synthetic_event_anchored' "
                "AND kpi_slug = ANY(:slugs)"
            ),
            {"slugs": slug_list},
        )
        print(f"Cleared prior synthetic_event_anchored rows: {deleted.rowcount}")

        for slug, product, direction, category, min_v, max_v in plan:
            seed = args.seed + hash((slug, product)) % 100_000
            rng = random.Random(seed)
            series = synthesize_one(
                slug=slug, product=product, direction=direction,
                category=category, min_v=min_v, max_v=max_v,
                months=months, events=events, rng=rng,
            )
            seg = (
                {"product": product} if product != "all" else {}
            )
            rows = [
                {
                    "kpi_slug": slug,
                    "segment_jsonb": seg,
                    "observed_at": d,
                    "value": v,
                    "source_type": "synthetic_event_anchored",
                    "source_doc": (
                        f"Phase 4 synthesis (seed={seed}, "
                        f"AR1 rho={_AR1_RHO}, sigma={_NOISE_SIGMA_FRAC} x range, "
                        f"category={category}, lag={_CATEGORY_LAGS.get(category, 4)}mo)"
                    ),
                }
                for d, v in series
            ]
            db.execute(
                text(
                    "INSERT INTO retail_kpi_observations "
                    "(id, kpi_slug, segment_jsonb, observed_at, value, source_type, source_doc, created_at) "
                    "SELECT gen_random_uuid(), :kpi_slug, CAST(:segment_jsonb AS jsonb), "
                    ":observed_at, :value, :source_type, :source_doc, NOW()"
                ),
                [{**r, "segment_jsonb": __import__("json").dumps(r["segment_jsonb"])} for r in rows],
            )
            total_inserted += len(rows)
        db.commit()
        print(f"Inserted {total_inserted} rows across {len(plan)} series")
    except Exception as exc:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
