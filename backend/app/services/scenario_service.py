"""Scenario simulation service -- rules-based risk discovery + AI narrative."""

import structlog
from collections import Counter
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from sqlalchemy import select, func, or_, cast, String
from app.models.risk import RiskItem
from app.models.scenario import Scenario
from app.models.scenario_run import ScenarioRun
from app.models.kri_threshold import KRIThreshold
from app.models.domain import Domain
from app.agents.llm import call_llm

logger = structlog.get_logger()

MAG_WEIGHT = {"high": 3, "medium": 2, "low": 1}
STATUS_ORDER = {"green": 0, "amber": 1, "red": 2}


def _get_status(value, green_max, amber_max):
    """Determine traffic light status from a value and threshold bands."""
    if value is None:
        return "unknown"
    if value <= green_max:
        return "green"
    if value <= amber_max:
        return "amber"
    return "red"


def _project_value(current_value, baseline_range, direction, magnitude):
    """Project a KRI value based on signal direction and magnitude.

    Applies a percentage shift to the current value based on signal pressure.
    """
    if current_value is None:
        return None

    # Shift percentages based on magnitude
    shift_pct = {"high": 0.15, "medium": 0.08, "low": 0.03}.get(magnitude, 0.03)

    # Direction determines sign
    if direction in ("increase", "stress"):
        return round(current_value * (1 + shift_pct), 2)
    elif direction == "decrease":
        return round(current_value * (1 - shift_pct), 2)
    elif direction == "volatile":
        return round(current_value * (1 + shift_pct * 0.5), 2)
    return current_value


def run_scenario(db: Session, scenario_id: str, region: str | None = None) -> dict:
    scenario = db.get(Scenario, scenario_id)
    if not scenario:
        raise ValueError("Scenario not found")

    # 1. Find matching risks by keywords and categories
    keywords = scenario.search_keywords or []
    categories = scenario.search_categories or []

    query = select(RiskItem)
    conditions = []
    for kw in keywords:
        conditions.append(RiskItem.title.ilike(f"%{kw}%"))
        conditions.append(RiskItem.summary.ilike(f"%{kw}%"))
    if conditions:
        query = query.where(or_(*conditions))
    if categories:
        from app.models.risk import RiskCategory
        cat_enums = []
        for c in categories:
            try:
                cat_enums.append(RiskCategory(c))
            except ValueError:
                pass
        if cat_enums:
            query = query.where(RiskItem.category.in_(cat_enums))

    # Region filter: only include risks tagged with the selected region
    if region:
        query = query.where(
            cast(RiskItem.regions_json, String).ilike(f"%{region}%")
        )

    risks = db.execute(query.order_by(RiskItem.severity.desc()).limit(500)).scalars().all()

    # 2. Aggregate domain impacts from matched risks
    domain_impacts = {}
    for risk in risks:
        if not risk.domain_impacts_json:
            continue
        for domain_slug, impacts in risk.domain_impacts_json.items():
            if not isinstance(impacts, list):
                continue
            if domain_slug not in domain_impacts:
                domain_impacts[domain_slug] = {}
            for impact in impacts:
                var = impact.get("variable", "")
                if not var:
                    continue
                if var not in domain_impacts[domain_slug]:
                    domain_impacts[domain_slug][var] = {
                        "signal_count": 0, "directions": [], "magnitudes": []
                    }
                domain_impacts[domain_slug][var]["signal_count"] += 1
                domain_impacts[domain_slug][var]["directions"].append(impact.get("direction", ""))
                domain_impacts[domain_slug][var]["magnitudes"].append(impact.get("magnitude", ""))

    # 3. Build per-domain results using actual KRI thresholds from Risk Appetite
    domain_results = {}
    kri_breaches = 0
    total_degraded = 0

    for domain_slug, variables in domain_impacts.items():
        var_results = []
        for var_slug, data in variables.items():
            # Get actual KRI threshold (same data shown on Risk Appetite page)
            threshold = db.execute(
                select(KRIThreshold).join(Domain)
                .where(Domain.slug == domain_slug, KRIThreshold.variable_slug == var_slug)
            ).scalar_one_or_none()

            # Compute dominant direction and magnitude from signals
            dominant_dir = Counter(data["directions"]).most_common(1)[0][0] if data["directions"] else "unknown"
            dominant_mag = max(data["magnitudes"], key=lambda m: MAG_WEIGHT.get(m, 0)) if data["magnitudes"] else "low"

            current_value = threshold.current_value if threshold else None
            green_max = threshold.green_max if threshold else None
            amber_max = threshold.amber_max if threshold else None
            unit = threshold.unit if threshold else "percent"

            # Current status from actual KRI value
            current_status = _get_status(current_value, green_max, amber_max) if threshold else "unknown"

            # Project value based on signal pressure
            projected_value = _project_value(
                current_value,
                abs(amber_max - green_max) if threshold else 1.0,
                dominant_dir,
                dominant_mag,
            )

            # Projected status from projected value
            projected_status = _get_status(projected_value, green_max, amber_max) if threshold else "unknown"

            # Track breaches and degradations
            if projected_status == "red" and current_status != "red":
                kri_breaches += 1
            if STATUS_ORDER.get(projected_status, -1) > STATUS_ORDER.get(current_status, -1):
                total_degraded += 1

            var_results.append({
                "slug": var_slug,
                "signal_count": data["signal_count"],
                "direction": dominant_dir,
                "magnitude": dominant_mag,
                "current_value": current_value,
                "projected_value": projected_value,
                "green_max": green_max,
                "amber_max": amber_max,
                "unit": unit,
                "current_status": current_status,
                "projected_status": projected_status,
            })

        var_results.sort(key=lambda v: MAG_WEIGHT.get(v["magnitude"], 0), reverse=True)
        severity = (
            "high" if any(v["projected_status"] == "red" for v in var_results)
            else "medium" if any(v["projected_status"] == "amber" for v in var_results)
            else "low"
        )
        domain_results[domain_slug] = {"severity": severity, "variables": var_results}

    # 4. AI narrative
    narrative = ""
    try:
        risk_titles = [r.title[:60] for r in risks[:10]]
        # Build a summary of KRI movements for the LLM
        kri_summary = []
        for ds, dr in domain_results.items():
            for v in dr["variables"]:
                if v["current_status"] != v["projected_status"]:
                    kri_summary.append(f"{v['slug']} ({ds}): {v['current_status']} -> {v['projected_status']}")

        prompt = f"""You are a banking risk analyst. Analyze this scenario simulation:

Scenario: {scenario.name}
Description: {scenario.description or "N/A"}
Matched risks: {len(risks)} risks found
Top risks: {risk_titles}
KRI breaches (new reds): {kri_breaches}
KRI degradations: {total_degraded}
Affected domains: {list(domain_results.keys())}
KRI movements: {kri_summary[:15]}

Provide an executive summary in JSON format:
{{"narrative": "3-4 sentence summary of what this scenario means for the bank, which domains are most affected, and what actions should be taken."}}"""

        result = call_llm(prompt, max_tokens=400)
        narrative = result.get("narrative") or result.get("summary") or result.get("text") or ""
        if not narrative and isinstance(result, dict):
            # Try first string value
            for v in result.values():
                if isinstance(v, str) and len(v) > 20:
                    narrative = v
                    break
    except Exception as e:
        logger.warning("scenario_narrative_failed", error=str(e))

    if not narrative:
        narrative = (
            f"This scenario matched {len(risks)} risks across {len(domain_results)} business domains. "
            f"{kri_breaches} KRI thresholds are projected to breach into red status, "
            f"with {total_degraded} indicators showing degradation from their current levels."
        )

    # Save run to history
    run = ScenarioRun(
        scenario_id=scenario.id,
        matched_risk_count=len(risks),
        kri_breaches=kri_breaches,
        total_degraded=total_degraded,
        affected_domains=len(domain_results),
        domain_impacts_json=domain_results,
        narrative=narrative,
        region=region,
        run_at=datetime.now(timezone.utc),
    )
    db.add(run)
    db.commit()

    return {
        "scenario": {
            "id": str(scenario.id),
            "name": scenario.name,
            "description": scenario.description,
            "trigger_type": scenario.trigger_type,
        },
        "run_id": str(run.id),
        "matched_risk_count": len(risks),
        "domain_impacts": domain_results,
        "kri_breaches": kri_breaches,
        "total_degraded": total_degraded,
        "narrative": narrative,
        "matched_risk_ids": [str(r.id) for r in risks],
    }
