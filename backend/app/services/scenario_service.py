"""Scenario simulation service -- rules-based risk discovery + AI narrative."""

import structlog
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session
from sqlalchemy import select, func, or_, cast, String
from app.models.risk import RiskItem
from app.models.scenario import Scenario
from app.models.kri_threshold import KRIThreshold
from app.models.domain import Domain
from app.agents.llm import call_llm

logger = structlog.get_logger()

def run_scenario(db: Session, scenario_id: str) -> dict:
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

    risks = db.execute(query.order_by(RiskItem.severity.desc()).limit(100)).scalars().all()

    # 2. Aggregate domain impacts from matched risks
    domain_impacts = {}
    for risk in risks:
        if not risk.domain_impacts_json:
            continue
        for domain_slug, impacts in risk.domain_impacts_json.items():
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

    # 3. Build per-domain results with KRI threshold comparison
    domain_results = {}
    kri_breaches = 0

    for domain_slug, variables in domain_impacts.items():
        var_results = []
        for var_slug, data in variables.items():
            # Get KRI threshold
            threshold = db.execute(
                select(KRIThreshold).join(Domain)
                .where(Domain.slug == domain_slug, KRIThreshold.variable_slug == var_slug)
            ).scalar_one_or_none()

            from collections import Counter
            dominant_dir = Counter(data["directions"]).most_common(1)[0][0] if data["directions"] else "unknown"
            mag_priority = {"high": 3, "medium": 2, "low": 1}
            dominant_mag = max(data["magnitudes"], key=lambda m: mag_priority.get(m, 0)) if data["magnitudes"] else "low"

            current = threshold.current_value if threshold else None
            current_status = None
            projected_status = None
            if threshold:
                current_status = "green" if current and current <= threshold.green_max else "amber" if current and current <= threshold.amber_max else "red" if current else "unknown"
                # Directional projection: if high magnitude increase, project toward amber/red
                if dominant_mag == "high" and dominant_dir in ("increase", "stress"):
                    projected_status = "red" if current_status in ("amber", "red") else "amber"
                    if projected_status == "red": kri_breaches += 1
                elif dominant_mag == "medium":
                    projected_status = "amber" if current_status == "green" else current_status
                else:
                    projected_status = current_status

            var_results.append({
                "slug": var_slug,
                "signal_count": data["signal_count"],
                "direction": dominant_dir,
                "magnitude": dominant_mag,
                "current_value": current,
                "current_status": current_status,
                "projected_status": projected_status,
            })

        var_results.sort(key=lambda v: mag_priority.get(v["magnitude"], 0), reverse=True)
        severity = "high" if any(v["projected_status"] == "red" for v in var_results) else "medium" if any(v["projected_status"] == "amber" for v in var_results) else "low"
        domain_results[domain_slug] = {"severity": severity, "variables": var_results}

    # 4. AI narrative
    narrative = ""
    try:
        risk_titles = [r.title[:60] for r in risks[:10]]
        prompt = f"""You are a banking risk analyst. Summarize the impact of this scenario:

Scenario: {scenario.name}
Description: {scenario.description or "N/A"}
Matched risks: {len(risks)} signals found
Top risks: {risk_titles}
KRI breaches projected: {kri_breaches}
Affected domains: {list(domain_results.keys())}

Provide a 3-4 sentence executive summary of what this scenario means for the bank, which domains are most affected, and what actions should be taken. Return plain text, not JSON."""

        result = call_llm(prompt, max_tokens=300)
        narrative = result.get("summary", result.get("text", str(result)))
    except Exception as e:
        narrative = f"Scenario analysis: {len(risks)} matching risk signals identified across {len(domain_results)} domains with {kri_breaches} projected KRI breaches."

    return {
        "scenario": {"id": str(scenario.id), "name": scenario.name, "description": scenario.description, "trigger_type": scenario.trigger_type},
        "matched_risk_count": len(risks),
        "domain_impacts": domain_results,
        "kri_breaches": kri_breaches,
        "narrative": narrative,
        "matched_risk_ids": [str(r.id) for r in risks[:50]],
    }
