"""Prism — structural reasoning layer.

Given a cluster's rubric breakdown + canonical entities + primary
category, produces a per-driver projected % move and a fully-itemised
breakdown of where that number came from. This is one of two
independent evidence streams in the hybrid Prism design:

  • Structural (this file)  — "given what this cluster IS, which
                              drivers should move based on first
                              principles?"
  • Analogical (prism_analogs.py) — "given what historic events look
                              like this, what did macros actually do?"

Both layers are blended downstream in implications.py.

Public surface:
    score_driver(driver_code, cluster) -> StructuralProjection
    score_all_drivers(cluster, drivers) -> dict[code, StructuralProjection]
    load_config() -> dict   (cached YAML)
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.services.entity_normalizer import canonicals

logger = logging.getLogger(__name__)

_SEED_PATH = Path(__file__).resolve().parents[3] / "data" / "seeds" / "prism_sensitivity.yaml"


# ──────────────────────────────────────────────────────────────────────
# Output shapes
# ──────────────────────────────────────────────────────────────────────


@dataclass
class StructuralContribution:
    """One line-item in the per-driver structural breakdown."""
    component: str            # e.g. "category", "entities", "sentiment", or an entity-trigger label
    label: str                # human-readable explanation
    value: float              # the raw score input (0..1 for components, sign-aware)
    weight: float             # weight applied
    sign: int                 # +1 / -1 / 0
    contribution: float       # signed contribution to the driver's raw score
    rationale: str = ""

    def to_dict(self) -> dict:
        return {
            "component": self.component,
            "label": self.label,
            "value": round(self.value, 3),
            "weight": round(self.weight, 3),
            "sign": self.sign,
            "contribution": round(self.contribution, 4),
            "rationale": self.rationale,
        }


@dataclass
class StructuralProjection:
    """Per-driver structural output: itemised breakdown + final signed %."""
    driver_code: str
    raw_score: float                 # sum of contributions, ~[-1, +1] expected
    projected_pct: float             # raw_score × magnitude_scale, signed
    is_absolute_pp: bool = False     # True for rate drivers (e.g. sarb_repo)
    contributions: list[StructuralContribution] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    @property
    def direction(self) -> str:
        if abs(self.projected_pct) < 0.5:
            return "neutral"
        return "up" if self.projected_pct > 0 else "down"

    @property
    def magnitude_label(self) -> str:
        """Coarse label kept for back-compat with the legacy schema."""
        mag = abs(self.projected_pct)
        if mag < 1.0:
            return "weak"
        if mag < 5.0:
            return "moderate"
        return "strong"

    def to_dict(self) -> dict:
        return {
            "driver_code": self.driver_code,
            "raw_score": round(self.raw_score, 4),
            "projected_pct": round(self.projected_pct, 2),
            "is_absolute_pp": self.is_absolute_pp,
            "direction": self.direction,
            "magnitude": self.magnitude_label,
            "contributions": [c.to_dict() for c in self.contributions],
            "notes": self.notes,
        }


# ──────────────────────────────────────────────────────────────────────
# Config loading
# ──────────────────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def load_config() -> dict:
    """Load and cache prism_sensitivity.yaml."""
    if not _SEED_PATH.exists():
        logger.warning("prism_sensitivity.yaml not found at %s", _SEED_PATH)
        return {"defaults": {}, "drivers": {}}
    with _SEED_PATH.open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def reload() -> None:
    """Reset the LRU cache so the next call re-reads the YAML."""
    load_config.cache_clear()


# ──────────────────────────────────────────────────────────────────────
# Scoring helpers
# ──────────────────────────────────────────────────────────────────────


def _component_value(cluster_rubric: dict, component: str) -> float | None:
    """Pull the avg-score (0..10) for a rubric component, normalised to 0..1.

    Returns None if the component isn't present in the cluster's rubric
    (e.g. legacy data from before the rubric existed).
    """
    if not cluster_rubric:
        return None
    entry = cluster_rubric.get(component)
    if not isinstance(entry, dict):
        return None
    avg = entry.get("avg")
    if avg is None:
        return None
    try:
        return float(avg) / 10.0
    except (TypeError, ValueError):
        return None


def _resolve_sign(
    driver_cfg: dict,
    component: str,
    component_sign: Any,
    *,
    primary_category: str | None,
    regions: list[str] | None,
) -> int:
    """Convert a 'context' sign into a concrete +1 / -1 / 0 by consulting
    the driver's category_signs or geo_signs lookup tables."""
    if component_sign in (1, -1, 0):
        return int(component_sign)
    if component_sign != "context":
        # Unknown sign value — treat as neutral
        return 0
    if component == "category" and primary_category:
        return int(driver_cfg.get("category_signs", {}).get(primary_category, 0))
    if component == "geo" and regions:
        signs = [int(driver_cfg.get("geo_signs", {}).get(r, 0)) for r in regions]
        # Take the dominant non-zero sign; if tied, take any non-zero
        nonzero = [s for s in signs if s != 0]
        if not nonzero:
            return 0
        return 1 if sum(nonzero) >= 0 else -1
    # Phase 7 — language_intensity is an emphasis multiplier. Direction
    # is inherited from the cluster's primary category (loud article on
    # a credit-stress cluster reinforces the credit-stress direction
    # the category already encoded). Same convention as the category
    # component itself.
    if component == "language_intensity" and primary_category:
        return int(driver_cfg.get("category_signs", {}).get(primary_category, 0))
    return 0


def _sentiment_contribution(
    cluster_rubric: dict,
    cluster_meta: dict,
    weight: float,
) -> tuple[float, str]:
    """Sentiment is itself signed — convert it into a contribution.

    The rubric stores sentiment as a 0..10 score where 10 = most
    negative. We convert to a signed value in [-1, +1] where negative
    cluster sentiment yields a NEGATIVE component value (so when
    multiplied by sign=-1 in the YAML it produces a POSITIVE
    contribution — i.e. negative news pushes harmful drivers UP).

    Returns (signed_value_in_[-1,+1], rationale).
    """
    rb_sentiment = (cluster_rubric or {}).get("sentiment") or {}
    avg = rb_sentiment.get("avg")
    if avg is None:
        # Fall back to the cluster's plain `sentiment` field if present
        avg = cluster_meta.get("sentiment_score")
        if avg is None:
            return 0.0, "no sentiment available"
    try:
        # Rubric is 0..10 with higher=more negative. Map to [-1, +1] where
        # +1 = most positive (score 0), -1 = most negative (score 10).
        score = float(avg)
        signed = (5.0 - score) / 5.0
        signed = max(-1.0, min(1.0, signed))
        polarity = "positive" if signed > 0 else "negative" if signed < 0 else "neutral"
        return signed, f"{polarity} sentiment (rubric {score:.1f}/10)"
    except (TypeError, ValueError):
        return 0.0, "sentiment unparseable"


# ──────────────────────────────────────────────────────────────────────
# Main scorer
# ──────────────────────────────────────────────────────────────────────


def score_driver(driver_code: str, cluster: dict) -> StructuralProjection | None:
    """Score one driver against a cluster. Returns None if the driver
    isn't in the sensitivity config or if the cluster has too little
    rubric data to evaluate.

    `cluster` is the dict produced by `_cluster_risks` — must include at
    least: rubric_breakdown, entities (or all_entities), category,
    regions (or all_regions).
    """
    cfg = load_config()
    defaults = cfg.get("defaults", {}) or {}
    driver_cfg = (cfg.get("drivers") or {}).get(driver_code)
    if not driver_cfg:
        return None

    cluster_rubric = cluster.get("rubric_breakdown") or {}
    primary_category = cluster.get("category")
    regions = list(cluster.get("regions") or [])
    entities_raw = list(cluster.get("entities") or [])
    # Normalise entity names so "Russian Federation" matches "Russia" in
    # the YAML triggers without needing duplicate alias lines.
    entities_canonical = canonicals(entities_raw)
    # Lowercased-set for case-insensitive trigger matching (covers entities
    # whose canonical form isn't in the alias map, e.g. ad-hoc terms).
    entity_haystack = {e.lower() for e in (entities_canonical | set(entities_raw))}

    components_cfg = driver_cfg.get("components", {}) or {}
    contributions: list[StructuralContribution] = []
    notes: list[str] = []

    # ── Rubric-component contributions ────────────────────────────────
    rubric_components_present = 0
    for component, comp_cfg in components_cfg.items():
        if not isinstance(comp_cfg, dict):
            continue
        weight = float(comp_cfg.get("weight", 0))
        sign_raw = comp_cfg.get("sign", 0)
        sign = _resolve_sign(
            driver_cfg, component, sign_raw,
            primary_category=primary_category, regions=regions,
        )

        if component == "sentiment":
            signed_val, sent_rationale = _sentiment_contribution(
                cluster_rubric, cluster, weight,
            )
            # signed_val ∈ [-1, +1]. The YAML sign=-1 (negative_sentiment_pushes_up)
            # so contribution = signed_val × weight × sign, which is positive
            # when signed_val is negative (i.e. negative sentiment).
            contrib = signed_val * weight * sign
            if signed_val != 0:
                rubric_components_present += 1
                contributions.append(StructuralContribution(
                    component="sentiment",
                    label="Sentiment",
                    value=signed_val,
                    weight=weight,
                    sign=sign,
                    contribution=contrib,
                    rationale=sent_rationale,
                ))
            continue

        # All other rubric components: normalise 0..10 → 0..1 → weighted sign
        v = _component_value(cluster_rubric, component)
        if v is None:
            continue
        rubric_components_present += 1
        contrib = v * weight * sign
        if component == "category":
            label = f"Category: {primary_category}"
        elif component == "geo":
            label = f"Geography: {', '.join(regions[:3]) if regions else '—'}"
        elif component == "source":
            label = "Source quality"
        elif component == "time":
            label = "Recency"
        elif component == "entities":
            label = "Entities (rubric weight)"
        elif component == "language_intensity":
            label = "Language intensity"
        else:
            label = component.title()
        contributions.append(StructuralContribution(
            component=component,
            label=label,
            value=v,
            weight=weight,
            sign=sign,
            contribution=contrib,
            rationale=(f"score {v*10:.1f}/10, sign {sign:+d}" if v else ""),
        ))

    # Skip if not enough rubric data
    min_required = int(defaults.get("min_components_required", 3))
    if rubric_components_present < min_required:
        notes.append(
            f"only {rubric_components_present} rubric components available "
            f"(need ≥{min_required}); structural reasoning skipped"
        )
        return StructuralProjection(
            driver_code=driver_code,
            raw_score=0.0,
            projected_pct=0.0,
            is_absolute_pp=bool(driver_cfg.get("is_absolute_pp", False)),
            contributions=contributions,
            notes=notes,
        )

    # ── Entity-trigger contributions ──────────────────────────────────
    entity_max = float(defaults.get("entity_max", 0.4))
    entity_total = 0.0
    for trigger in driver_cfg.get("entity_triggers", []) or []:
        match_list = [m.lower() for m in (trigger.get("match") or [])]
        hits = [m for m in match_list if any(m in e for e in entity_haystack)]
        if not hits:
            continue
        # Multiple matches in one trigger still count as one trigger (so a
        # cluster mentioning both "Russia" and "Putin" doesn't double-dip).
        sign = int(trigger.get("sign", 0))
        weight = float(trigger.get("weight", 0))
        contrib = weight * sign
        entity_total += contrib
        contributions.append(StructuralContribution(
            component="entity_trigger",
            label=f"Entity trigger: {', '.join(hits[:3])}",
            value=1.0,
            weight=weight,
            sign=sign,
            contribution=contrib,
            rationale=str(trigger.get("rationale", "")),
        ))

    # Cap total entity-trigger contribution so no single cluster can
    # be dominated by entity stacking alone.
    if abs(entity_total) > entity_max:
        capped = entity_max if entity_total > 0 else -entity_max
        adjustment = capped - entity_total
        contributions.append(StructuralContribution(
            component="entity_cap",
            label="(entity contributions capped)",
            value=0.0,
            weight=0.0,
            sign=0,
            contribution=adjustment,
            rationale=f"raw entity sum {entity_total:+.2f} capped at ±{entity_max}",
        ))

    # ── Roll up ───────────────────────────────────────────────────────
    raw_score = sum(c.contribution for c in contributions)
    magnitude_scale = float(driver_cfg.get("magnitude_scale", 0.1))
    is_absolute_pp = bool(driver_cfg.get("is_absolute_pp", False))
    # For % drivers: raw_score × magnitude_scale (already in fractional
    # units) × 100 to convert to %. For absolute-pp drivers (e.g.
    # sarb_repo where magnitude_scale=2.0 means ±2pp): no ×100 because
    # magnitude_scale is already in the natural unit (percentage points).
    if is_absolute_pp:
        projected_pct = raw_score * magnitude_scale
    else:
        projected_pct = raw_score * magnitude_scale * 100.0

    return StructuralProjection(
        driver_code=driver_code,
        raw_score=raw_score,
        projected_pct=projected_pct,
        is_absolute_pp=is_absolute_pp,
        contributions=contributions,
        notes=notes,
    )


def score_all_drivers(
    cluster: dict,
    drivers: list[str] | tuple[str, ...] | None = None,
) -> dict[str, StructuralProjection]:
    """Score every configured driver against `cluster`. If `drivers` is
    given, restrict to that subset; otherwise score every driver listed
    in prism_sensitivity.yaml."""
    cfg = load_config()
    target = drivers or list((cfg.get("drivers") or {}).keys())
    out: dict[str, StructuralProjection] = {}
    for code in target:
        proj = score_driver(code, cluster)
        if proj is not None:
            out[code] = proj
    return out
