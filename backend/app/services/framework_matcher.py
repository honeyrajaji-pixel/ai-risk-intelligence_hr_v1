"""Framework matcher — tags a risk_item with applicable internal policies
and external regulations.

Two parallel passes (internal + regulatory), identical logic:
  1. Category match — any entry whose `applicable_categories` contains
     the risk's category is a candidate.
  2. Subcategory match — stronger signal; if `applicable_subcategories`
     is set and contains the risk's subcategory, it's a candidate.
  3. Keyword match — regex-word-boundary scan of the risk's title +
     summary against each entry's `keyword_patterns`.

A candidate becomes a match if it hits ≥1 rule above. Entry ranking for
tie-breaking is by specificity (subcategory > keyword > category-only)
but we emit all matches — the governance drawer shows the reason for
each, so auditors see WHY a policy/reg was tagged.

Deterministic, no LLM, <50ms for the full catalog per risk. The
precision is modest by design — false-positives are acceptable because
the drawer explains the match rationale and a human can dismiss.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Iterable

import structlog
from sqlalchemy.orm import Session

from app.models.governance import InternalPolicy
from app.models.regulation import Regulation

logger = structlog.get_logger()


@dataclass(frozen=True)
class FrameworkMatch:
    slug: str          # slug for policies, code for regulations
    name: str
    rule: str          # one of: "category", "subcategory", "keyword:<pattern>"
    confidence: float  # 0..1


# Pre-compiled regex cache so we don't recompile patterns per risk.
@lru_cache(maxsize=512)
def _compile_pattern(pat: str) -> re.Pattern:
    # Word-boundary match, case-insensitive. Patterns are short phrases like
    # "cyber" or "solvency capital". Not full regex — we escape first.
    return re.compile(rf"\b{re.escape(pat)}\b", re.IGNORECASE)


def _match_one(
    *,
    identity: str,
    name: str,
    entry_categories: list[str] | None,
    entry_subcategories: list[str] | None,
    entry_keywords: list[str] | None,
    risk_category: str,
    risk_subcategory: str | None,
    haystack: str,
) -> FrameworkMatch | None:
    """Evaluate a single catalog entry against one risk. Returns the
    highest-specificity match, or None."""
    if entry_subcategories and risk_subcategory and risk_subcategory in entry_subcategories:
        return FrameworkMatch(identity, name, "subcategory", 0.95)

    if entry_keywords and haystack:
        for pat in entry_keywords:
            try:
                if _compile_pattern(pat).search(haystack):
                    return FrameworkMatch(identity, name, f"keyword:{pat}", 0.75)
            except re.error:
                continue

    if entry_categories and risk_category in entry_categories:
        return FrameworkMatch(identity, name, "category", 0.55)

    return None


def _build_haystack(risk_data: dict) -> str:
    parts = [
        risk_data.get("title") or "",
        risk_data.get("summary") or "",
        risk_data.get("subcategory") or "",
    ]
    # Flatten a few entity names for keyword hits on things like "POPIA", "SARB"
    for e in (risk_data.get("entities") or [])[:10]:
        if isinstance(e, dict):
            parts.append(e.get("name") or "")
        elif isinstance(e, str):
            parts.append(e)
    return " ".join(p for p in parts if p).lower()


def match_frameworks(
    db: Session,
    risk_data: dict,
) -> dict[str, list[dict]]:
    """Apply both catalogs to a risk draft.

    risk_data is a shallow dict with keys: category, subcategory, title,
    summary, entities (list of {name, type} or strings).

    Returns:
        {
          "internal":   [{slug, name, rule, confidence}, ...],
          "regulatory": [{code, name, rule, confidence, authority}, ...]
        }
    """
    risk_category = (risk_data.get("category") or "").lower()
    risk_subcat = risk_data.get("subcategory")
    haystack = _build_haystack(risk_data)

    # ── Internal policies ─────────────────────────────────────────────
    internal_matches: list[FrameworkMatch] = []
    policies: Iterable[InternalPolicy] = (
        db.query(InternalPolicy).filter(InternalPolicy.is_active.is_(True)).all()
    )
    for p in policies:
        hit = _match_one(
            identity=p.slug,
            name=p.name,
            entry_categories=p.applicable_categories,
            entry_subcategories=p.applicable_subcategories,
            entry_keywords=p.keyword_patterns,
            risk_category=risk_category,
            risk_subcategory=risk_subcat,
            haystack=haystack,
        )
        if hit:
            internal_matches.append(hit)

    # ── Regulatory frames ─────────────────────────────────────────────
    regulatory_matches: list[dict] = []
    regs: Iterable[Regulation] = (
        db.query(Regulation).filter(Regulation.is_active.is_(True)).all()
    )
    for r in regs:
        hit = _match_one(
            identity=r.code,
            name=r.name,
            entry_categories=r.applicable_categories,
            entry_subcategories=r.applicable_subcategories,
            entry_keywords=r.keyword_patterns,
            risk_category=risk_category,
            risk_subcategory=risk_subcat,
            haystack=haystack,
        )
        if hit:
            regulatory_matches.append({
                "code": hit.slug,
                "name": hit.name,
                "rule": hit.rule,
                "confidence": hit.confidence,
                "authority": r.authority,
                "jurisdiction": r.jurisdiction,
            })

    # Sort each list highest-confidence first for presentation.
    internal_matches.sort(key=lambda m: -m.confidence)
    regulatory_matches.sort(key=lambda m: -m["confidence"])

    return {
        "internal": [
            {"slug": m.slug, "name": m.name, "rule": m.rule, "confidence": m.confidence}
            for m in internal_matches
        ],
        "regulatory": regulatory_matches,
    }
