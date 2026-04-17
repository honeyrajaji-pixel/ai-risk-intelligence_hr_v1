"""Projected-KRI evaluator.

Reuses the existing `kri_thresholds` table (`green_max`, `amber_max`,
`direction`) to classify a projected micro-variable value into
green / amber / red. This keeps the shock simulator on the same KRI
vocabulary the CRO already uses, with no duplicate threshold definitions.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.kri_threshold import KRIThreshold


def evaluate_kri_status(
    value: float,
    green_max: float,
    amber_max: float,
    direction: str = "higher_is_worse",
) -> str:
    """Classify a single projected value.

    direction='higher_is_worse' (default for combined ratio, lapse, OPEX, etc):
        green:  value <= green_max
        amber:  green_max < value <= amber_max
        red:    value > amber_max

    direction='higher_is_better' (SCR, investment yield, asset value):
        green:  value >= green_max     (e.g. SCR >= 200%)
        amber:  green_max > value >= amber_max
        red:    value < amber_max
    """
    if direction == "higher_is_better":
        if value >= green_max:
            return "green"
        if value >= amber_max:
            return "amber"
        return "red"

    if value <= green_max:
        return "green"
    if value <= amber_max:
        return "amber"
    return "red"


def load_thresholds_for_domain(db: Session, domain_id) -> dict[str, KRIThreshold]:
    """Return {variable_slug: KRIThreshold} for one domain."""
    rows = db.execute(
        select(KRIThreshold).where(KRIThreshold.domain_id == domain_id)
    ).scalars().all()
    return {r.variable_slug: r for r in rows}
