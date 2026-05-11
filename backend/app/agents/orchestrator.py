"""Orchestrator LangGraph — routes signals to specialist agents and aggregates results."""

import json
import structlog
from datetime import datetime, timezone
from uuid import uuid4

from langgraph.graph import StateGraph, END

from app.agents.state import OrchestratorState, AgentResult, SpecialistState
from app.agents.llm import call_llm, call_llm_complex
from app.agents.prompts.orchestrator import (
    CLASSIFY_SIGNAL_PROMPT,
    AGGREGATE_RESULTS_PROMPT,
    DETERMINE_ALERT_PROMPT,
)
from app.agents.news_analyst import news_analyst_app
from app.agents.regulatory_analyst import regulatory_analyst_app
from app.agents.fraud_analyst import fraud_analyst_app
from app.agents.internal_risk_analyst import internal_risk_analyst_app

logger = structlog.get_logger()

def _recency_modifier(published_at_str: str | None) -> int:
    """Return a severity adjustment (-2 to +1) based on signal age.

    Very recent signals (< 48h) get a +1 boost.
    Signals older than 30 days get a -1 penalty.
    Signals older than 60 days get a -2 penalty.
    """
    if not published_at_str:
        return 0
    try:
        published = datetime.fromisoformat(published_at_str)
        if published.tzinfo is None:
            published = published.replace(tzinfo=timezone.utc)
        age_days = (datetime.now(timezone.utc) - published).days
        if age_days <= 2:
            return 1   # Breaking news boost
        elif age_days <= 30:
            return 0   # Normal
        elif age_days <= 60:
            return -1  # Aging, less urgent
        else:
            return -2  # Stale
    except (ValueError, TypeError):
        return 0


AGENT_MAP = {
    "news_analyst": news_analyst_app,
    "regulatory_analyst": regulatory_analyst_app,
    "fraud_analyst": fraud_analyst_app,
    "internal_risk_analyst": internal_risk_analyst_app,
}


def classify_signal(state: OrchestratorState) -> dict:
    """Classify the incoming signal and decide which agents to route to."""
    prompt = CLASSIFY_SIGNAL_PROMPT + f"""

Signal to classify:
Title: {state['signal_title']}
Content: {state['signal_content'][:3000]}
Source: {state['signal_source']}
"""
    result = call_llm(prompt)

    agents = result.get("agents", ["news_analyst"])
    urgency = result.get("urgency", "medium")

    logger.info(
        "signal_classified",
        agents=agents,
        categories=result.get("categories", []),
        urgency=urgency,
    )

    return {"route_decision": json.dumps({"agents": agents, "urgency": urgency})}


def route_to_agents(state: OrchestratorState) -> dict:
    """Run the signal through each assigned specialist agent."""
    route = json.loads(state["route_decision"])
    agents_to_run = route.get("agents", ["news_analyst"])

    all_results = []

    for agent_name in agents_to_run:
        agent_app = AGENT_MAP.get(agent_name)
        if not agent_app:
            logger.warning("unknown_agent", agent=agent_name)
            continue

        specialist_input = SpecialistState(
            signal_title=state["signal_title"],
            signal_content=state["signal_content"],
            signal_metadata=state.get("signal_metadata", {}),
            classification_result=None,
            entity_extraction_result=None,
            sentiment_result=None,
            severity_result=None,
            summary_result=None,
            final_output=None,
        )

        try:
            result = agent_app.invoke(specialist_input)
            if result.get("final_output"):
                all_results.append(result["final_output"])
                logger.info(
                    "agent_completed",
                    agent=agent_name,
                    severity=result["final_output"].get("severity"),
                )
        except Exception as e:
            logger.error("agent_failed", agent=agent_name, error=str(e))

    return {"agent_results": all_results}


def aggregate_results(state: OrchestratorState) -> dict:
    """Merge results from all specialist agents into a single risk assessment."""
    results = state.get("agent_results", [])

    if not results:
        return {
            "final_risk_item": None,
            "error": "No agent results to aggregate",
        }

    # Apply recency modifier to severity
    recency_mod = _recency_modifier(state.get("signal_published_at"))

    if len(results) == 1:
        r = results[0]
        adjusted_severity = max(1, min(10, r["severity"] + recency_mod))
        risk_item = {
            "category": r["risk_category"],
            "subcategory": r.get("subcategory"),
            "tags": r.get("tags", []),
            "severity": adjusted_severity,
            "confidence": r["confidence"],
            "title": state["signal_title"][:100],
            "summary": r["summary"],
            "entities": r["entities"],
            "regions": r["regions"],
            "sentiment": r["sentiment"],
            "agent_used": r["agent_name"],
        }
        if recency_mod != 0:
            logger.info("recency_adjustment", original=r["severity"], adjusted=adjusted_severity, modifier=recency_mod)
        return {"final_risk_item": risk_item}

    # Multiple results — use LLM to aggregate
    results_str = json.dumps(
        [
            {
                "agent": r["agent_name"],
                "category": r["risk_category"],
                "subcategory": r.get("subcategory"),
                "tags": r.get("tags", []),
                "severity": r["severity"],
                "confidence": r["confidence"],
                "summary": r["summary"],
                "sentiment": r["sentiment"],
                "entities": [e["name"] for e in r["entities"][:5]],
                "regions": r["regions"],
            }
            for r in results
        ],
        indent=2,
    )

    prompt = AGGREGATE_RESULTS_PROMPT.format(agent_results=results_str)
    agg = call_llm_complex(prompt)

    # Merge all entities from all agents, deduplicated
    all_entities = {}
    for r in results:
        for e in r.get("entities", []):
            key = e["name"].lower()
            if key not in all_entities or e["relevance"] > all_entities[key]["relevance"]:
                all_entities[key] = e

    # Merge tags from all agents + aggregation result
    merged_tags = set()
    for r in results:
        merged_tags.update(r.get("tags", []))
    merged_tags.update(agg.get("tags", []))

    base_severity = agg.get("severity", max(r["severity"] for r in results))
    adjusted_severity = max(1, min(10, base_severity + recency_mod))
    risk_item = {
        "category": agg.get("category", results[0]["risk_category"]),
        "subcategory": agg.get("subcategory", results[0].get("subcategory")),
        "tags": list(merged_tags),
        "severity": adjusted_severity,
        "confidence": agg.get("confidence", max(r["confidence"] for r in results)),
        "title": agg.get("title", state["signal_title"][:100]),
        "summary": agg.get("summary", results[0]["summary"]),
        "entities": list(all_entities.values()),
        "regions": agg.get("regions", results[0]["regions"]),
        "sentiment": agg.get("sentiment", results[0]["sentiment"]),
        "agent_used": ",".join(r["agent_name"] for r in results),
    }
    if recency_mod != 0:
        logger.info("recency_adjustment", original=base_severity, adjusted=adjusted_severity, modifier=recency_mod)

    logger.info(
        "results_aggregated",
        category=risk_item["category"],
        severity=risk_item["severity"],
    )

    return {"final_risk_item": risk_item}


def determine_alert(state: OrchestratorState) -> dict:
    """Decide whether to create an alert and at what level."""
    risk_item = state.get("final_risk_item")
    if not risk_item:
        return {"alert_decision": None}

    prompt = DETERMINE_ALERT_PROMPT.format(
        risk_assessment=json.dumps(risk_item, indent=2, default=str)
    )
    result = call_llm(prompt)

    alert_decision = json.dumps({
        "alert_level": result.get("alert_level", "info"),
        "should_create": result.get("should_create_alert", risk_item["severity"] >= 4),
        "title": result.get("alert_title", risk_item["title"]),
        "description": result.get("alert_description", risk_item["summary"]),
    })

    logger.info(
        "alert_determined",
        level=result.get("alert_level"),
        create=result.get("should_create_alert"),
    )

    return {"alert_decision": alert_decision}


def generate_impact_assessment(state: OrchestratorState) -> dict:
    """Generate impact assessment and recommended actions for the processed risk."""
    risk_item = state.get("final_risk_item")
    if not risk_item:
        return {
            "impact_assessment": "",
            "recommended_actions": [],
            "urgency": "monitor",
        }

    title = risk_item.get("title", "")
    category = risk_item.get("category", "")
    severity = risk_item.get("severity", 0)
    summary = risk_item.get("summary", "")
    entities = risk_item.get("entities", [])
    regions = risk_item.get("regions", [])

    prompt = f"""You are a risk intelligence analyst at a major bank.

Given this risk:
Title: {title}
Category: {category}
Severity: {severity}/10
Summary: {summary[:1000]}
Entities: {[e.get('name', e) if isinstance(e, dict) else e for e in entities[:10]]}
Regions: {regions[:10]}

Provide a JSON response with:
1. "impact_assessment" (string, 2-3 sentences): Who is affected? What's the potential business impact?
2. "recommended_actions" (list of strings, 2-3 items): Specific next steps
3. "urgency" (string, one of: "immediate", "this_week", "monitor")

Return ONLY valid JSON."""

    try:
        result = call_llm(prompt)
        return {
            "impact_assessment": result.get("impact_assessment", ""),
            "recommended_actions": result.get("recommended_actions", []),
            "urgency": result.get("urgency", "monitor"),
        }
    except Exception as e:
        logger.warning("impact_assessment_failed", error=str(e))
        return {
            "impact_assessment": "",
            "recommended_actions": [],
            "urgency": "monitor",
        }


def persist_results(state: OrchestratorState) -> dict:
    """Persist risk item, alert, and embeddings. Called by Celery task wrapper."""
    # This node is a passthrough — actual persistence is done by the Celery task
    # after the graph completes, to keep DB operations out of the graph
    logger.info("persist_results_passthrough", signal_id=state["raw_signal_id"])
    return {}


def generate_domain_analysis(state: OrchestratorState) -> dict:
    """Score this risk across all active business domains and identify impacted micro variables."""
    from app.core.database import SyncSessionLocal
    from app.models.domain import Domain
    from sqlalchemy import select as sync_select

    db = SyncSessionLocal()
    try:
        domains = db.execute(sync_select(Domain).where(Domain.is_active == True)).scalars().all()
    finally:
        db.close()

    if not domains:
        return {"domain_scores": {}, "domain_impacts": {}}

    # Build domain context for the prompt
    domain_context = ""
    for d in domains:
        vars_list = ", ".join(v.slug for v in (d.variables or []))
        domain_context += f"\n- {d.name} ({d.slug}): {d.description or 'N/A'}. Variables: [{vars_list}]"

    risk_item = state.get("final_risk_item") or {}
    title = risk_item.get("title", state.get("signal_title", ""))
    category = risk_item.get("category", "")
    severity = risk_item.get("severity", 5)
    summary = risk_item.get("summary", "")[:800]
    entities = [e.get("name", "") if isinstance(e, dict) else str(e) for e in risk_item.get("entities", [])[:8]]
    regions = risk_item.get("regions", [])[:5]

    prompt = f"""You are a banking and financial services risk analyst.

Given this risk:
Title: {title}
Category: {category}
Base Severity: {severity}/10
Summary: {summary}
Entities: {entities}
Regions: {regions}

And these business domains:{domain_context}

For each domain, provide:
1. A severity score (1-10) reflecting how much this risk impacts that specific domain
2. A relevance level ("high", "medium", "low")
3. Which micro variables from that domain are impacted, with direction ("increase", "decrease", "stress", "volatile"), magnitude ("high", "medium", "low"), and a one-sentence reasoning

Return ONLY valid JSON with this structure:
{{"domain_scores": {{"domain_slug": {{"severity": N, "relevance": "high|medium|low"}}}}, "domain_impacts": {{"domain_slug": [{{"variable": "var_slug", "direction": "increase|decrease|stress|volatile", "magnitude": "high|medium|low", "reasoning": "one sentence"}}]}}}}"""

    try:
        result = call_llm(prompt, max_tokens=2048)
        domain_scores = {}
        raw_scores = result.get("domain_scores", {})
        for slug, data in raw_scores.items():
            if isinstance(data, dict):
                domain_scores[slug] = data.get("severity", 5)
            elif isinstance(data, (int, float)):
                domain_scores[slug] = int(data)

        return {
            "domain_scores": domain_scores,
            "domain_impacts": result.get("domain_impacts", {}),
        }
    except Exception as e:
        logger.warning("domain_analysis_failed", error=str(e))
        return {"domain_scores": {}, "domain_impacts": {}}


# Build the orchestrator graph
orchestrator_graph = StateGraph(OrchestratorState)

orchestrator_graph.add_node("classify_signal", classify_signal)
orchestrator_graph.add_node("route_to_agents", route_to_agents)
orchestrator_graph.add_node("aggregate_results", aggregate_results)
orchestrator_graph.add_node("determine_alert", determine_alert)
orchestrator_graph.add_node("generate_impact_assessment", generate_impact_assessment)
orchestrator_graph.add_node("generate_domain_analysis", generate_domain_analysis)
orchestrator_graph.add_node("persist_results", persist_results)

orchestrator_graph.set_entry_point("classify_signal")
orchestrator_graph.add_edge("classify_signal", "route_to_agents")
orchestrator_graph.add_edge("route_to_agents", "aggregate_results")
orchestrator_graph.add_edge("aggregate_results", "determine_alert")
orchestrator_graph.add_edge("determine_alert", "generate_impact_assessment")
orchestrator_graph.add_edge("generate_impact_assessment", "generate_domain_analysis")
orchestrator_graph.add_edge("generate_domain_analysis", "persist_results")
orchestrator_graph.add_edge("persist_results", END)

orchestrator_app = orchestrator_graph.compile()
