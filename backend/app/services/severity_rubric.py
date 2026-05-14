"""Transparent 6-factor severity rubric for risk items.

Goal: replace the single-shot LLM `score_severity` call with a structured
breakdown that a CRO can audit. Each component contributes a 1-10 score
weighted by a fixed coefficient; a freshness adjustment nudges the final.
The breakdown is persisted on `risk_items.severity_breakdown_json` and
every analyst-driven change is logged in `severity_audit_log`.

Component sources:
    'lookup' — deterministic table lookup (no LLM)
    'formula' — closed-form arithmetic
    'rule' — rule-based with deterministic data; LLM may refine on miss
    'llm' — model judgment required (only factor #6 today)
    'override' — analyst overrode the auto-computed value

Compose:
    final = round(sum(component.score * component.weight) + freshness_adj)
            clamped to [1, 10]
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping, Sequence

# ---------------------------------------------------------------------------
# Weights — fixed and deliberately visible. If these drift, the band cutoffs
# below drift with them. Sum must equal 1.00.
#
# v2 (Phase 7) adds `language_intensity` — counts emphatic / direct-impact
# phrases in the source text. It is independent of `sentiment` (polarity);
# a calm but factually severe article scores low here, while an emphatic
# article scores high regardless of sentiment sign. The other six weights
# were trimmed proportionally to make room. Old severity_breakdown_json
# rows without the new factor are still readable — see `compose()`.
# ---------------------------------------------------------------------------
WEIGHTS: Mapping[str, float] = {
    "category": 0.18,
    "entities": 0.13,
    "sentiment": 0.17,
    "source": 0.13,
    "geo": 0.13,
    "time": 0.14,
    "language_intensity": 0.12,
}
assert abs(sum(WEIGHTS.values()) - 1.0) < 1e-6, "rubric weights must sum to 1"

RUBRIC_VERSION = "rubric-v2"


# ---------------------------------------------------------------------------
# #1 Category — vertical-aware lookup. The category that's existential to one
# vertical is incidental to another (credit is core for retail; second-order
# for insurance via asset spreads). Default vertical is insurance for back-
# compat with pre-Phase-5 callers.
# ---------------------------------------------------------------------------
_CATEGORY_TABLE: Mapping[str, Mapping[str, int]] = {
    "insurance": {
        "cyber": 10, "regulatory": 10, "fraud": 8, "credit": 7,
        "climate": 10, "market": 8, "operational": 7, "model": 6,
    },
    "retail_banking": {
        "cyber": 10, "regulatory": 10, "fraud": 10, "credit": 10,
        "climate": 6, "market": 7, "operational": 7, "model": 6,
    },
}


# Phase C refinement — Product-aware sub-category adjustment for retail.
# Within a given (vertical, category) cell, the Product the article targets
# can shift the score by ±1. Reasoning (per the user's relationships):
#   * home_loan = balance-sheet-heaviest book → keep full default
#   * vehicle   = shorter-duration, recoverable collateral → -1
#   * personal_loan = unsecured larger ticket → keep default
#   * credit_card = unsecured small ticket per account → -2 for credit cat,
#                   but +0 for fraud cat (card fraud is direct)
# Only applied to retail_banking; insurance ignores product sub-categories.
_RETAIL_PRODUCT_ADJUSTMENT: Mapping[str, Mapping[str, int]] = {
    # category → product → delta
    "credit": {
        "home_loan": 0,
        "vehicle": -1,
        "personal_loan": 0,
        "credit_card": -2,
        "od": -2,
    },
    "fraud": {
        # Card fraud is the worst hit; mortgage fraud rarer but high-ticket.
        "credit_card": 0,
        "home_loan": 0,
        "personal_loan": -1,
        "vehicle": -2,
    },
    "operational": {
        # OPS hits to digital channels (cards/PL) tend to be loudest.
        "credit_card": 0,
        "personal_loan": -1,
        "home_loan": -1,
        "vehicle": -2,
    },
}

# Common subcategory aliases mapping to canonical Product slugs
_SUBCATEGORY_TO_PRODUCT: Mapping[str, str] = {
    "vehicle": "vehicle", "auto": "vehicle", "vaf": "vehicle",
    "mortgage": "home_loan", "home_loan": "home_loan", "home loan": "home_loan",
    "card": "credit_card", "credit_card": "credit_card", "credit card": "credit_card",
    "personal_loan": "personal_loan", "personal loan": "personal_loan",
    "unsecured": "personal_loan",
    "od": "od", "overdraft": "od",
}


def _resolve_product(subcategory: str | None) -> str | None:
    """Map free-form subcategory into a canonical Product slug if possible."""
    if not subcategory:
        return None
    key = subcategory.lower().strip().replace("-", "_")
    return _SUBCATEGORY_TO_PRODUCT.get(key)


def score_category(
    category: str | None,
    vertical: str | None,
    subcategory: str | None = None,
) -> dict:
    cat = (category or "").lower().strip()
    vert = (vertical or "insurance").lower().strip()
    table = _CATEGORY_TABLE.get(vert, _CATEGORY_TABLE["insurance"])
    base_score = table.get(cat, 5)
    rationale = f"{cat or 'unknown'} → {base_score} (vertical={vert})"

    # Phase C — product-aware bump (retail only)
    if vert == "retail_banking" and cat in _RETAIL_PRODUCT_ADJUSTMENT:
        product = _resolve_product(subcategory)
        if product is not None:
            delta = _RETAIL_PRODUCT_ADJUSTMENT[cat].get(product, 0)
            if delta != 0:
                adjusted = max(1, min(10, base_score + delta))
                rationale = (
                    f"{cat} + {product} → {adjusted} "
                    f"(base {base_score} {'-' if delta < 0 else '+'}{abs(delta)} for product)"
                )
                return {
                    "score": float(adjusted),
                    "weight": WEIGHTS["category"],
                    "source": "lookup",
                    "rationale": rationale,
                }

    return {
        "score": float(base_score),
        "weight": WEIGHTS["category"],
        "source": "lookup",
        "rationale": rationale,
    }


# ---------------------------------------------------------------------------
# #2 Entities — tiered match against named SA regulators and Tier-1 banks.
# Falls back to a heuristic when no known entity matched.
# ---------------------------------------------------------------------------
_T1_SA_REGULATORS = {
    "sarb", "south african reserve bank", "fsca", "prudential authority",
    "national credit regulator", "ncr", "jse", "johannesburg stock exchange",
    "fais", "financial sector conduct authority",
}
_T1_SA_BANKS = {
    "absa", "absa group", "standard bank", "firstrand", "nedbank",
    "capitec", "investec",
}
_T2_SA_FIRMS = {
    "discovery", "old mutual", "sanlam", "santam", "outsurance", "tymebank",
    "bidvest", "african bank",
}
_FOREIGN_REGULATORS = {
    "federal reserve", "ecb", "european central bank", "fed", "boe",
    "bank of england", "occ", "fdic", "sec", "cftc", "pra", "fca",
}
_FOREIGN_G_SIBS = {
    "jpmorgan", "goldman sachs", "citigroup", "barclays", "hsbc",
    "deutsche bank", "santander", "ubs", "credit suisse",
}


def _lc_haystack(title: str | None, summary: str | None, entities: Sequence[Mapping[str, Any]] | None) -> str:
    parts: list[str] = []
    if title:
        parts.append(title)
    if summary:
        parts.append(summary)
    if entities:
        for e in entities:
            n = e.get("name") if isinstance(e, Mapping) else None
            if n:
                parts.append(str(n))
    return " ".join(parts).lower()


_TAXI_TOKENS = (
    "taxi", "minibus", "minibus taxi", "santaco", "taxi finance",
    "taxi industry", "taxi operators",
)


def score_entities(
    title: str | None,
    summary: str | None,
    entities: Sequence[Mapping[str, Any]] | None,
    subcategory: str | None = None,
) -> dict:
    text = _lc_haystack(title, summary, entities)
    if subcategory:
        text += " " + subcategory.lower()

    def _any(needles: Sequence[str]) -> str | None:
        for n in needles:
            if n in text:
                return n
        return None

    # Phase C — Taxi/minibus bump. Materially riskier sub-portfolio per
    # the retail relationship rules (taxi is ~+60% NPL vs non-taxi).
    # Adds +1 to the entities score whenever the article touches this book.
    taxi_hit = _any(_TAXI_TOKENS)

    hit_reg = _any(list(_T1_SA_REGULATORS))
    hit_bank = _any(list(_T1_SA_BANKS))
    if hit_reg or hit_bank:
        base = 10.0 if (hit_reg and hit_bank) else 9.0
        if taxi_hit:
            adjusted = min(10.0, base + 1.0)
            return {
                "score": adjusted,
                "weight": WEIGHTS["entities"],
                "source": "rule",
                "rationale": f"SA T1 ({hit_reg or hit_bank}) + taxi context (+1) → {adjusted}",
            }
        return {
            "score": base,
            "weight": WEIGHTS["entities"],
            "source": "rule",
            "rationale": f"SA T1 hit: {hit_reg or hit_bank}",
        }

    hit_t2 = _any(list(_T2_SA_FIRMS))
    if hit_t2:
        base = 7.0
        if taxi_hit:
            adjusted = min(10.0, base + 1.0)
            return {
                "score": adjusted,
                "weight": WEIGHTS["entities"],
                "source": "rule",
                "rationale": f"SA T2 ({hit_t2}) + taxi context (+1) → {adjusted}",
            }
        return {
            "score": base,
            "weight": WEIGHTS["entities"],
            "source": "rule",
            "rationale": f"SA T2 firm: {hit_t2}",
        }

    hit_foreign_reg = _any(list(_FOREIGN_REGULATORS))
    hit_foreign_bank = _any(list(_FOREIGN_G_SIBS))
    if hit_foreign_reg or hit_foreign_bank:
        return {
            "score": 6.0,
            "weight": WEIGHTS["entities"],
            "source": "rule",
            "rationale": f"Foreign T1: {hit_foreign_reg or hit_foreign_bank}",
        }

    # Taxi alone (no T1/T2 firm mentioned) — still meaningful for retail.
    if taxi_hit:
        return {
            "score": 6.0,
            "weight": WEIGHTS["entities"],
            "source": "rule",
            "rationale": f"Taxi/minibus context only ({taxi_hit}) — material retail sub-portfolio",
        }

    # Has named entities but none in our tier lists — modest score.
    if entities and len(list(entities)) > 0:
        return {
            "score": 4.0,
            "weight": WEIGHTS["entities"],
            "source": "rule",
            "rationale": "Named entities present but no tier match",
        }

    # Vague mentions or no entities at all.
    return {
        "score": 2.0,
        "weight": WEIGHTS["entities"],
        "source": "rule",
        "rationale": "No specific entities mentioned",
    }


# ---------------------------------------------------------------------------
# #3 Sentiment — closed form: (1 - sentiment) × 5. Sentiment is in [-1, +1].
# ---------------------------------------------------------------------------
def score_sentiment(sentiment: float | None) -> dict:
    if sentiment is None:
        return {
            "score": 5.0,
            "weight": WEIGHTS["sentiment"],
            "source": "formula",
            "rationale": "no sentiment value — defaulted to neutral 5.0",
        }
    s = max(-1.0, min(1.0, float(sentiment)))
    score = round((1.0 - s) * 5.0, 1)
    return {
        "score": score,
        "weight": WEIGHTS["sentiment"],
        "source": "formula",
        "rationale": f"(1 − ({s:.2f})) × 5 = {score}",
    }


# ---------------------------------------------------------------------------
# #4 Source — tier from source_reliability OR explicit source tier.
# ---------------------------------------------------------------------------
# Maps source_reliability (0-1) into a 1/2/3 tier when no tier is supplied.
def _reliability_to_tier(reliability: float | None) -> int:
    if reliability is None:
        return 2  # default to major publication
    if reliability >= 0.85:
        return 1
    if reliability >= 0.55:
        return 2
    return 3


def score_source(
    source_tier: int | None = None,
    source_reliability: float | None = None,
    source_name: str | None = None,
) -> dict:
    if source_tier is None:
        source_tier = _reliability_to_tier(source_reliability)
    tier = max(1, min(3, int(source_tier)))
    table = {1: 10.0, 2: 7.0, 3: 4.0}
    return {
        "score": table[tier],
        "weight": WEIGHTS["source"],
        "source": "lookup",
        "rationale": f"Tier {tier}{f' ({source_name})' if source_name else ''}",
    }


# ---------------------------------------------------------------------------
# #5 Geo — South Africa relevance from `regions_json` (already region-
# inferenced).
# ---------------------------------------------------------------------------
_SA_REGION_TOKENS = {"south africa", "south_africa", "sa", "rsa"}
_BROADER_AFRICA = {"africa", "sub-saharan africa", "sadc"}
_EM_TOKENS = {"emerging markets", "em", "global emerging"}


def score_geo(
    regions: Sequence[str] | None,
    title: str | None = None,
    summary: str | None = None,
) -> dict:
    region_set = {r.lower().strip() for r in (regions or [])}
    if region_set & _SA_REGION_TOKENS:
        return {
            "score": 10.0,
            "weight": WEIGHTS["geo"],
            "source": "rule",
            "rationale": "regions includes South Africa",
        }
    text = (title or "").lower() + " " + (summary or "").lower()
    if any(tok in text for tok in _SA_REGION_TOKENS):
        return {
            "score": 9.0,
            "weight": WEIGHTS["geo"],
            "source": "rule",
            "rationale": "SA referenced in title/summary",
        }
    if region_set & _BROADER_AFRICA:
        return {
            "score": 6.0,
            "weight": WEIGHTS["geo"],
            "source": "rule",
            "rationale": "broader Africa region",
        }
    if region_set & _EM_TOKENS:
        return {
            "score": 5.0,
            "weight": WEIGHTS["geo"],
            "source": "rule",
            "rationale": "emerging-markets exposure",
        }
    if region_set:
        return {
            "score": 3.0,
            "weight": WEIGHTS["geo"],
            "source": "rule",
            "rationale": f"foreign region(s): {sorted(region_set)[:2]}",
        }
    return {
        "score": 2.0,
        "weight": WEIGHTS["geo"],
        "source": "rule",
        "rationale": "no region tags",
    }


# ---------------------------------------------------------------------------
# #6 Time to impact — heuristic with optional LLM refinement. We avoid an
# extra LLM call by default; pattern-match for explicit dates and common
# regulatory phrasing first.
# ---------------------------------------------------------------------------
_NOW_PATTERNS = (
    re.compile(r"\beffective (immediate|today|now)\b", re.I),
    re.compile(r"\b(active|ongoing|currently|in effect|already)\b", re.I),
    re.compile(r"\beffective \d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)", re.I),
    re.compile(r"\bcomes into effect within (the next )?\d+\s+days?\b", re.I),
)
_NEAR_TERM_PATTERNS = (
    re.compile(r"\bnext (quarter|month|few months|3 months|6 months)\b", re.I),
    re.compile(r"\bwithin (the next )?\d+\s+(months?|weeks?)\b", re.I),
    re.compile(r"\bby (Q[1-4]|year[- ]?end|end of \d{4})\b", re.I),
)
_PROPOSED_PATTERNS = (
    re.compile(r"\b(proposed|consultation|draft|under consideration|exposure draft)\b", re.I),
    re.compile(r"\bcomment period\b", re.I),
)
_LONG_HORIZON_PATTERNS = (
    re.compile(r"\b(academic|research|study|paper|whitepaper)\b", re.I),
    re.compile(r"\b(20[3-9]\d|205\d)\b"),  # 2030+
    re.compile(r"\b(long[- ]term|long horizon)\b", re.I),
)


def score_time(title: str | None, summary: str | None) -> dict:
    text = ((title or "") + " " + (summary or "")).lower()
    if any(p.search(text) for p in _NOW_PATTERNS):
        return {
            "score": 10.0,
            "weight": WEIGHTS["time"],
            "source": "rule",
            "rationale": "active / takes effect within 30 days",
        }
    if any(p.search(text) for p in _NEAR_TERM_PATTERNS):
        return {
            "score": 8.0,
            "weight": WEIGHTS["time"],
            "source": "rule",
            "rationale": "near-term (1-6 months)",
        }
    if any(p.search(text) for p in _PROPOSED_PATTERNS):
        return {
            "score": 5.0,
            "weight": WEIGHTS["time"],
            "source": "rule",
            "rationale": "proposed / consultation phase",
        }
    if any(p.search(text) for p in _LONG_HORIZON_PATTERNS):
        return {
            "score": 3.0,
            "weight": WEIGHTS["time"],
            "source": "rule",
            "rationale": "long-horizon / academic",
        }
    # Default mid — material but no explicit cue.
    return {
        "score": 6.0,
        "weight": WEIGHTS["time"],
        "source": "rule",
        "rationale": "no explicit time cue — assumed near/medium term",
    }


# ---------------------------------------------------------------------------
# #7 Language intensity — counts emphatic / direct-impact phrases in the
# source text. Independent of sentiment polarity (a calm but emphatic
# article scores high; a strongly negative but bland article scores low).
# Phrase list lives in data/seeds/severity_phrases.yaml so it's grep-able
# and editable by anyone without touching code.
# ---------------------------------------------------------------------------
_SEVERITY_PHRASES_PATH = (
    Path(__file__).resolve().parents[2] / "data" / "seeds" / "severity_phrases.yaml"
)


@lru_cache(maxsize=1)
def _load_severity_phrases() -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Return (severity_phrases, direct_impact_regex_patterns) from YAML.

    Result is cached. Use `reload_severity_phrases()` after editing the
    YAML to invalidate the cache.
    """
    if not _SEVERITY_PHRASES_PATH.exists():
        return tuple(), tuple()
    try:
        import yaml
    except Exception:
        return tuple(), tuple()
    try:
        with _SEVERITY_PHRASES_PATH.open("r", encoding="utf-8") as f:
            doc = yaml.safe_load(f) or {}
    except Exception:
        return tuple(), tuple()
    phrases = tuple(
        str(p).strip().lower()
        for p in (doc.get("severity_phrases") or [])
        if str(p).strip()
    )
    patterns = tuple(
        str(p).strip()
        for p in (doc.get("direct_impact_claims") or [])
        if str(p).strip()
    )
    return phrases, patterns


def reload_severity_phrases() -> None:
    """Invalidate the YAML cache so the next call re-reads disk."""
    _load_severity_phrases.cache_clear()


# Hit-count → score curve. Deliberately tempered: a single soft-emphasis
# phrase ("sharply") only earns 2/10, not 3/10. Five or more emphatic
# phrases caps at 10/10.
_LANGUAGE_INTENSITY_CURVE: Mapping[int, float] = {
    0: 0.0, 1: 2.0, 2: 4.0, 3: 6.0, 4: 8.0,
}


def score_language_intensity(
    title: str | None,
    summary: str | None,
) -> dict:
    """Count emphatic / direct-impact phrases in the risk's text.

    Aggregation rules:
      • Match is case-insensitive substring (for phrases) or regex
        (for direct_impact_claims).
      • Hits are deduplicated WITHIN a single risk — "crushing X,
        crushing Y" counts once.
      • Score curve: 0->0, 1->2, 2->4, 3->6, 4->8, 5+->10.
    """
    text = ((title or "") + " " + (summary or "")).lower()
    if not text.strip():
        return {
            "score": 0.0,
            "weight": WEIGHTS["language_intensity"],
            "source": "rule",
            "rationale": "no text to scan",
        }

    phrases, patterns = _load_severity_phrases()
    hits: set[str] = set()
    for phrase in phrases:
        if phrase and phrase in text:
            hits.add(phrase)
    for pat_str in patterns:
        try:
            if re.search(pat_str, text, re.IGNORECASE):
                hits.add(pat_str)
        except re.error:
            # Bad regex in the seed — log-worthy but should not break
            # severity scoring. Skip silently; the rest of the list
            # still contributes.
            continue

    n = len(hits)
    score = _LANGUAGE_INTENSITY_CURVE.get(n, 10.0)
    if hits:
        sample = sorted(hits)[:3]
        rationale = f"{n} emphatic phrase(s); e.g. {sample}"
    else:
        rationale = "no emphatic phrasing detected"
    return {
        "score": score,
        "weight": WEIGHTS["language_intensity"],
        "source": "rule",
        "rationale": rationale,
    }


# ---------------------------------------------------------------------------
# Freshness — pure date math.
# ---------------------------------------------------------------------------
def compute_freshness_adj(published_at: datetime | None, now: datetime | None = None) -> int:
    if published_at is None:
        return 0
    if now is None:
        now = datetime.now(timezone.utc)
    if published_at.tzinfo is None:
        published_at = published_at.replace(tzinfo=timezone.utc)
    age_days = (now - published_at).total_seconds() / 86400.0
    if age_days <= 2:
        return 1
    if age_days <= 30:
        return 0
    if age_days <= 60:
        return -1
    return -2


# ---------------------------------------------------------------------------
# Band mapping — used by both backend logging and frontend display.
# ---------------------------------------------------------------------------
def band_for(score: int) -> str:
    if score <= 2:
        return "Informational"
    if score <= 4:
        return "Low"
    if score <= 6:
        return "Medium"
    if score <= 8:
        return "High"
    return "Critical"


# ---------------------------------------------------------------------------
# Composition
# ---------------------------------------------------------------------------
@dataclass
class Breakdown:
    components: dict[str, dict]
    freshness_adj: int
    base_score: float
    final_score: int
    band: str
    vertical: str | None
    computed_at: str
    rubric_version: str = RUBRIC_VERSION

    def to_dict(self) -> dict:
        return asdict(self)


def compose(
    components: Mapping[str, dict],
    freshness_adj: int,
    vertical: str | None = None,
) -> Breakdown:
    base = sum(c["score"] * c["weight"] for c in components.values())
    raw = base + freshness_adj
    final = max(1, min(10, round(raw)))
    return Breakdown(
        components=dict(components),
        freshness_adj=freshness_adj,
        base_score=round(base, 2),
        final_score=final,
        band=band_for(final),
        vertical=vertical,
        computed_at=datetime.now(timezone.utc).isoformat(),
    )


def score_risk(
    *,
    category: str | None,
    title: str | None,
    summary: str | None,
    entities: Sequence[Mapping[str, Any]] | None,
    sentiment: float | None,
    source_tier: int | None,
    source_reliability: float | None,
    source_name: str | None,
    regions: Sequence[str] | None,
    published_at: datetime | None,
    vertical: str | None,
    subcategory: str | None = None,
) -> Breakdown:
    """Score a risk item end-to-end via the rubric. Pure function — no I/O.

    Phase C: `subcategory` participates in (1) the category factor's
    product-aware retail adjustment and (2) the entities factor's
    taxi/minibus bump.
    """
    components = {
        "category":           score_category(category, vertical, subcategory),
        "entities":           score_entities(title, summary, entities, subcategory),
        "sentiment":          score_sentiment(sentiment),
        "source":             score_source(source_tier, source_reliability, source_name),
        "geo":                score_geo(regions, title, summary),
        "time":               score_time(title, summary),
        "language_intensity": score_language_intensity(title, summary),
    }
    fresh = compute_freshness_adj(published_at)
    return compose(components, fresh, vertical=vertical)


# ---------------------------------------------------------------------------
# Override application — used by the PATCH endpoint. Pure function; the
# caller persists the result + writes the audit log entry.
# ---------------------------------------------------------------------------
def apply_component_override(
    breakdown: dict,
    component: str,
    new_score: float,
    reason: str,
) -> tuple[dict, float, float]:
    """Apply an analyst override to a single component.

    Returns (new_breakdown, old_score, new_score). The caller persists the
    result and writes a `severity_audit_log` row.
    """
    if component not in WEIGHTS and component != "freshness_adj":
        raise ValueError(f"unknown component '{component}'")

    new_breakdown = dict(breakdown)
    new_breakdown["components"] = {k: dict(v) for k, v in breakdown["components"].items()}
    if component == "freshness_adj":
        old = float(breakdown.get("freshness_adj", 0))
        new_breakdown["freshness_adj"] = int(new_score)
    else:
        old = float(breakdown["components"][component]["score"])
        new_breakdown["components"][component]["score"] = float(new_score)
        new_breakdown["components"][component]["source"] = "override"
        new_breakdown["components"][component]["rationale"] = (
            f"analyst override: {reason}"
        )

    # Recompose
    base = sum(
        c["score"] * c["weight"]
        for c in new_breakdown["components"].values()
    )
    final = max(1, min(10, round(base + new_breakdown["freshness_adj"])))
    new_breakdown["base_score"] = round(base, 2)
    new_breakdown["final_score"] = final
    new_breakdown["band"] = band_for(final)
    new_breakdown["computed_at"] = datetime.now(timezone.utc).isoformat()
    return new_breakdown, old, float(new_score)
