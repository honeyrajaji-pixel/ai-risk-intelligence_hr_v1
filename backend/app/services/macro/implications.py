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
    # Retail banking T1 shockables: 6 codes. gpr_index is included because
    # EM risk-off via geopolitical shocks transmits to ZAR, term premia and
    # consumer-credit cost. CPI added in Phase 8 — directly drives the
    # affordability story and the SARB reaction function (Taylor rule).
    "retail_banking": (
        "sarb_repo",
        "sa_house_price_index",
        "sa_unemployment",
        "sa_cpi_yoy",
        "usd_zar",
        "gpr_index",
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
    "usd_zar": "USD/ZAR exchange rate",
    "global_reins_index": "Global reinsurance rate-on-line",
    # Retail banking
    "sarb_repo": "SARB repo rate",
    "sa_house_price_index": "SA house price index",
    "sa_unemployment": "SA unemployment rate",
    "sa_cpi_yoy": "SA CPI year-on-year",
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
    vertical_override: str | None = None,
) -> dict[str, dict[str, Any]] | None:
    """Produce directional implications for a cluster.

    Returns a dict keyed by driver_code or None if the cluster isn't eligible
    (wrong region). Never raises — LLM failures fall through to a "neutral"
    stub so the UI can still render.

    When `vertical_override` is provided, the function returns drivers for
    that specific vertical (insurance or retail_banking) regardless of the
    cluster's category. Used by briefing_service to compute BOTH verticals'
    blocks per cluster so the UI can switch between Insurance / Credit Risk
    without losing context.
    """
    if not cluster_is_sa_relevant(cluster):
        return None

    category = (cluster.get("category") or "").lower()
    rules = _load_rules()

    # The vertical we'll RETURN drivers for. If override is set, use it
    # directly; otherwise fall back to the cluster's category-natural one.
    requested_vertical = vertical_override or _infer_vertical_from_category(category)

    if category in rules:
        cat_rules = rules[category]
        # Detect two-level form: any sub-key is a known vertical slug and its
        # value is a dict (driver entries for that vertical).
        is_two_level = isinstance(cat_rules, dict) and any(
            k in KNOWN_VERTICALS and isinstance(v, dict)
            for k, v in cat_rules.items()
        )
        if is_two_level:
            vrules = cat_rules.get(requested_vertical)
            if vrules:
                logger.info(
                    "cluster_implications_rule_hit",
                    cluster_title=cluster.get("title"),
                    category=category,
                    vertical=requested_vertical,
                )
                return _normalise(vrules, vertical=requested_vertical)
            # Requested vertical not in the two-level block → fall through to LLM
        else:
            # Flat-form rules describe a single vertical's view. Use them only
            # if the requested vertical matches the category's natural one;
            # otherwise we'd be presenting (e.g.) insurance climate rules as
            # if they were retail rules, which is wrong. Fall through to LLM
            # so the model reasons for the requested vertical specifically.
            implicit_vertical = _infer_vertical_from_category(category)
            if requested_vertical == implicit_vertical:
                logger.info(
                    "cluster_implications_rule_hit",
                    cluster_title=cluster.get("title"),
                    category=category,
                    vertical=implicit_vertical,
                )
                return _normalise(cat_rules, vertical=implicit_vertical)

    # Fallback: LLM reasons about the cluster content itself for the
    # requested vertical specifically (per-vertical persona + driver list).
    logger.info(
        "cluster_implications_llm_fallback",
        cluster_title=cluster.get("title"),
        category=category,
        vertical=requested_vertical,
    )
    try:
        return _llm_generate(
            cluster, constituent_risks or [], vertical=requested_vertical
        )
    except Exception as exc:
        logger.error("cluster_implications_llm_error", error=str(exc))
        return _neutral_stub(
            "LLM unavailable; falling back to neutral directional outlook.",
            vertical=requested_vertical,
        )


# ---------------------------------------------------------------------------
# LLM fallback
# ---------------------------------------------------------------------------

# Vertical-specific framing — who is the prompt advising? Each vertical's
# analyst frames the question differently and reasons about a different
# slice of the SA macro state.
_PROMPT_PERSONA: dict[str, str] = {
    "insurance": (
        "a South African insurer (ABSA Insurance). Focus on claims-cost "
        "channels, reinsurance pricing, life-book asset/liability valuation, "
        "and policyholder-lapse dynamics."
    ),
    "retail_banking": (
        "a South African retail bank (ABSA Group consumer-credit book). "
        "Focus on mortgage / vehicle / unsecured / card NPL, arrears, IFRS-9 "
        "ECL, capital consumption and consumer-credit demand."
    ),
}

# Extra direction-interpretation hints for codes whose semantics aren't
# self-evident from the label.
_DIRECTION_HINTS: dict[str, str] = {
    "usd_zar": "up = ZAR weaker",
    "sarb_repo": "up = SARB raises repo (tightening)",
    "sa_unemployment": "up = unemployment rises",
    "sa_cpi_yoy": "up = inflation rises (additive pp)",
    "sa_house_price_index": "up = HPI rises",
}


def _build_prompt(vertical: str) -> str:
    """Build an LLM prompt asking about *vertical*'s drivers."""
    driver_codes = _driver_codes_for(vertical)
    persona = _PROMPT_PERSONA.get(vertical, _PROMPT_PERSONA["insurance"])

    # Driver bullet list — pad codes for visual alignment in the prompt
    code_w = max(len(c) for c in driver_codes)
    bullets: list[str] = []
    for code in driver_codes:
        label = _DRIVER_LABELS.get(code, code)
        hint = _DIRECTION_HINTS.get(code)
        line = f"  - {code:<{code_w}}  : {label}"
        if hint:
            line += f"  ({hint})"
        bullets.append(line)
    driver_block = "\n".join(bullets)

    # JSON schema lines (escaped braces for the eventual .format() call)
    schema_lines = []
    for code in driver_codes:
        schema_lines.append(
            f'  "{code}": {{{{"direction": "...", "magnitude": "..." | null, "rationale": "..."}}}}'
        )
    schema_block = ",\n".join(schema_lines)

    return (
        f"You are a macro risk analyst advising {persona}\n"
        "\n"
        "A threat cluster has been identified from risk signals:\n"
        "\n"
        "  Title:     {title}\n"
        "  Category:  {category}\n"
        "  Severity:  {max_severity}/10\n"
        "  Top entities: {entities}\n"
        "  Affected regions: {regions}\n"
        "  Constituent risk titles (up to 10):\n"
        "{risk_titles}\n"
        "\n"
        f"Assess the directional impact of this cluster on {len(driver_codes)} "
        "external macro drivers relevant to South Africa. For each driver, "
        "output a qualitative direction, qualitative magnitude, and a concise "
        "rationale (max 20 words).\n"
        "\n"
        "Drivers (use these EXACT codes as JSON keys):\n"
        f"{driver_block}\n"
        "\n"
        'Direction values:  "up" | "down" | "neutral"\n'
        'Magnitude values:  "strong" | "moderate" | "weak"\n'
        '  — If direction is "neutral", magnitude MUST be null.\n'
        "\n"
        "Return STRICT JSON only, matching this shape exactly:\n"
        "{{\n"
        f"{schema_block}\n"
        "}}\n"
    )


@lru_cache(maxsize=4)
def _prompt_for(vertical: str) -> str:
    """Cached per-vertical prompt template (driver lists are stable)."""
    return _build_prompt(vertical)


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

    prompt = _prompt_for(vertical).format(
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


# ---------------------------------------------------------------------------
# Phase 2 — Quantitative enrichment (structural + analog + blend + confidence)
# ---------------------------------------------------------------------------


def _classify_confidence(
    structural_pct: float | None,
    analog_proj,
    cluster: dict,
) -> dict[str, Any]:
    """Score 0-100 + green/amber/red chip + reasoning.

    Inputs:
      structural_pct  : the structural layer's projection (or None if unavailable)
      analog_proj     : the AnalogProjection (carries n_analogs_strong, agreement)
      cluster         : the cluster dict (carries fit_scores, rubric_breakdown)

    Logic:
      base = 50
      +20 if analog agreement = 'agree' (with 2+ strong analogs)
      -10 if analog agreement = 'split'
      -10 if analog n_strong < 2
      +10 if structural and analog have same sign
      -15 if structural and analog have OPPOSITE sign (layers disagree)
      +10 if cluster has high-fit members (median fit ≥ 0.5)
      -10 if cluster is mostly weak-fit (median fit < 0.25)
      -10 if cluster has < 3 rubric components
      clamped to [0, 100]; mapped to chip color.
    """
    score = 50
    notes: list[str] = []

    # Analog agreement
    n_strong = getattr(analog_proj, "n_analogs_strong", 0)
    agreement = getattr(analog_proj, "agreement", "weak")
    if agreement == "agree" and n_strong >= 2:
        score += 20
        notes.append(f"{n_strong} strong analogs agree on direction")
    elif agreement == "split":
        score -= 10
        notes.append("strong analogs disagree on direction")
    if n_strong < 2:
        score -= 10
        notes.append(f"only {n_strong} strong analog match(es)")

    # Layer agreement
    analog_pct = getattr(analog_proj, "projected_pct", 0.0)
    if structural_pct is not None and abs(structural_pct) > 0.5 and abs(analog_pct) > 0.5:
        if (structural_pct > 0) == (analog_pct > 0):
            score += 10
            notes.append("structural and analog layers agree on direction")
        else:
            score -= 15
            notes.append("structural and analog layers DISAGREE on direction")

    # Cluster cohesion
    fit_scores = cluster.get("fit_scores") or {}
    fit_vals = list(fit_scores.values())
    if fit_vals:
        median_fit = sorted(fit_vals)[len(fit_vals) // 2]
        if median_fit >= 0.5:
            score += 10
            notes.append(f"cluster is cohesive (median fit {median_fit:.2f})")
        elif median_fit < 0.25:
            score -= 10
            notes.append(f"cluster is loose (median fit {median_fit:.2f})")

    # Rubric coverage
    rubric = cluster.get("rubric_breakdown") or {}
    rubric_factors = [k for k in rubric.keys() if k != "_summary"]
    if len(rubric_factors) < 3:
        score -= 10
        notes.append(f"only {len(rubric_factors)} rubric factor(s) available")

    score = max(0, min(100, score))
    if score >= 70:
        chip = "green"
    elif score >= 40:
        chip = "amber"
    else:
        chip = "red"
    return {"score": score, "chip": chip, "reasoning": notes}


def _blend(
    structural_pct: float | None,
    analog_pct: float,
    alpha: float = 0.5,
) -> float:
    """Blend structural (1-alpha weight is analog, alpha weight is structural).

    When structural is unavailable, fall back to pure analog.
    """
    if structural_pct is None:
        return analog_pct
    return alpha * structural_pct + (1.0 - alpha) * analog_pct


# Direction conventions used to translate a "rising / falling" projection
# into harm/benefit language for the narrative prompt. Mirrors the FE
# MACRO_DIRECTION_MAP so the LLM gets the same semantics the panel renders.
_MACRO_DIRECTION_MAP: dict[str, str] = {
    "gpr_index": "higher_is_worse",
    "brent_crude": "higher_is_worse",
    "usd_zar": "higher_is_worse",
    "global_reins_index": "higher_is_worse",
    "sarb_repo": "higher_is_worse",
    "sa_unemployment": "higher_is_worse",
    "sa_cpi_yoy": "higher_is_worse",
    "sa_10y_bond_yield": "higher_is_worse",
    "sa_fuel_pump_price": "higher_is_worse",
    "sa_house_price_index": "higher_is_better",
    "jse_allshare": "higher_is_better",
    "jse_insurance": "higher_is_better",
}


def _llm_narrative(
    cluster: dict,
    driver_code: str,
    direction: str,
    blended_pct: float,
    is_absolute_pp: bool,
    top_structural,
    top_analogs: list,
    structural_pct: float | None = None,
    analog_pct: float | None = None,
) -> str:
    """Generate a 1-2 sentence plain-English narrative for one driver.

    The prompt is engineered to:
      1. Surface the harm/benefit framing (rising unemployment is bad,
         falling house prices is bad) rather than always treating
         "going up" as the negative case.
      2. Make the LLM acknowledge when structural and analog layers
         disagree (different signs) rather than confabulating a story
         that fits the blended number.
      3. Make the LLM hedge when only analog evidence exists (no
         structural layer fired), since a single historic match is
         not a causal mechanism.

    Falls back to an empty string on any LLM failure — callers should
    treat the field as optional. Cost: ~$0.0003 per driver call.
    """
    try:
        from app.agents.llm import call_llm_complex
    except Exception:
        return ""

    unit = "pp" if is_absolute_pp else "%"
    top_struct_lines = "\n".join(
        f"      - {c.label}: {c.contribution:+.3f}"
        for c in (top_structural or [])[:3]
    )
    top_analog_lines = "\n".join(
        f"      - {a.name} (sim {a.similarity:.2f}, observed {a.observed_pct:+.1f}{unit})"
        for a in (top_analogs or [])[:3]
    )

    # Build evidence-quality flags so the prompt can demand appropriate
    # hedging when the two layers disagree or when one is missing.
    has_structural = structural_pct is not None and abs(structural_pct) >= 0.01
    has_analog = analog_pct is not None and abs(analog_pct) >= 0.01
    layers_disagree = (
        has_structural
        and has_analog
        and structural_pct is not None
        and analog_pct is not None
        and (structural_pct > 0) != (analog_pct > 0)
    )
    only_analog = has_analog and not has_structural

    evidence_note = ""
    if layers_disagree:
        evidence_note = (
            "\nIMPORTANT — Structural and analog evidence DISAGREE on direction "
            f"(structural {structural_pct:+.2f}{unit} vs analog {analog_pct:+.2f}{unit}). "
            "Acknowledge this tension in the narrative. Do NOT pick one side "
            "and invent a causal story for it — explain that the blend reflects "
            "competing forces and the projection is low-confidence.\n"
        )
    elif only_analog:
        evidence_note = (
            "\nIMPORTANT — Only the analog (historic-event) layer fired; there is "
            "NO structural reasoning supporting this projection. The number is an "
            "empirical echo of one or two past episodes, not a first-principles "
            "forecast. Phrase the narrative as 'historically, this kind of cluster "
            "saw X, but causation is not modelled here' — do not confabulate a "
            "textbook causal explanation that contradicts what the cluster is about.\n"
        )

    # Harm/benefit framing — translates "up/down" into "rises/falls"
    # plus whether that move is favourable or harmful for the book.
    # Phase D: the harm/benefit label is for the financial institution's
    # balance sheet ("the book"), NOT for the macro environment or
    # consumers. A rising house price is favourable for a bank's
    # mortgage collateral even if it worsens consumer affordability.
    # The prompt now teaches the LLM this distinction explicitly so it
    # doesn't write self-contradictory narratives like "rising house
    # prices is favourable for the book amidst an affordability crisis".
    dir_conv = _MACRO_DIRECTION_MAP.get(driver_code, "higher_is_worse")
    move_verb = "rises" if blended_pct > 0 else "falls"
    is_harmful = (
        (dir_conv == "higher_is_worse" and blended_pct > 0)
        or (dir_conv == "higher_is_better" and blended_pct < 0)
    )
    harm_label = "harmful for the bank's book" if is_harmful else "favourable for the bank's book"
    direction_hint = (
        f"For this driver, the bank's book convention is "
        f"higher = {'worse' if dir_conv == 'higher_is_worse' else 'better'}. "
        f"A {blended_pct:+.2f}{unit} move means the level {move_verb}, which is {harm_label}."
    )

    # Cluster context block — gives the LLM enough about WHY this
    # cluster exists so the narrative can reference the actual driving
    # forces rather than the generic direction convention. Without
    # this, the LLM tended to repeat the cluster title verbatim and
    # bolt on a textbook causal claim.
    cluster_theme = cluster.get("theme_title") or cluster.get("title", "")
    cluster_desc = (cluster.get("description") or "").strip()
    cluster_entities = ", ".join((cluster.get("entities") or [])[:6]) or "(none)"
    cluster_regions = ", ".join((cluster.get("regions") or cluster.get("all_regions") or [])[:4]) or "(none)"
    cluster_block = (
        f"Cluster theme: {cluster_theme}\n"
        f"Cluster category: {cluster.get('category','unknown')}\n"
        f"Cluster description: {cluster_desc[:400] or '(none)'}\n"
        f"Cluster entities: {cluster_entities}\n"
        f"Cluster regions: {cluster_regions}\n"
    )

    prompt = (
        "You write a one-line narrative for a CRO dashboard explaining why\n"
        f"the macro driver \"{driver_code}\" is projected to move {blended_pct:+.2f}{unit} "
        f"over the next 3 months for the cluster below.\n\n"
        f"{cluster_block}\n"
        f"Direction convention: {direction_hint}\n"
        f"Top structural contributors:\n{top_struct_lines or '      (none — structural layer did not fire)'}\n"
        f"Top historic analogs:\n{top_analog_lines or '      (none)'}\n"
        f"{evidence_note}\n"
        "Hard rules:\n"
        "  1. Do NOT invent numbers, sources, or events not in the inputs.\n"
        "  2. Do NOT propose a causal mechanism that contradicts the\n"
        "     structural contributors. If the structural layer is silent,\n"
        "     hedge with 'historically' / 'analog suggests' framing.\n"
        "  3. The harm/benefit framing is for the BANK's BOOK, not for\n"
        "     society or consumers. Rising house prices can be favourable\n"
        "     for a mortgage book even if they reflect an affordability\n"
        "     crisis — phrase carefully so the narrative is not\n"
        "     self-contradictory. If the move is favourable-for-book but\n"
        "     the cluster's theme is a societal/consumer downside, name\n"
        "     that tension instead of glossing over it.\n"
        "  4. Reference SPECIFIC drivers from the cluster description or\n"
        "     entities — not generic 'market conditions' filler. The point\n"
        "     of the narrative is to connect the projection to THIS\n"
        "     cluster, not to write a textbook sentence.\n"
        "  5. 1–2 sentences, plain prose, no markdown, no bullets, no\n"
        "     hedging boilerplate like 'this could potentially indicate'.\n\n"
        "Return a JSON object with one field: \"narrative\"."
    )
    try:
        parsed = call_llm_complex(prompt)
        if isinstance(parsed, dict) and "narrative" in parsed:
            text = str(parsed["narrative"]).strip()
            if 20 <= len(text) <= 500:
                return text
    except Exception:
        pass
    return ""


def enrich_implications_with_quant_layers(
    implications: dict[str, dict[str, Any]],
    cluster: dict,
    *,
    alpha: float = 0.5,
    include_narrative: bool = True,
) -> dict[str, dict[str, Any]]:
    """In-place augment the legacy `implications` dict with structural,
    analog, human-view, bucket, blend, and confidence breakdowns. The
    legacy direction / magnitude / rationale fields are preserved for
    back-compat.

    Phase 7 — the per-driver `Final` projection now follows the
    bucket-aware combine:
        Final = w_S × S + w_A × A + w_H × H_eff
    where (w_S, w_A, w_H) come from the agreement bucket. When no
    human view is loaded for the driver, the equation degenerates to
    the original α=0.5 blend with no chip change.

    Returns the same dict for chaining.
    """
    # Local imports keep startup time down for callers that never use
    # quant enrichment (e.g. unit tests).
    from app.services.macro.prism_structural import score_driver as struct_score
    from app.services.macro.prism_analogs import score_driver as analog_score
    from app.services.macro.prism_buckets import compute_bucket, min_chip
    from app.services.macro.human_views import load_human_view

    for code, entry in implications.items():
        if not isinstance(entry, dict):
            continue
        try:
            sp = struct_score(code, cluster)
            ap = analog_score(code, cluster)
        except Exception as exc:
            logger.warning(
                "prism_quant_enrich_failed",
                driver=code, error=str(exc),
            )
            continue

        structural_pct = sp.projected_pct if sp is not None else None
        analog_pct = ap.projected_pct
        is_abs_pp = bool(sp.is_absolute_pp) if sp is not None else False

        # ── Human-view layer (Phase 7) ──────────────────────────────
        hv = load_human_view(code)

        # ── Agreement bucket (Phase 7) ──────────────────────────────
        bucket_result = compute_bucket(
            structural_pct=structural_pct,
            analog_pct=analog_pct,
            human_view=hv,
            is_absolute_pp=is_abs_pp,
        )

        # ── Evidence-based confidence chip (existing logic) ────────
        evidence_conf = _classify_confidence(structural_pct, ap, cluster)
        evidence_chip = evidence_conf.get("chip", "amber")

        # ── Bucket 1 → no auto-score, send to review ───────────────
        if bucket_result.needs_review:
            entry["projected_pct"] = None
            entry["needs_review"] = True
            entry["is_absolute_pp"] = is_abs_pp
            entry["bucket"] = bucket_result.to_dict()
            entry["human_view"] = hv.to_dict() if hv is not None else None
            entry["structural"] = sp.to_dict() if sp is not None else None
            entry["analog"] = ap.to_dict()
            entry["blend"] = None
            # When sending to review we still emit a chip, but use the
            # bucket's "red" so the FE renders the right colour.
            entry["confidence"] = {
                "score": 0,
                "chip": "red",
                "reasoning": (bucket_result.reasoning or [])
                + (evidence_conf.get("reasoning") or []),
            }
            # No narrative when the system isn't claiming a number.
            entry["narrative"] = ""
            continue

        # ── Bucket-aware combine ───────────────────────────────────
        w_s, w_a, w_h = bucket_result.w_s, bucket_result.w_a, bucket_result.w_h
        # Treat un-fired layers as 0 in the combine — their weight has
        # already been redistributed inside compute_bucket().
        s_contrib = (structural_pct or 0.0) * w_s if bucket_result.fired_s else 0.0
        a_contrib = (analog_pct or 0.0) * w_a if bucket_result.fired_a else 0.0
        h_eff = hv.effective_h if hv is not None else 0.0
        h_contrib = h_eff * w_h if bucket_result.fired_h else 0.0
        blended_pct = s_contrib + a_contrib + h_contrib

        # Direction override — same gate as before, but driven by the
        # bucket-blended number.
        has_evidence = (
            (sp is not None and len(sp.contributions) >= 2)
            or ap.n_analogs_strong >= 1
            or abs(analog_pct) >= 0.1
            or (hv is not None)
        )
        if has_evidence and abs(blended_pct) >= 0.05:
            blended_direction = "up" if blended_pct > 0 else "down"
            entry["direction"] = blended_direction
            mag = abs(blended_pct)
            entry["magnitude"] = (
                "weak" if mag < 1.0 else "moderate" if mag < 5.0 else "strong"
            )

        # ── Attach all the layers and their breakdown ──────────────
        entry["projected_pct"] = round(blended_pct, 2)
        entry["needs_review"] = False
        entry["is_absolute_pp"] = is_abs_pp
        entry["blend"] = {
            "alpha_structural": alpha,  # legacy field for back-compat
            "structural_pct": round(structural_pct, 2) if structural_pct is not None else None,
            "analog_pct": round(analog_pct, 2),
            "human_pct": round(h_eff, 2) if hv is not None else None,
            "blended_pct": round(blended_pct, 2),
            "weights": {
                "w_s": round(w_s, 3),
                "w_a": round(w_a, 3),
                "w_h": round(w_h, 3),
            },
        }
        entry["structural"] = sp.to_dict() if sp is not None else None
        entry["analog"] = ap.to_dict()
        entry["bucket"] = bucket_result.to_dict()
        entry["human_view"] = hv.to_dict() if hv is not None else None

        # ── Final chip — min(bucket_chip, evidence_chip) ───────────
        if hv is None:
            final_chip = evidence_chip
            final_reasoning = list(evidence_conf.get("reasoning") or [])
        else:
            final_chip = min_chip(bucket_result.chip, evidence_chip)
            final_reasoning = (
                list(bucket_result.reasoning or [])
                + list(evidence_conf.get("reasoning") or [])
            )
            if final_chip != bucket_result.chip:
                final_reasoning.append(
                    f"chip downgraded from bucket {bucket_result.bucket} ({bucket_result.chip}) "
                    f"to {final_chip} due to weak evidence quality"
                )
        entry["confidence"] = {
            "score": evidence_conf.get("score", 0),
            "chip": final_chip,
            "reasoning": final_reasoning,
        }

        if include_narrative:
            entry["narrative"] = _llm_narrative(
                cluster=cluster,
                driver_code=code,
                direction=entry.get("direction", "neutral"),
                blended_pct=blended_pct,
                is_absolute_pp=is_abs_pp,
                top_structural=sp.contributions if sp is not None else [],
                top_analogs=ap.analogs,
                structural_pct=structural_pct,
                analog_pct=analog_pct,
            )

    return implications
