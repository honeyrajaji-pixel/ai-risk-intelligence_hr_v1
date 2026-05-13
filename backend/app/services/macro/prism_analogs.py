"""Prism — analogical reasoning layer.

Given a cluster, finds the most similar historic events from
`data/seeds/historic_events.yaml` and blends each event's actual
observed macro deltas (from `macro_series_points` via
derive_event_deltas.py) weighted by similarity.

Output per driver:
  AnalogProjection
    .projected_pct       — weighted average of analog amplitudes
    .analogs             — list of (event_id, similarity, observed_pct,
                            contribution_to_projection)
    .n_analogs_strong    — how many had similarity > 0.3
    .agreement           — "agree" / "split" / "weak"

Similarity is a weighted sum of:
  • category-rubric cosine similarity
  • entity Jaccard (canonicalised)
  • sentiment distance penalty
  • region overlap

Public surface:
    score_driver(driver_code, cluster) -> AnalogProjection
    score_all_drivers(cluster, drivers) -> dict[code, AnalogProjection]
"""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.services.entity_normalizer import canonicals

logger = logging.getLogger(__name__)

_EVENTS_PATH = Path(__file__).resolve().parents[3] / "data" / "seeds" / "historic_events.yaml"


# ──────────────────────────────────────────────────────────────────────
# Output shapes
# ──────────────────────────────────────────────────────────────────────


@dataclass
class AnalogMatch:
    event_id: str
    name: str
    similarity: float
    observed_pct: float          # the analog's amplitude_pct for this driver
    contribution: float          # weighted contribution to projected_pct
    sources: list[str] = field(default_factory=list)
    notes: str = ""

    def to_dict(self) -> dict:
        return {
            "event_id": self.event_id,
            "name": self.name,
            "similarity": round(self.similarity, 3),
            "observed_pct": round(self.observed_pct, 2),
            "contribution": round(self.contribution, 3),
            "sources": self.sources,
            "notes": self.notes,
        }


@dataclass
class AnalogProjection:
    driver_code: str
    projected_pct: float
    analogs: list[AnalogMatch] = field(default_factory=list)
    n_analogs_considered: int = 0
    n_analogs_strong: int = 0     # similarity > 0.3
    agreement: str = "weak"        # "agree" / "split" / "weak" / "no_data"
    notes: list[str] = field(default_factory=list)

    @property
    def direction(self) -> str:
        if abs(self.projected_pct) < 0.5:
            return "neutral"
        return "up" if self.projected_pct > 0 else "down"

    def to_dict(self) -> dict:
        return {
            "driver_code": self.driver_code,
            "projected_pct": round(self.projected_pct, 2),
            "direction": self.direction,
            "n_analogs_considered": self.n_analogs_considered,
            "n_analogs_strong": self.n_analogs_strong,
            "agreement": self.agreement,
            "analogs": [a.to_dict() for a in self.analogs],
            "notes": self.notes,
        }


# ──────────────────────────────────────────────────────────────────────
# Config loading
# ──────────────────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _load_events() -> list[dict]:
    if not _EVENTS_PATH.exists():
        logger.warning("historic_events.yaml not found at %s", _EVENTS_PATH)
        return []
    with _EVENTS_PATH.open("r", encoding="utf-8") as f:
        doc = yaml.safe_load(f) or {}
    return list(doc.get("events", []) or [])


def reload() -> None:
    _load_events.cache_clear()


# ──────────────────────────────────────────────────────────────────────
# Similarity scoring
# ──────────────────────────────────────────────────────────────────────


def _category_cosine(
    cluster_category: str | None,
    event_category_sig: dict | None,
) -> float:
    """Lightweight cosine — cluster has a single primary category that
    we treat as a one-hot vector against the event's category signature
    distribution. Returns 0..1."""
    if not cluster_category or not isinstance(event_category_sig, dict) or not event_category_sig:
        return 0.0
    # The event's category_sig is {category_name: weight, ...} with weights in [0, 1].
    # Cluster's category is a single string → one-hot at that key.
    norm_event = math.sqrt(sum(v * v for v in event_category_sig.values()))
    if norm_event == 0:
        return 0.0
    match = float(event_category_sig.get(cluster_category, 0.0))
    return match / norm_event


def _entity_jaccard(
    cluster_entities: set[str],
    event_entities: set[str],
) -> float:
    """Jaccard similarity over canonicalised entity sets."""
    if not cluster_entities or not event_entities:
        return 0.0
    inter = len(cluster_entities & event_entities)
    union = len(cluster_entities | event_entities)
    return inter / union if union > 0 else 0.0


def _sentiment_similarity(
    cluster_sentiment_score: float | None,
    event_sentiment: float | None,
) -> float:
    """Sentiment similarity — both should be on a [-1, +1] scale.

    Cluster rubric stores 0..10 (10 = most negative), so we convert
    here. Event YAML stores already-signed values. Returns 0..1 where
    1 = same polarity & magnitude, 0 = opposite extreme.
    """
    if event_sentiment is None or cluster_sentiment_score is None:
        return 0.5  # don't penalise when missing
    # cluster_sentiment_score is on 0..10; convert
    try:
        c = (5.0 - float(cluster_sentiment_score)) / 5.0   # [-1, +1]
        e = float(event_sentiment)
        # similarity = 1 - |c - e| / 2 (because max distance is 2)
        return max(0.0, 1.0 - abs(c - e) / 2.0)
    except (TypeError, ValueError):
        return 0.5


def _region_overlap(
    cluster_regions: list[str],
    event_regions: list[str],
) -> float:
    """Jaccard on regions. 'Global' counts as a wild-card that matches
    everything (gives a small floor)."""
    if not cluster_regions or not event_regions:
        return 0.0
    cs = {r.strip() for r in cluster_regions if r}
    es = {r.strip() for r in event_regions if r}
    if "Global" in es or "Global" in cs:
        # Wild-card adds a 0.1 floor
        base = len(cs & es) / max(1, len(cs | es))
        return max(base, 0.1)
    inter = len(cs & es)
    union = len(cs | es)
    return inter / union if union > 0 else 0.0


def _compute_similarity(cluster: dict, event: dict) -> dict:
    """Return {total, parts: {...}} similarity score in [0, 1]."""
    cluster_rubric = cluster.get("rubric_breakdown") or {}
    cluster_category = cluster.get("category")
    cluster_entities_raw = list(cluster.get("entities") or [])
    cluster_entities = canonicals(cluster_entities_raw)
    cluster_regions = list(cluster.get("regions") or cluster.get("all_regions") or [])
    cluster_sentiment = (cluster_rubric.get("sentiment") or {}).get("avg")

    event_rubric = event.get("rubric_sig") or {}
    event_cat_sig = event_rubric.get("category") or {}
    event_entities = canonicals(event_rubric.get("entities") or [])
    event_sentiment = event_rubric.get("sentiment")
    event_regions = list(event.get("region_tags") or [])

    cat_sim = _category_cosine(cluster_category, event_cat_sig)
    ent_sim = _entity_jaccard(cluster_entities, event_entities)
    sent_sim = _sentiment_similarity(cluster_sentiment, event_sentiment)
    geo_sim = _region_overlap(cluster_regions, event_regions)

    # Weights — Phase A rebalanced. Old weights (entity 0.40, category
    # 0.30) caused every SA cluster with "Banking" + "South Africa" in
    # its entity set to match Russia-Ukraine / Lehman with similarity
    # >= 0.3 (so they counted as strong analogs) and the massive macro
    # moves of those events propagated everywhere. New: category is the
    # primary signal — a regulatory cluster should not be answered with
    # a war event even if their entity overlap is non-zero.
    weights = {"category": 0.40, "entity": 0.30, "sentiment": 0.10, "geo": 0.20}
    total = (
        cat_sim * weights["category"]
        + ent_sim * weights["entity"]
        + sent_sim * weights["sentiment"]
        + geo_sim * weights["geo"]
    )
    return {
        "total": round(total, 4),
        "parts": {
            "category": round(cat_sim, 3),
            "entity": round(ent_sim, 3),
            "sentiment": round(sent_sim, 3),
            "geo": round(geo_sim, 3),
        },
    }


# ──────────────────────────────────────────────────────────────────────
# Main scorer
# ──────────────────────────────────────────────────────────────────────


_TOP_N = 3
_STRONG_THRESHOLD = 0.3


def _is_driver_absolute_pp(driver_code: str) -> bool:
    """True iff the driver in prism_sensitivity.yaml is rate-like (e.g.
    sarb_repo, sa_repo_rate) and its projected value lives in absolute
    percentage points, not in % change. The analog library stores
    amplitude_pct as RELATIVE %, so for absolute-pp drivers we need to
    convert using baseline_value."""
    try:
        from app.services.macro.prism_structural import load_config as _load_struct
        cfg = _load_struct()
        return bool((cfg.get("drivers") or {}).get(driver_code, {}).get("is_absolute_pp", False))
    except Exception:
        return False


def _analog_cap_for(driver_code: str) -> float | None:
    """Return the per-driver cap on single-analog observed_pct, if set
    in prism_sensitivity.yaml. None means no cap."""
    try:
        from app.services.macro.prism_structural import load_config as _load_struct
        cfg = _load_struct()
        cap = (cfg.get("drivers") or {}).get(driver_code, {}).get("analog_cap")
        return float(cap) if cap is not None else None
    except Exception:
        return None


def _analog_defaults() -> dict:
    """Read the Phase-A analog-dampening defaults from the sensitivity
    YAML (analog_category_gate, analog_strong_requires_category)."""
    try:
        from app.services.macro.prism_structural import load_config as _load_struct
        return (_load_struct().get("defaults") or {})
    except Exception:
        return {}


def _analog_amplitude_for(deltas: dict, driver_code: str, is_absolute_pp: bool) -> float | None:
    """Return the analog's signed amplitude in the right units.

    For % drivers   : return amplitude_pct (relative % already).
    For absolute-pp : convert from relative % back to absolute pp using
                      baseline_value, so a +120% move on baseline 3.50%
                      becomes +4.20pp rather than +120.
    """
    amplitude_pct = deltas.get("amplitude_pct")
    if amplitude_pct is None:
        return None
    if not is_absolute_pp:
        return float(amplitude_pct)
    baseline = deltas.get("baseline_value")
    if baseline is None:
        return None
    try:
        return float(amplitude_pct) / 100.0 * float(baseline)
    except (TypeError, ValueError):
        return None


def score_driver(driver_code: str, cluster: dict) -> AnalogProjection:
    """Score one driver against the historic event library.

    Phase A dampening:
      • observed_pct per analog is capped at `analog_cap` (per-driver YAML)
        so a single Lehman / Russia-Ukraine event can't take the blend
        to ±100%.
      • Each analog's contribution is multiplied by a category gate so
        category-misaligned events fade out instead of dominating.
      • `n_strong` requires both overall sim >= 0.3 AND category_sim
        >= category_gate, so a war event doesn't count as "strong" for
        a regulatory cluster.
    """
    events = _load_events()
    if not events:
        return AnalogProjection(
            driver_code=driver_code, projected_pct=0.0,
            agreement="no_data", notes=["historic event library empty"],
        )

    is_abs_pp = _is_driver_absolute_pp(driver_code)
    cap = _analog_cap_for(driver_code)  # ±cap on observed_pct, or None
    defaults = _analog_defaults()
    cat_gate = float(defaults.get("analog_category_gate", 0.25))
    strong_needs_cat = bool(defaults.get("analog_strong_requires_category", True))

    # Score every event by similarity; keep those with macro_deltas for
    # this driver.
    scored: list[tuple[float, dict, dict]] = []  # (similarity, parts, event)
    for ev in events:
        deltas = (ev.get("macro_deltas") or {}).get(driver_code)
        if not isinstance(deltas, dict) or "amplitude_pct" not in deltas:
            continue
        sim = _compute_similarity(cluster, ev)
        scored.append((sim["total"], sim["parts"], ev))

    if not scored:
        return AnalogProjection(
            driver_code=driver_code, projected_pct=0.0,
            agreement="no_data",
            notes=[f"no historic events have macro_deltas for {driver_code}"],
        )

    # Top-N by similarity
    scored.sort(key=lambda t: t[0], reverse=True)
    top = scored[:_TOP_N]

    # n_strong — Phase A tightened: requires BOTH overall sim AND
    # category alignment. A regulatory cluster matching Russia-Ukraine
    # on entities + region but with cat_sim=0 should not be a "strong"
    # match.
    if strong_needs_cat:
        n_strong = sum(
            1 for s, parts, _ in top
            if s >= _STRONG_THRESHOLD and float(parts.get("category", 0.0)) >= cat_gate
        )
    else:
        n_strong = sum(1 for s, _, _ in top if s >= _STRONG_THRESHOLD)

    matches: list[AnalogMatch] = []
    sim_sum = sum(s for s, _, _ in top)
    blended = 0.0
    notes: list[str] = []
    for sim, parts, ev in top:
        raw = _analog_amplitude_for(
            ev["macro_deltas"][driver_code], driver_code, is_abs_pp,
        )
        if raw is None:
            continue

        # ── Phase A — cap individual observed amplitude.
        observed = raw
        if cap is not None and abs(observed) > cap:
            observed = math.copysign(cap, observed)
            notes.append(
                f"capped {ev.get('id','?')} observed from {raw:+.1f} → {observed:+.1f}"
            )

        # Similarity-weighted contribution …
        weight = sim / sim_sum if sim_sum > 0 else 0.0
        contrib = observed * weight

        # … then a category-alignment gate. cat_sim < gate fades the
        # analog out linearly so geopolitical events don't bleed into
        # regulatory clusters.
        cat_sim = float(parts.get("category", 0.0))
        cat_factor = 1.0 if cat_sim >= cat_gate else max(0.0, cat_sim / cat_gate)
        if cat_factor < 1.0:
            notes.append(
                f"category-gated {ev.get('id','?')} cat_sim={cat_sim:.2f} → factor {cat_factor:.2f}"
            )
        contrib *= cat_factor

        blended += contrib
        matches.append(AnalogMatch(
            event_id=ev.get("id", ""),
            name=ev.get("name", ""),
            similarity=sim,
            observed_pct=observed,
            contribution=contrib,
            sources=list(ev.get("sources") or []),
            notes=str(ev.get("notes", "")).strip().replace("\n", " ")[:200],
        ))

    # Agreement classifier: do the top analogs point the same way?
    signs = [1 if m.observed_pct > 0 else -1 if m.observed_pct < 0 else 0 for m in matches if abs(m.observed_pct) >= 1]
    if not signs:
        agreement = "weak"
    elif all(s == signs[0] for s in signs) and n_strong >= 2:
        agreement = "agree"
    elif len(set(signs)) > 1:
        agreement = "split"
    else:
        agreement = "weak"

    # If similarity is collectively weak (sum across top 3 < 0.3),
    # damp the blended projection toward zero to express low confidence.
    if sim_sum < 0.3:
        damping = sim_sum / 0.3
        blended *= damping

    return AnalogProjection(
        driver_code=driver_code,
        projected_pct=blended,
        analogs=matches,
        n_analogs_considered=len(scored),
        n_analogs_strong=n_strong,
        agreement=agreement,
        notes=notes,
    )


def score_all_drivers(
    cluster: dict,
    drivers: list[str] | tuple[str, ...],
) -> dict[str, AnalogProjection]:
    """Score every driver in `drivers` against the analog library."""
    return {code: score_driver(code, cluster) for code in drivers}
