"""LLM-driven narrative generator for shock-run results.

Takes the actual `ShockRun` JSON output and asks GPT to write a 4-6 bullet
explanation in CRO-language. The prompt is grounded in the real numbers,
breach counts, and shocks applied — there is no template fallback or mock
text. If the LLM call fails, we return None and the UI shows the raw grid
without narrative.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from app.agents.llm import call_llm_complex

logger = logging.getLogger(__name__)


_NARRATIVE_PROMPT = """You are advising the Chief Risk Officer of ABSA Insurance on
a stress-test result. The simulator just ran the following macro shock through
ABSA Insurance's portfolio.

SHOCKS APPLIED:
{shocks}

HORIZON: T+{horizon_months} months

MACRO CASCADE (T+0 -> T+horizon, percent change vs baseline):
{macro_summary}

INSURANCE MICRO-VARIABLE PROJECTIONS at T+{horizon_months}:
{micro_summary}

KRI BREACH COUNTS at T+{horizon_months}:
green={green}  amber={amber}  red={red}

Write a JSON object with these keys:
  "headline":  one short sentence (<= 18 words) summarising the worst impact,
               worded for a CRO board paper.
  "drivers":   list of 2-3 bullets, each <= 25 words, naming the dominant
               transmission channels (e.g. "ZAR pass-through to motor parts",
               "Reinsurance USD denomination on property book").
  "watch":     list of 2-3 bullets, each <= 25 words, identifying the KRIs
               most at risk and the recommended monitoring action.
  "caveats":   one short sentence flagging any model uncertainty
               (curated vs fitted elasticities, baseline source quality).

Use only the numbers you were given. Do not invent metrics.
Do not say "the model" — say "the simulator" if you must reference it.
Keep tone calm, factual, board-ready. No emoji.
"""


def _format_shocks(shocks: dict[str, dict[str, float]]) -> str:
    lines = []
    for code, spec in shocks.items():
        if "delta_pct" in spec:
            sign = "+" if spec["delta_pct"] >= 0 else ""
            lines.append(f"  - {code}: {sign}{spec['delta_pct']:.1f}%")
        elif "delta_abs" in spec:
            lines.append(f"  - {code}: absolute {spec['delta_abs']:+.2f}")
    return "\n".join(lines) if lines else "  (none)"


def _format_macro(macro_results: dict[str, list[dict[str, Any]]]) -> str:
    lines = []
    for code, rows in macro_results.items():
        if not rows:
            continue
        last = rows[-1]
        delta = last.get("delta_pct", 0.0)
        if abs(delta) < 0.05:
            continue  # skip tiny moves
        lines.append(
            f"  - {code}: baseline {last.get('baseline', 0):.2f} -> "
            f"projected {last.get('v', 0):.2f} ({delta:+.2f}%)"
        )
    return "\n".join(lines) if lines else "  (no material macro moves)"


def _format_micro(micro_results: dict[str, list[dict[str, Any]]]) -> str:
    lines = []
    for slug, rows in micro_results.items():
        if not rows:
            continue
        last = rows[-1]
        kri = last.get("kri_status", "?")
        category = last.get("category", "")
        delta = last.get("delta_pct", 0.0)
        if abs(delta) < 0.05 and kri == "green":
            continue
        lines.append(
            f"  - [{kri.upper():5s}] {slug} ({category}): "
            f"baseline {last.get('baseline', 0):.2f} -> "
            f"{last.get('v', 0):.2f} ({delta:+.2f}%)"
        )
    return "\n".join(lines) if lines else "  (all KRIs green and stable)"


def generate_narrative(run_payload: dict[str, Any]) -> dict[str, Any] | None:
    """Generate a CRO-language narrative for a shock run.

    Args:
        run_payload: dict with keys `shocks`, `horizon_months`,
            `macro_results`, `micro_results`, `summary` (the same shape the
            simulator returns and we persist in `shock_runs`).

    Returns:
        Parsed narrative dict {headline, drivers, watch, caveats} or None if
        the LLM call failed.
    """
    shocks = run_payload.get("shocks", {})
    horizon = run_payload.get("horizon_months", 12)
    macros = run_payload.get("macro_results", {})
    micros = run_payload.get("micro_results", {})
    summary = run_payload.get("summary", {})
    breach = summary.get("breach_count", {}) if isinstance(summary, dict) else {}

    prompt = _NARRATIVE_PROMPT.format(
        shocks=_format_shocks(shocks),
        horizon_months=horizon,
        macro_summary=_format_macro(macros),
        micro_summary=_format_micro(micros),
        green=breach.get("green", 0),
        amber=breach.get("amber", 0),
        red=breach.get("red", 0),
    )

    try:
        result = call_llm_complex(prompt, max_tokens=900, temperature=0.2)
    except Exception as exc:  # network / auth / quota — degrade gracefully
        logger.error("narrator_llm_call_failed", extra={"error": str(exc)})
        return None

    if not isinstance(result, dict) or "error" in result:
        logger.warning("narrator_llm_returned_error", extra={"result": result})
        return None

    # Sanity-check the shape — model occasionally returns extra keys
    keep = {k: result.get(k) for k in ("headline", "drivers", "watch", "caveats")}
    if not keep["headline"]:
        return None
    return keep
