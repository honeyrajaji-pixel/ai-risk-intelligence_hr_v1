"""Prism — human-view layer.

Loads the analyst's per-driver directional view from
`data/seeds/human_views.yaml`, applies staleness rules, and returns
the H_d value the bucket-aware combine consumes.

Public surface:
    load_human_view(driver_code) -> HumanView | None
    load_all_human_views()       -> dict[code, HumanView]
    reload()                     -> None     # bust the cache

Convention for `human_magnitude`:
    Absolute-pp drivers (sarb_repo, sa_unemployment, ...)
        magnitude is in percentage POINTS — e.g. 0.50 = 50bps
    % drivers (usd_zar, gpr_index, hpi, brent, reins, ...)
        magnitude is a plain RELATIVE percent — e.g. 5 = 5%
This matches `analog_cap` in `prism_sensitivity.yaml` exactly.

Staleness rules (operating on YAML `as_of`):
    ≤ 14 days       view returned as written
    15-60 days      conviction notched DOWN one step (high→med, med→low,
                    low stays low). Effective magnitude still uses the
                    notched conviction multiplier.
    > 60 days       view treated as ABSENT (load_human_view returns None).
                    The Prism combine falls back to the existing α-blend.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field, asdict
from datetime import date, datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

logger = logging.getLogger(__name__)

_HUMAN_VIEWS_PATH = (
    Path(__file__).resolve().parents[3] / "data" / "seeds" / "human_views.yaml"
)

# Staleness windows (calendar days)
STALE_NOTCH_DAYS = 14
STALE_INVALIDATE_DAYS = 60

# Conviction multipliers (applied to H_d, not to weight)
_CONVICTION_MULT: dict[str, float] = {"high": 1.0, "med": 0.7, "low": 0.4}

# Notch-down map (one notch each call)
_NOTCH_DOWN: dict[str, str] = {"high": "med", "med": "low", "low": "low"}


@dataclass
class HumanView:
    """Parsed and staleness-resolved analyst view for one driver."""

    driver_code: str
    human_direction: int          # -1, 0, +1
    human_magnitude: float        # always non-negative (sign from direction)
    conviction: str               # high | med | low — AFTER staleness notch
    rationale: str
    submitted_by: str
    as_of: str                    # ISO date as written
    age_days: int                 # days between as_of and today
    notched: bool                 # True if staleness reduced conviction
    original_conviction: str      # the YAML's original conviction value

    # Derived properties — surfaced on the JSON for FE display.
    @property
    def conviction_mult(self) -> float:
        return _CONVICTION_MULT.get(self.conviction, 0.0)

    @property
    def signed_magnitude(self) -> float:
        """Signed H value in the driver's unit (pp or %)."""
        if self.human_direction == 0:
            return 0.0
        return float(self.human_direction) * float(self.human_magnitude)

    @property
    def effective_h(self) -> float:
        """The H_d the combine consumes: signed_magnitude × conviction_mult.

        Note the conviction multiplier scales the magnitude, not the
        weight. A low-conviction view at bucket 2 still gets the 0.80
        weight slot — it's just operating on a smaller H_d.
        """
        return self.signed_magnitude * self.conviction_mult

    def to_dict(self) -> dict:
        d = asdict(self)
        d["conviction_mult"] = self.conviction_mult
        d["signed_magnitude"] = round(self.signed_magnitude, 4)
        d["effective_h"] = round(self.effective_h, 4)
        return d


def _parse_as_of(raw: Any) -> date | None:
    """Parse YAML `as_of` value to a date. Accept ISO string or date."""
    if isinstance(raw, date) and not isinstance(raw, datetime):
        return raw
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, str):
        try:
            return datetime.strptime(raw.strip(), "%Y-%m-%d").date()
        except ValueError:
            try:
                return datetime.fromisoformat(raw.strip()).date()
            except ValueError:
                return None
    return None


def _resolve_staleness(
    conviction_in: str,
    as_of: date | None,
    today: date | None = None,
) -> tuple[str | None, int, bool]:
    """Apply staleness rules to a view.

    Returns (effective_conviction, age_days, notched_flag).
    If effective_conviction is None, the view should be treated as
    absent (older than INVALIDATE window).
    """
    if as_of is None:
        return conviction_in, 0, False
    if today is None:
        today = datetime.now(timezone.utc).date()
    age = (today - as_of).days
    if age < 0:
        # YAML is dated in the future — treat as fresh
        return conviction_in, 0, False
    if age > STALE_INVALIDATE_DAYS:
        return None, age, False
    if age > STALE_NOTCH_DAYS:
        return _NOTCH_DOWN.get(conviction_in, "low"), age, True
    return conviction_in, age, False


@lru_cache(maxsize=1)
def _load_raw() -> dict:
    if not _HUMAN_VIEWS_PATH.exists():
        logger.info("human_views.yaml not found at %s — human layer disabled", _HUMAN_VIEWS_PATH)
        return {}
    try:
        with _HUMAN_VIEWS_PATH.open("r", encoding="utf-8") as f:
            doc = yaml.safe_load(f) or {}
    except Exception as exc:
        logger.warning("human_views.yaml failed to parse: %s — human layer disabled", exc)
        return {}
    return dict(doc.get("views") or {})


def reload() -> None:
    """Bust the YAML cache so the next call re-reads disk."""
    _load_raw.cache_clear()


def _build_view(code: str, raw: dict, today: date | None = None) -> HumanView | None:
    """Parse one driver block into a HumanView, applying staleness."""
    if not isinstance(raw, dict) or not raw:
        return None
    try:
        direction = int(raw.get("human_direction", 0))
    except (TypeError, ValueError):
        return None
    if direction not in (-1, 0, +1):
        return None
    try:
        magnitude = float(raw.get("human_magnitude", 0))
    except (TypeError, ValueError):
        magnitude = 0.0
    if magnitude < 0:
        magnitude = abs(magnitude)  # sign comes from direction only
    conviction_in = str(raw.get("conviction", "med")).strip().lower()
    if conviction_in not in _CONVICTION_MULT:
        conviction_in = "med"
    as_of = _parse_as_of(raw.get("as_of"))
    effective_conv, age_days, notched = _resolve_staleness(conviction_in, as_of, today)
    if effective_conv is None:
        # Beyond the invalidation window — treat as absent.
        logger.info(
            "human_view %s stale beyond %dd (age=%d) — treating as absent",
            code, STALE_INVALIDATE_DAYS, age_days,
        )
        return None
    return HumanView(
        driver_code=code,
        human_direction=direction,
        human_magnitude=magnitude,
        conviction=effective_conv,
        rationale=str(raw.get("rationale", "")).strip(),
        submitted_by=str(raw.get("submitted_by", "")).strip(),
        as_of=raw.get("as_of", "") if isinstance(raw.get("as_of"), str) else (as_of.isoformat() if as_of else ""),
        age_days=age_days,
        notched=notched,
        original_conviction=conviction_in,
    )


def load_human_view(driver_code: str, today: date | None = None) -> HumanView | None:
    """Return the analyst's view for one driver, or None when absent
    / fully stale / direction=0 with low conviction (i.e. nothing to
    say). Cached via _load_raw."""
    raw_views = _load_raw()
    block = raw_views.get(driver_code)
    return _build_view(driver_code, block, today=today) if block else None


def load_all_human_views(today: date | None = None) -> dict[str, HumanView]:
    """Return all parsed views keyed by driver_code. Stale/invalid
    entries are omitted from the result."""
    raw_views = _load_raw()
    out: dict[str, HumanView] = {}
    for code, block in raw_views.items():
        hv = _build_view(code, block, today=today)
        if hv is not None:
            out[code] = hv
    return out
