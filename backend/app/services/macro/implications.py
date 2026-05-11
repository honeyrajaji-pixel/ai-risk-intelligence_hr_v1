"""Prism — cluster → macro driver implications.

Given a threat cluster (as produced by briefing_service._cluster_risks), infer
directional implications on the 4 external macro drivers that are user-shockable
for South Africa: brent_crude, gpr_index, usd_zar, global_reins_index.

Hybrid generation:
  1. Rule table lookup by cluster category (`cluster_macro_rules.yaml`).
     Only high-confidence categories are codified (climate, cyber); others
     fall through to the LLM so it can use the cluster's actual content.
  2. LLM fallback calls `call_llm_complex` with the cluster's title, entities,
     and constituent risk titles, and returns the same schema as the rules.

Output schema (per driver):
    {
      "direction": "up" | "down" | "neutral",
      "magnitude": "strong" | "moderate" | "weak" | None,  # None iff neutral
      "rationale": str,
    }

The generation is idempotent and cheap on the rule path; the LLM path is
cached by caller (we persist implications into the cluster dict so
briefing_service doesn't re-hit the LLM for the same cluster until the next
brief regeneration).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import structlog
import yaml

from app.agents.llm import call_llm_complex

logger = structlog.get_logger()

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

# The 4 external drivers we map clusters to, for the South Africa region.
# Must match `is_user_shockable: true` entries in macro_variables.yaml.
# DEPRECATED in favour of DRIVER_CODES_BY_VERTICAL — kept for any external
# callers that import this symbol directly (e.g. tests, LLM fallback path
# for the default insurance vertical).
SA_DRIVER_CODES: tuple[str, ...] = (
    "brent_crude",
    "gpr_index",
    "usd_zar",
    "global_reins_index",
)

# Per-vertical driver code lists.  The rule path and normalise step use
# these so that each vertical's output dict contains the right drivers.
DRIVER_CODES_BY_VERTICAL: dict[str, tuple[str, ...]] = {
    "insurance": (
        "brent_crude",
        "gpr_index",
        "usd_zar",
        "global_reins_index",
    ),
    "retail_banking": (
        "sarb_repo",
        "sa_house_price_index",
        "sa_unemployment",
        "usd_zar",
    ),
}


def _driver_codes_for(vertical: str) -> tuple[str, ...]:
    """Return the driver code list for *vertical*, defaulting to insurance."""
    return DRIVER_CODES_BY_VERTICAL.get(vertical, DRIVER_CODES_BY_VERTICAL["insurance"])


# Human-readable labels shown to the LLM in the fallback prompt. The exact
# codes are what we emit in the output — keep this in sync with the YAML.
_DRIVER_LABELS: dict[str, str] = {
    "brent_crude": "Brent crude oil price",
    "gpr_index": "Global Geopolitical Risk Index",
    "usd_zar": "USD/ZAR exchange rate (up = ZAR weaker)",
    "global_reins_index": "Global reinsurance rate-on-line",
    # Retail banking
    "sarb_repo": "SARB repo rate",
    "sa_house_price_index": "SA house price index",
    "sa_unemployment": "SA unemployment rate",
}

# SA is the only region we support today; the region config is data-driven
# so extending to other regions is additive.
SA_REGION_LABEL = "South Africa"

_RULES_PATH = (
    Path(__file__).resolve().parents[3]  # backend/
    / "data" / "seeds" / "cluster_macro_rules.yaml"
)

# ---------------------------------------------------------------------------
# Vertical dispatch constants
# ---------------------------------------------------------------------------

# Sub-keys that identify a two-level (category → vertical → drivers) rule block.
KNOWN_VERTICALS: frozenset[str] = frozenset({"insurance", "retail_banking"})

# Default vertical per cluster category. Categories not listed default to
# "insurance" (the original Prism vertical). When the YAML for a category is
# two-level we pick the sub-key from this map.
CATEGORY_TO_DOMAIN: dict[str, str] = {
    "credit": "retail_banking",
    "fraud": "retail_banking",
    "market": "insurance",
    "operational": "insurance",
    "model": "insurance",
    "regulatory": "insurance",
    "climate": "insurance",
    "cyber": "insurance",
}


def _infer_vertical_from_category(category: str) -> str:
    """Return the primary vertical for a given cluster category."""
    return CATEGORY_TO_DOMAIN.get(category.lower(), "insurance")


# ---------------------------------------------------------------------------
# Rules loader
# ---------------------------------------------------------------------------

@lru_cache(maxsize=1)
def _load_rules() -> dict[str, dict[str, dict[str, Any]]]:
    """Load the YAML rule table; cached for the process lifetime.

    Returns: {category: {driver_code: {direction, magnitude, rationale}}}.
    Missing rule file → empty rules (all categories fall through to LLM).
    """
    if not _RULES_PATH.exists():
        logger.warning("cluster_macro_rules_missing", path=str(_RULES_PATH))
        return {}
    try:
        data = yaml.safe_load(_RULES_PATH.read_text(encoding="utf-8")) or {}
    except Exception as exc:
        logger.error("cluster_macro_rules_parse_error", error=str(exc))
        return {}
    return data.get("rules", {}) or {}


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def cluster_is_sa_relevant(cluster: dict) -> bool:
    """True when the cluster's regions include South Africa.

    Prefers `all_regions` (full jurisdiction set) over `regions` (top-3
    display list). Top-3 can drop SA alphabetically when a cluster spans
    Africa / EU / Emerging Markets / Global / India and SA, which would
    otherwise silently exclude the cluster from Prism enrichment.
    """
    regions = cluster.get("all_regions") or cluster.get("regions") or []
    return SA_REGION_LABEL in regions


def generate_implications(
    cluster: dict,
    constituent_risks: list | None = None,
) -> dict[str, dict[str, Any]] | None:
    """Produce directional implications for a cluster.

    Returns a dict keyed by driver_code or None if the cluster isn't eligible
    (wrong region). Never raises — LLM failures fall through to a "neutral"
    stub so the UI can still render.
    """
    if not cluster_is_sa_relevant(cluster):
        return None

    category = (cluster.get("category") or "").lower()
    rules = _load_rules()

    if category in rules:
        cat_rules = rules[category]
        # Detect two-level form: any sub-key is a known vertical slug and its
        # value is a dict (driver entries for that vertical).
        is_two_level = isinstance(cat_rules, dict) and any(
            k in KNOWN_VERTICALS and isinstance(v, dict)
            for k, v in cat_rules.items()
        )
        if is_two_level:
            vertical = _infer_vertical_from_category(category)
            vrules = cat_rules.get(vertical) or cat_rules.get("insurance")
            if vrules:
                logger.info(
                    "cluster_implications_rule_hit",
                    cluster_title=cluster.get("title"),
                    category=category,
                    vertical=vertical,
                )
                return _normalise(vrules, vertical=vertical)
            # Vertical not found — fall through to LLM
        else:
            # Flat form (original behaviour for climate, cyber, etc.)
            logger.info(
                "cluster_implications_rule_hit",
                cluster_title=cluster.get("title"),
                category=category,
            )
            return _normalise(cat_rules, vertical="insurance")

    # Fallback: LLM reasons about the cluster content itself.
    vertical = _infer_vertical_from_category(category)
    logger.info(
        "cluster_implications_llm_fallback",
        cluster_title=cluster.get("title"),
        category=category,
        vertical=vertical,
    )
    try:
        return _llm_generate(cluster, constituent_risks or [], vertical=vertical)
    except Exception as exc:
        logger.error("cluster_implications_llm_error", error=str(exc))
        return _neutral_stub(
            "LLM unavailable; falling back to neutral directional outlook.",
            vertical=vertical,
        )


# ---------------------------------------------------------------------------
# LLM fallback
# ---------------------------------------------------------------------------

_PROMPT_TEMPLATE = """You are a macro risk analyst advising a South African insurer.

A threat cluster has been identified from risk signals:

  Title:     {title}
  Category:  {category}
  Severity:  {max_severity}/10
  Top entities: {entities}
  Affected regions: {regions}
  Constituent risk titles (up to 10):
{risk_titles}

Assess the directional impact of this cluster on FOUR external macro drivers
relevant to South Africa. For each driver, output a qualitative direction,
qualitative magnitude, and a concise rationale (max 20 words).

Drivers (use these EXACT codes as JSON keys):
  - brent_crude         : Brent crude oil price
  - gpr_index           : Global Geopolitical Risk Index
  - usd_zar             : USD/ZAR exchange rate  (direction "up" = ZAR weaker)
  - global_reins_index  : Global reinsurance rate-on-line

Direction values:  "up" | "down" | "neutral"
Magnitude values:  "strong" | "moderate" | "weak"
  — If direction is "neutral", magnitude MUST be null.

Return STRICT JSON only, matching this shape exactly:
{{
  "brent_crude":        {{"direction": "...", "magnitude": "..." | null, "rationale": "..."}},
  "gpr_index":          {{"direction": "...", "magnitude": "..." | null, "rationale": "..."}},
  "usd_zar":            {{"direction": "...", "magnitude": "..." | null, "rationale": "..."}},
  "global_reins_index": {{"direction": "...", "magnitude": "..." | null, "rationale": "..."}}
}}
"""


def _llm_generate(
    cluster: dict,
    constituent_risks: list,
    vertical: str = "insurance",
) -> dict[str, dict[str, Any]]:
    """Call the shared LLM client to infer directional implications."""
    driver_codes = _driver_codes_for(vertical)
    titles = [r.title for r in constituent_risks if getattr(r, "title", None)]
    titles = titles[:10]
    risk_titles_block = "\n".join(f"    - {t}" for t in titles) or "    (none)"

    prompt = _PROMPT_TEMPLATE.format(
        title=cluster.get("title", "Unknown"),
        category=cluster.get("category", "unknown"),
        max_severity=cluster.get("max_severity", "?"),
        entities=", ".join((cluster.get("entities") or [])[:8]) or "(none)",
        regions=", ".join(cluster.get("regions") or []) or "(none)",
        risk_titles=risk_titles_block,
    )

    raw = call_llm_complex(prompt, temperature=0.1, max_tokens=512)
    if not isinstance(raw, dict) or "error" in raw:
        logger.warning("cluster_implications_bad_llm_response", raw=str(raw)[:200])
        return _neutral_stub("LLM returned an invalid response.", vertical=vertical)

    # Coerce to our schema, filling missing drivers with neutral stubs.
    out: dict[str, dict[str, Any]] = {}
    for code in driver_codes:
        entry = raw.get(code)
        if not isinstance(entry, dict):
            out[code] = _neutral_entry("No directional signal inferred.")
            continue
        direction = str(entry.get("direction", "neutral")).lower()
        if direction not in {"up", "down", "neutral"}:
            direction = "neutral"
        magnitude = entry.get("magnitude")
        if direction == "neutral":
            magnitude = None
        elif str(magnitude).lower() not in {"strong", "moderate", "weak"}:
            magnitude = "weak"
        else:
            magnitude = str(magnitude).lower()
        rationale = str(entry.get("rationale", "")).strip()[:280]
        out[code] = {
            "direction": direction,
            "magnitude": magnitude,
            "rationale": rationale or "—",
        }
    return out


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _normalise(
    rule_block: dict[str, dict[str, Any]],
    vertical: str = "insurance",
) -> dict[str, dict[str, Any]]:
    """Ensure every driver code for *vertical* is present; fill gaps with neutral.

    The driver list is resolved from DRIVER_CODES_BY_VERTICAL so that retail
    banking clusters get sarb_repo / sa_house_price_index / sa_unemployment /
    usd_zar while insurance clusters keep the original four drivers.
    """
    driver_codes = _driver_codes_for(vertical)
    out: dict[str, dict[str, Any]] = {}
    for code in driver_codes:
        entry = rule_block.get(code)
        if isinstance(entry, dict):
            direction = str(entry.get("direction", "neutral")).lower()
            magnitude = entry.get("magnitude")
            if direction == "neutral":
                magnitude = None
            elif magnitude is not None:
                magnitude = str(magnitude).lower()
            out[code] = {
                "direction": direction,
                "magnitude": magnitude,
                "rationale": str(entry.get("rationale", "")).strip() or "—",
            }
        else:
            out[code] = _neutral_entry("No rule defined.")
    return out


def _neutral_entry(rationale: str) -> dict[str, Any]:
    return {"direction": "neutral", "magnitude": None, "rationale": rationale}


def _neutral_stub(reason: str, vertical: str = "insurance") -> dict[str, dict[str, Any]]:
    return {code: _neutral_entry(reason) for code in _driver_codes_for(vertical)}
