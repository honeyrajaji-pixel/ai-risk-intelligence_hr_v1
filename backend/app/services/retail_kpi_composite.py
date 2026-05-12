"""Composite/aggregate calculations over the retail KPI catalogue.

Two patterns are supported:

  1. Time-series fetch with segment filter — return all observations for a
     KPI matching a particular segment slice. Used by the dashboard chart.

  2. Cross-product roll-up — produce a portfolio-weighted aggregate KPI
     from per-product observations. Used when the aggregate (segment_jsonb
     = {}) series isn't enough and we want product-mix-aware aggregation.

Portfolio weights are fixed by code today (typical ABSA retail book mix).
A future enhancement would source them from observed product-level book
balances.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date
from typing import Mapping, Sequence

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session

from app.models.retail_kpi import RetailKPI, RetailKPIObservation


# ABSA retail-bank book mix (approximate share of total exposure)
PRODUCT_WEIGHTS: Mapping[str, float] = {
    "home_loan": 0.50,
    "vehicle": 0.25,
    "personal_loan": 0.15,
    "credit_card": 0.10,
    "od": 0.0,  # placeholder — usually negligible
}


def fetch_observations(
    db: Session,
    *,
    kpi_slug: str,
    segment_filter: Mapping[str, str] | None = None,
    since: date | None = None,
    until: date | None = None,
) -> list[dict]:
    """Time-series for one KPI matching a segment filter.

    The filter is JSONB containment (`@>`) — pass any subset of the 6
    dimensions and we return observations whose segment_jsonb contains
    those keys with those values exactly. Pass `{}` to get aggregate-only.
    """
    q = (
        select(RetailKPIObservation)
        .where(RetailKPIObservation.kpi_slug == kpi_slug)
        .order_by(RetailKPIObservation.observed_at)
    )
    if segment_filter is not None:
        # JSONB exact-equality so {} only matches the aggregate row;
        # otherwise we'd return ALL slices for a non-{} filter.
        if not segment_filter:
            q = q.where(RetailKPIObservation.segment_jsonb == {})
        else:
            q = q.where(
                RetailKPIObservation.segment_jsonb.cast(JSONB).op("@>")(segment_filter)
            )
    if since:
        q = q.where(RetailKPIObservation.observed_at >= since)
    if until:
        q = q.where(RetailKPIObservation.observed_at <= until)

    rows = db.execute(q).scalars().all()
    return [
        {
            "date": r.observed_at.isoformat(),
            "value": r.value,
            "segment": r.segment_jsonb or {},
            "source_type": r.source_type,
        }
        for r in rows
    ]


def composite_across_products(
    db: Session,
    *,
    kpi_slug: str,
    products: Sequence[str] | None = None,
    weights: Mapping[str, float] | None = None,
) -> list[dict]:
    """Weighted aggregate across products from per-product observations.

    Default weights = PRODUCT_WEIGHTS. Pass a custom mapping to override.
    Months where some products are missing get a re-normalised weight
    over the products that ARE present.
    """
    weights = dict(weights or PRODUCT_WEIGHTS)
    if products is not None:
        weights = {p: weights.get(p, 0.0) for p in products}
    # Drop zero-weight products
    weights = {p: w for p, w in weights.items() if w > 0}
    if not weights:
        return []

    # Pull per-product observations
    per_product: dict[date, dict[str, float]] = defaultdict(dict)
    for product in weights:
        obs = fetch_observations(
            db, kpi_slug=kpi_slug, segment_filter={"product": product}
        )
        for o in obs:
            per_product[date.fromisoformat(o["date"])][product] = o["value"]

    out: list[dict] = []
    for d in sorted(per_product.keys()):
        present = per_product[d]
        # Re-normalise weights over only the products that have data
        total_w = sum(weights[p] for p in present if p in weights)
        if total_w <= 0:
            continue
        composite = sum(v * weights[p] / total_w for p, v in present.items())
        out.append(
            {
                "date": d.isoformat(),
                "value": composite,
                "contributors": present,  # product → value for transparency
                "weights": {p: weights[p] / total_w for p in present},
            }
        )
    return out


def latest_value(
    db: Session,
    *,
    kpi_slug: str,
    segment_filter: Mapping[str, str] | None = None,
) -> dict | None:
    """Return the most recent observation for a (KPI, segment), classified
    against the KPI's own min/max band."""
    kpi = db.get(RetailKPI, kpi_slug)
    if kpi is None:
        return None

    q = (
        select(RetailKPIObservation)
        .where(RetailKPIObservation.kpi_slug == kpi_slug)
        .order_by(RetailKPIObservation.observed_at.desc())
        .limit(1)
    )
    if segment_filter is not None:
        if not segment_filter:
            q = q.where(RetailKPIObservation.segment_jsonb == {})
        else:
            q = q.where(
                RetailKPIObservation.segment_jsonb.cast(JSONB).op("@>")(segment_filter)
            )
    row = db.execute(q).scalar_one_or_none()
    if row is None:
        return None

    # Classify against the band
    if kpi.direction == "higher_is_better":
        if row.value >= kpi.max_acceptable:
            band = "green"
        elif row.value >= kpi.min_acceptable:
            band = "amber"
        else:
            band = "red"
    else:  # lower_is_better
        if row.value <= kpi.min_acceptable:
            band = "green"
        elif row.value <= kpi.max_acceptable:
            band = "amber"
        else:
            band = "red"

    return {
        "kpi_slug": kpi_slug,
        "value": row.value,
        "observed_at": row.observed_at.isoformat(),
        "band": band,
        "direction": kpi.direction,
        "min_acceptable": kpi.min_acceptable,
        "max_acceptable": kpi.max_acceptable,
        "unit": kpi.unit,
        "segment": row.segment_jsonb or {},
    }
