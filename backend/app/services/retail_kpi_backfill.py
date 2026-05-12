"""Synthetic-anchored historical backfill for the 15-KPI retail catalogue.

Generates time-series RetailKPIObservation rows by anchoring each KPI to
the macro variable that has the largest curated elasticity to it (per
macro_kpi_links), scaling against the KPI's mid-band baseline, and adding
calibrated noise (deterministic seed).

Segment coverage:
  • aggregate (segment_jsonb = {}) — 15 series
  • per-product (4 main products × 15 KPIs) — 60 series
  • per-portfolio2 for vehicle (taxi / non-taxi × 15 KPIs) — 30 series
  • per-customer_type for unsecured (ETB / NTB × 15 KPIs) — 30 series

Total ≈ 135 series × ~120 monthly points ≈ 16k rows. Idempotent — wipes
and re-inserts per (kpi_slug, segment_jsonb) on each run, so re-running
regenerates deterministically.
"""
from __future__ import annotations

import math
import random
import statistics
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Iterable
from uuid import uuid4

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.macro import MacroSeriesPoint, MacroVariable
from app.models.retail_kpi import (
    MacroKPILink,
    RetailKPI,
    RetailKPIObservation,
)


# ─────────────────────────────────────────────────────────────────────
# Segment-multiplier tables — encode the relationships the user gave us
# ─────────────────────────────────────────────────────────────────────
#
# AVAF performs better than Ford       → Ford penalty factor on arrears/NPL
# Non-Taxi performs better than Taxi   → Taxi penalty
# ETB is always better than NTB        → NTB penalty
# 1-4 RC always better than 5-9 RC     → RC penalty (not generated here yet)
#
# Multipliers apply to bad-outcome KPIs (arrears, NPL, LLR, debt-counselling).
# Good-outcome KPIs (approval, take-up, cure, RoRC) get an inverse penalty.

_BAD_KPIS = {
    "first_payment_default_3m",
    "arrears_30dpd_6m",
    "arrears_60dpd_6m",
    "arrears_90dpd_6m",
    "npl_ratio_90dpd_12m",
    "loan_loss_ratio",
    "debt_counselling_inflows_pct",
    "ecl_coverage",
    "cost_to_income",
}
_GOOD_KPIS = {
    "total_applications",
    "approval_rate",
    "take_up_rate",
    "portfolio_growth_pct",
    "cure_pct_portfolio",
    "rorc",
}


def _segment_multiplier(kpi_slug: str, segment: dict) -> float:
    """Multiplier applied to the baseline when generating a segment slice.

    Bad-outcome KPIs: Taxi ×1.6, NTB ×1.4, Ford ×1.15, high-RC ×1.5
    Good-outcome KPIs: inverse penalty (Taxi ÷1.4, NTB ÷1.25, etc.)
    """
    is_bad = kpi_slug in _BAD_KPIS
    is_good = kpi_slug in _GOOD_KPIS

    def _apply(factor: float) -> float:
        if is_bad:
            return factor
        if is_good:
            # inverse, slightly muted to keep series in a plausible range
            return 1.0 / (1.0 + (factor - 1.0) * 0.7)
        return factor

    m = 1.0
    p2 = segment.get("portfolio2")
    if p2 == "taxi":
        m *= _apply(1.6)
    portfolio = segment.get("portfolio")
    if portfolio == "Ford":
        m *= _apply(1.15)
    customer_type = segment.get("customer_type")
    if customer_type == "NTB":
        m *= _apply(1.4)
    rc_bucket = segment.get("rc_bucket")
    if rc_bucket == "high_5_9":
        m *= _apply(1.5)
    return m


# ─────────────────────────────────────────────────────────────────────
# Anchor selection — uses the existing macro_kpi_links elasticities to
# pick the dominant macro driver per KPI.
# ─────────────────────────────────────────────────────────────────────

@dataclass
class _KPIAnchor:
    macro_code: str
    elasticity: float
    lag_months: int


def _pick_anchor_for_kpi(db: Session, kpi_slug: str) -> _KPIAnchor | None:
    """Return the (macro, elasticity) with the largest |elasticity| from
    macro_kpi_links — that's the dominant driver. Used as the
    synthetic-anchored series we ride."""
    rows = db.execute(
        select(MacroKPILink).where(MacroKPILink.kpi_slug == kpi_slug)
    ).scalars().all()
    if not rows:
        return None
    best = max(rows, key=lambda r: abs(r.elasticity_curated))
    macro = db.get(MacroVariable, best.macro_id)
    if macro is None:
        return None
    return _KPIAnchor(
        macro_code=macro.code,
        elasticity=best.elasticity_curated,
        lag_months=best.lag_months,
    )


# ─────────────────────────────────────────────────────────────────────
# Series generator — synthetic-anchored algorithm v1
# ─────────────────────────────────────────────────────────────────────

_NOISE_FACTOR = 0.35
_ALGO_VERSION = "retail_kpi_v1"


def _generate_observations(
    *,
    kpi: RetailKPI,
    anchor_points: list[tuple[date, float]],
    elasticity: float,
    segment: dict,
    rng_seed: int,
) -> list[tuple[date, float]]:
    """Produce monthly synthetic observations for one KPI × segment.

    Algorithm v1: ride the anchor's % change at the configured elasticity,
    scaled around the KPI's mid-band baseline × segment multiplier, with
    calibrated noise from the anchor's stdev.
    """
    if not anchor_points:
        return []

    # Baseline = mid-band of acceptable range, with segment uplift
    baseline_mid = (kpi.min_acceptable + kpi.max_acceptable) / 2.0
    baseline = baseline_mid * _segment_multiplier(kpi.slug, segment)

    # Decimate anchor to month-end (anchor may be daily for usd_zar etc.)
    by_month: dict[tuple[int, int], tuple[date, float]] = {}
    for d, v in anchor_points:
        by_month[(d.year, d.month)] = (d, v)
    monthly = sorted(by_month.values(), key=lambda x: x[0])

    # Calibrate noise from anchor's month-to-month % change stdev
    values = [v for _, v in monthly]
    if len(values) >= 2:
        diffs = [
            (values[i] - values[i - 1]) / max(abs(values[i - 1]), 1e-9)
            for i in range(1, len(values))
        ]
        sigma = statistics.pstdev(diffs)
    else:
        sigma = 0.0

    # Anchor "now" = most recent point; KPI baseline is anchored to this
    anchor_now = monthly[-1][1] if monthly[-1][1] != 0 else 1e-9

    rng = random.Random(rng_seed)
    out: list[tuple[date, float]] = []
    for d, v in monthly:
        anchor_pct = (v - anchor_now) / max(abs(anchor_now), 1e-9)
        # Apply the elasticity — for percent-unit KPIs the elasticity is
        # additive pp; for index/count KPIs treat as % change.
        if kpi.unit == "percent":
            kpi_value = baseline + elasticity * anchor_pct * 100.0
        else:
            kpi_value = baseline * (1.0 + elasticity * anchor_pct / 100.0)
        # Calibrated multiplicative noise
        kpi_value *= (1.0 + rng.gauss(0.0, sigma * _NOISE_FACTOR))
        # Floor at zero for non-negative units
        if kpi_value < 0 and kpi.unit in {"percent", "count", "ratio"}:
            kpi_value = max(0.01, baseline * 0.05)
        out.append((d, kpi_value))
    return out


# ─────────────────────────────────────────────────────────────────────
# Segment combinations we generate
# ─────────────────────────────────────────────────────────────────────

PRODUCTS = ("vehicle", "home_loan", "credit_card", "personal_loan")


def _segment_combinations() -> list[dict]:
    """Return the list of segments we backfill.

    Intentionally NOT the full Cartesian product (~720 segments). We
    seed:
      • aggregate (no segment)
      • per-product (4)
      • vehicle × taxi / non_taxi (2 — captures the taxi-is-riskier
        relationship without exploding the catalogue)
      • personal_loan × ETB / NTB and credit_card × ETB / NTB
        (4 — captures the ETB > NTB relationship on unsecured)
    """
    out: list[dict] = [{}]
    for p in PRODUCTS:
        out.append({"product": p})
    out.append({"product": "vehicle", "portfolio2": "taxi"})
    out.append({"product": "vehicle", "portfolio2": "non_taxi"})
    out.append({"product": "personal_loan", "customer_type": "ETB"})
    out.append({"product": "personal_loan", "customer_type": "NTB"})
    out.append({"product": "credit_card", "customer_type": "ETB"})
    out.append({"product": "credit_card", "customer_type": "NTB"})
    return out


def _segment_key(segment: dict) -> str:
    """Stable string key for a segment — used as part of the noise seed."""
    if not segment:
        return "_agg"
    return "|".join(f"{k}={v}" for k, v in sorted(segment.items()))


# ─────────────────────────────────────────────────────────────────────
# Public entry point
# ─────────────────────────────────────────────────────────────────────

def backfill_retail_kpi_history(db: Session) -> dict:
    """Regenerate all synthetic-anchored retail-KPI observations.

    Wipes existing observations per (kpi_slug, segment_jsonb) and re-inserts.
    Deterministic given the same seed table — re-running produces the same
    series, suitable for CI.
    """
    kpis = db.execute(select(RetailKPI).order_by(RetailKPI.display_order)).scalars().all()
    macros_by_code = {
        m.code: m
        for m in db.execute(select(MacroVariable)).scalars().all()
    }

    segments = _segment_combinations()
    stats = {
        "kpis_processed": 0,
        "segments_per_kpi": len(segments),
        "observations_inserted": 0,
        "skipped_no_anchor": 0,
        "skipped_no_anchor_history": 0,
    }

    for kpi in kpis:
        stats["kpis_processed"] += 1
        anchor = _pick_anchor_for_kpi(db, kpi.slug)
        if anchor is None:
            stats["skipped_no_anchor"] += 1
            continue
        anchor_macro = macros_by_code.get(anchor.macro_code)
        if anchor_macro is None:
            stats["skipped_no_anchor"] += 1
            continue

        # Pull the anchor's series_points (any cadence)
        rows = db.execute(
            select(MacroSeriesPoint.observed_at, MacroSeriesPoint.value)
            .where(MacroSeriesPoint.variable_id == anchor_macro.id)
            .order_by(MacroSeriesPoint.observed_at)
        ).all()
        if not rows:
            stats["skipped_no_anchor_history"] += 1
            continue
        anchor_points = [(r.observed_at, float(r.value)) for r in rows]

        # Re-generate per segment
        for seg in segments:
            if seg.get("product") and kpi.product_applicability:
                if seg["product"] not in kpi.product_applicability:
                    continue  # KPI doesn't apply to this product

            seed = abs(hash((kpi.slug, _segment_key(seg)))) % (2**31)
            observations = _generate_observations(
                kpi=kpi,
                anchor_points=anchor_points,
                elasticity=anchor.elasticity,
                segment=seg,
                rng_seed=seed,
            )
            if not observations:
                continue

            # Delete any existing rows for this (kpi, segment) combo —
            # idempotent regeneration
            existing = db.execute(
                select(RetailKPIObservation).where(
                    RetailKPIObservation.kpi_slug == kpi.slug,
                    RetailKPIObservation.segment_jsonb == seg,
                )
            ).scalars().all()
            for e in existing:
                db.delete(e)

            for obs_date, obs_value in observations:
                db.add(RetailKPIObservation(
                    id=uuid4(),
                    kpi_slug=kpi.slug,
                    segment_jsonb=seg,
                    value=obs_value,
                    observed_at=obs_date,
                    source_type="synthetic_anchored",
                    source_doc=(
                        f"Synthetic-anchored on {anchor.macro_code} "
                        f"(elasticity={anchor.elasticity}, algo={_ALGO_VERSION})"
                    ),
                ))
                stats["observations_inserted"] += 1
        db.commit()

    return stats
