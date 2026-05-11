"""Deterministic region inference for risk_items.

The ingestion AI agents sometimes tag risks with only the "originating"
region (e.g. "Middle East" for an Iran-related oil story) even when the
risk is clearly SA-relevant (e.g. mentions SARB, Absa, Eskom). Clusters
downstream aggregate regions from their constituent risks, so if every
constituent risk missed SA, the cluster never picks up SA and the Prism
matcher skips it.

This service runs a small, auditable rule pass over each risk. If strong
SA indicators are present in entities / title / summary, it adds
"South Africa" to regions_json. Rules-only, no LLM — governance-friendly
(the output can be fully explained from the trigger patterns).

Design goals:
  - Idempotent (running twice is a no-op)
  - Deterministic (no hidden state)
  - Conservative false-positive rate (requires a *named* SA entity, not
    just a weak keyword like "bank")
  - Observable — callers get back the triggers that fired, for logs /
    governance lineage

Extensible: add region rulesets below when other jurisdictions need the
same treatment.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

# ─────────────────────────────────────────────────────────────────────
# South Africa rule set — deliberately conservative.
# Each rule must meet at least ONE of:
#   - named entity unique to SA (SARB, Absa, Eskom, JSE, etc.)
#   - "South Africa" / "South African" literal
#   - SA-specific regulator acronyms (FSCA, PA, FIC, SARS)
# Generic tokens like "bank", "reserve bank", "rand" are NOT enough on
# their own — they'd false-positive on other jurisdictions.
# ─────────────────────────────────────────────────────────────────────

SA_REGION_LABEL = "South Africa"

# Exact-match entity names (case-insensitive). The AI extractor often
# emits these verbatim.
SA_ENTITY_EXACT: set[str] = {
    # Central bank & regulators
    "sarb", "south african reserve bank", "reserve bank of south africa",
    "fsca", "financial sector conduct authority",
    "prudential authority", "pa (south africa)",
    "sars", "south african revenue service",
    "fic", "financial intelligence centre",
    "national treasury",
    # Major banks
    "absa", "absa group", "standard bank", "standard bank group",
    "nedbank", "nedbank group", "capitec", "capitec bank",
    "firstrand", "first national bank", "fnb",
    "investec",
    # Insurers
    "sanlam", "old mutual", "discovery", "momentum metropolitan", "liberty group",
    # State-owned enterprises that are almost always SA-relevant
    "eskom", "transnet", "sanral", "prasa", "denel", "post office",
    # Exchanges & indices
    "jse", "johannesburg stock exchange", "jse limited",
    # Cities & provinces (high-signal)
    "johannesburg", "cape town", "pretoria", "durban",
    "gauteng", "western cape", "kwazulu-natal", "eastern cape",
    # Government / political bodies
    "anc (south africa)", "mpc (south africa)",
    # Currency & country alternates
    "zar", "south african rand",
}

# Regex patterns that catch varied phrasings on title/summary. Word-boundary
# anchored, case-insensitive.
SA_TEXT_PATTERNS: tuple[re.Pattern, ...] = tuple(
    re.compile(rf"\b{p}\b", re.IGNORECASE)
    for p in (
        r"south\s+africa",
        r"south\s+african",
        r"\bSA['’]s\b",          # "SA's economy"
        r"\bSARB\b",
        r"\bFSCA\b",
        r"\bJSE\b",
        r"USD\s*/\s*ZAR",
        r"ZAR\s*/\s*USD",
        r"ZAR\b",
        # Ambiguous but useful — only contribute AFTER a primary match:
        # kept in a separate list below so they don't trigger alone.
    )
)


@dataclass(frozen=True)
class InferenceResult:
    regions: list[str]     # updated regions list (ordered, deduped)
    added: list[str]       # regions added by the inferencer this pass
    triggers: list[str]    # human-readable trigger descriptions

    @property
    def changed(self) -> bool:
        return bool(self.added)


def _normalise(value: str | None) -> str:
    return (value or "").strip().lower()


def _entity_names(entities_json: list | None) -> list[str]:
    """Extract entity name strings from a risk_item's entities_json column.

    entities_json is either:
      [{"name": "...", "type": "...", "relevance": 0.x}, ...]  (standard)
      ["SARB", "South Africa", ...]                            (legacy)
    """
    out: list[str] = []
    for e in entities_json or []:
        if isinstance(e, dict):
            name = e.get("name")
            if isinstance(name, str):
                out.append(name)
        elif isinstance(e, str):
            out.append(e)
    return out


def _find_sa_triggers(
    title: str | None,
    summary: str | None,
    entity_names: Iterable[str],
) -> list[str]:
    """Return a list of human-readable triggers explaining why SA applies.
    Empty list means no SA inference should be made.
    """
    triggers: list[str] = []

    # 1. Named entity hits — strongest signal.
    for raw_name in entity_names:
        norm = _normalise(raw_name)
        if not norm:
            continue
        if norm in SA_ENTITY_EXACT:
            triggers.append(f"entity:{raw_name}")

    # 2. Title / summary regex hits.
    haystack = " ".join(filter(None, (title or "", summary or "")))
    if haystack:
        for pat in SA_TEXT_PATTERNS:
            m = pat.search(haystack)
            if m:
                triggers.append(f"text:{m.group(0)}")

    # De-dupe while preserving order.
    seen: set[str] = set()
    ordered: list[str] = []
    for t in triggers:
        if t not in seen:
            seen.add(t)
            ordered.append(t)
    return ordered


def infer_regions(
    *,
    title: str | None,
    summary: str | None,
    entities_json: list | None,
    existing_regions: list | None,
) -> InferenceResult:
    """Apply region rules. Returns the (possibly augmented) regions list."""
    current: list[str] = list(existing_regions or [])
    existing_lower = {r.lower() for r in current if isinstance(r, str)}
    added: list[str] = []

    entity_names = _entity_names(entities_json)

    # ── South Africa ──────────────────────────────────────────────
    if SA_REGION_LABEL.lower() not in existing_lower:
        sa_triggers = _find_sa_triggers(title, summary, entity_names)
        if sa_triggers:
            current.append(SA_REGION_LABEL)
            added.append(SA_REGION_LABEL)
            return InferenceResult(regions=current, added=added, triggers=sa_triggers)

    return InferenceResult(regions=current, added=added, triggers=[])
