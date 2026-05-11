"""KRI computation service -- derives current_value from risk signal pressure."""

import structlog
from datetime import datetime, timedelta, timezone
from collections import Counter

from sqlalchemy import select, func, cast, String
from sqlalchemy.orm import Session

from app.models.kri_threshold import KRIThreshold
from app.models.kri_history import KRISnapshot
from app.models.risk import RiskItem
from app.models.domain import Domain

logger = structlog.get_logger()

# Magnitude weights for pressure scoring
MAG_WEIGHT = {"high": 3.0, "medium": 1.5, "low": 0.5}

# Direction multipliers: positive means pressure pushes value up
DIR_SIGN = {
    "increase": 1.0,
    "stress": 1.0,
    "volatile": 0.6,
    "decrease": -1.0,
}


def compute_kri_values(db: Session, days: int = 30, region: str | None = None) -> dict:
    """Recompute all KRI current_values from aggregated risk signal data.

    For each KRI variable, we:
    1. Find all risks in the last N days that mention this variable in domain_impacts_json
    2. Aggregate signal pressure: sum of (magnitude_weight * direction_sign) per signal
    3. Apply pressure to a baseline midpoint between green_max and amber_max
    4. Update current_value in the database

    Returns summary stats.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    # Load all thresholds with their domains
    thresholds = db.execute(
        select(KRIThreshold).join(Domain).where(Domain.is_active == True)
    ).scalars().all()

    # Load all recent risks that have domain impact data
    query = (
        select(RiskItem)
        .where(RiskItem.created_at >= cutoff)
        .where(RiskItem.domain_impacts_json.isnot(None))
    )
    if region:
        query = query.where(cast(RiskItem.regions_json, String).ilike(f"%{region}%"))

    risks = db.execute(query).scalars().all()

    # Build a lookup: (domain_slug, variable_slug) -> list of impact entries
    impact_index: dict[tuple[str, str], list[dict]] = {}
    for risk in risks:
        if not risk.domain_impacts_json:
            continue
        for domain_slug, impacts in risk.domain_impacts_json.items():
            if not isinstance(impacts, list):
                continue
            for impact in impacts:
                var = impact.get("variable", "")
                if var:
                    key = (domain_slug, var)
                    impact_index.setdefault(key, []).append(impact)

    updated = 0
    unchanged = 0

    for t in thresholds:
        domain_slug = t.domain.slug if t.domain else None
        if not domain_slug:
            continue

        key = (domain_slug, t.variable_slug)
        signals = impact_index.get(key, [])

        if not signals:
            unchanged += 1
            continue

        # We treat the signal's `direction` as *worsening pressure on the KRI*
        # (stress/increase = KRI is being pushed toward breach, decrease = KRI
        # is easing). This accumulates the same way regardless of whether the
        # KRI's polarity is higher_is_worse or higher_is_better.
        pressure = 0.0
        for s in signals:
            mag = MAG_WEIGHT.get(s.get("magnitude", "low"), 0.5)
            sign = DIR_SIGN.get(s.get("direction", ""), 0.5)
            pressure += mag * sign

        # Baseline: midpoint between green_max and amber_max. abs() keeps
        # the arithmetic sane for higher_is_better KRIs where the seed
        # convention is green_max >= amber_max.
        baseline = (t.green_max + t.amber_max) / 2.0

        # Scale factor — use the absolute threshold range so inverted
        # thresholds still produce a positive scale.
        threshold_range = abs(t.amber_max - t.green_max)
        if threshold_range == 0:
            threshold_range = baseline * 0.1 or 1.0

        avg_pressure = pressure / len(signals)

        # Convert worsening pressure to a numeric shift. For higher_is_worse,
        # "worsening" = numeric value UP. For higher_is_better, "worsening"
        # = numeric value DOWN. One polarity flip here, applied once.
        polarity = -1.0 if t.direction == "higher_is_better" else 1.0
        shift = avg_pressure * threshold_range * 0.2 * polarity

        computed_value = round(baseline + shift, 2)
        # Clamp to reasonable bounds. Use max(green,amber) * 2 as the upper
        # limit and 0 as the lower — works for both directions because the
        # seed values are all positive and the scale is symmetric around
        # the baseline.
        upper_bound = max(t.green_max, t.amber_max) * 2.0
        computed_value = max(0.0, min(computed_value, upper_bound))

        if t.current_value == computed_value:
            unchanged += 1
            continue

        t.current_value = computed_value
        t.last_updated = datetime.now(timezone.utc)
        updated += 1

        logger.info(
            "kri_recomputed",
            domain=domain_slug,
            variable=t.variable_slug,
            signal_count=len(signals),
            pressure=round(pressure, 2),
            computed_value=computed_value,
        )

    db.commit()

    # Save KRI snapshots for trend history
    now = datetime.now(timezone.utc)
    snapshots = []
    for t in thresholds:
        domain_slug = t.domain.slug if t.domain else None
        if not domain_slug or t.current_value is None:
            continue
        # Determine status — direction-aware. higher_is_better flips the
        # comparison (green when current >= green_max).
        if t.direction == "higher_is_better":
            if t.current_value >= t.green_max:
                status = "green"
            elif t.current_value >= t.amber_max:
                status = "amber"
            else:
                status = "red"
        else:
            if t.current_value <= t.green_max:
                status = "green"
            elif t.current_value <= t.amber_max:
                status = "amber"
            else:
                status = "red"

        key = (domain_slug, t.variable_slug)
        signal_count = len(impact_index.get(key, []))

        snapshots.append(KRISnapshot(
            threshold_id=t.id,
            domain_slug=domain_slug,
            variable_slug=t.variable_slug,
            value=t.current_value,
            status=status,
            green_max=t.green_max,
            amber_max=t.amber_max,
            risk_count=signal_count,
            snapshot_at=now,
        ))

    if snapshots:
        db.add_all(snapshots)
        db.commit()
        logger.info("kri_snapshots_saved", count=len(snapshots))

    return {
        "updated": updated,
        "unchanged": unchanged,
        "total_risks_analyzed": len(risks),
        "lookback_days": days,
    }
