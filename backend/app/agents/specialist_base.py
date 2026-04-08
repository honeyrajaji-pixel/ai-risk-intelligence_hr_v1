"""Base specialist subgraph builder shared by all analyst agents."""

import structlog
from langgraph.graph import StateGraph, END

from app.agents.state import SpecialistState, AgentResult, ExtractedEntity
from app.agents.llm import call_llm
from app.agents.tools.entity_extraction import extract_entities
from app.agents.tools.sentiment_analysis import analyze_sentiment
from app.agents.tools.severity_scorer import score_severity
from app.agents.tools.summary_generator import generate_summary

logger = structlog.get_logger()


def build_specialist_graph(
    agent_name: str,
    classify_prompt: str,
    entity_prompt: str,
    sentiment_prompt: str,
    severity_prompt: str,
    summary_prompt: str,
    default_category: str = "operational",
    uses_metadata: bool = False,
) -> StateGraph:
    """Build a specialist analyst subgraph.

    All specialists follow: classify → extract → sentiment → severity → summary → assemble
    """

    def classify_risk(state: SpecialistState) -> dict:
        format_args = {
            "title": state["signal_title"],
            "content": state["signal_content"][:3000],
            "source": state.get("signal_metadata", {}).get("source", "unknown"),
        }
        if uses_metadata:
            format_args["metadata"] = str(state.get("signal_metadata", {}))[:1000]

        prompt = classify_prompt.format(**format_args)
        result = call_llm(prompt)
        logger.info(f"{agent_name}_classified", result=result.get("category"))
        return {"classification_result": result}

    def extract_entities_node(state: SpecialistState) -> dict:
        metadata = state.get("signal_metadata") if uses_metadata else None
        entities = extract_entities(
            state["signal_title"],
            state["signal_content"],
            entity_prompt,
            metadata=metadata,
        )
        return {"entity_extraction_result": entities}

    def analyze_sentiment_node(state: SpecialistState) -> dict:
        metadata = state.get("signal_metadata") if uses_metadata else None
        sentiment = analyze_sentiment(
            state["signal_title"],
            state["signal_content"],
            sentiment_prompt,
            metadata=metadata,
        )
        return {"sentiment_result": sentiment}

    def score_severity_node(state: SpecialistState) -> dict:
        classification = state.get("classification_result", {})
        category = classification.get("category", default_category)
        entities = state.get("entity_extraction_result", [])
        sentiment = state.get("sentiment_result", 0.0)
        metadata = state.get("signal_metadata") if uses_metadata else None

        entities_as_dicts = [
            {"name": e["name"], "type": e["type"], "relevance": e["relevance"]}
            for e in entities
        ]

        severity = score_severity(
            state["signal_title"],
            state["signal_content"],
            category,
            entities_as_dicts,
            sentiment,
            severity_prompt,
            metadata=metadata,
        )
        return {"severity_result": severity}

    def generate_summary_node(state: SpecialistState) -> dict:
        classification = state.get("classification_result", {})
        category = classification.get("category", default_category)
        entities = state.get("entity_extraction_result", [])
        severity = state.get("severity_result", 5)
        sentiment = state.get("sentiment_result", 0.0)

        entities_as_dicts = [
            {"name": e["name"], "type": e["type"], "relevance": e["relevance"]}
            for e in entities
        ]

        summary_text = generate_summary(
            state["signal_title"],
            state["signal_content"],
            category,
            severity,
            entities_as_dicts,
            sentiment,
            summary_prompt,
        )
        return {"summary_result": summary_text}

    def assemble_output(state: SpecialistState) -> dict:
        classification = state.get("classification_result", {})
        entities = state.get("entity_extraction_result", [])
        severity = state.get("severity_result", 5)
        sentiment = state.get("sentiment_result", 0.0)
        summary_text = state.get("summary_result", "")

        category = classification.get("category", default_category)
        confidence = float(classification.get("confidence", 0.7))

        # Extract subcategory — try dedicated field, then fall back to type-specific fields
        subcategory = (
            classification.get("subcategory")
            or classification.get("fraud_type")
            or classification.get("regulation_type")
            or classification.get("internal_risk_type")
            or classification.get("sub_category")
        )
        tags = classification.get("tags", [])
        if not isinstance(tags, list):
            tags = []

        # Determine alert level from severity
        if severity >= 7:
            alert_level = "critical"
        elif severity >= 4:
            alert_level = "warning"
        else:
            alert_level = "info"

        # Extract regions from entities
        regions = list({
            e["name"] for e in entities
            if e.get("type") == "region"
        })

        result = AgentResult(
            risk_category=category,
            severity=severity,
            confidence=confidence,
            summary=summary_text,
            entities=entities,
            regions=regions if regions else ["Global"],
            sentiment=sentiment,
            alert_level=alert_level,
            agent_name=agent_name,
            reasoning=classification.get("reasoning", ""),
            subcategory=subcategory,
            tags=tags,
        )

        return {"final_output": result}

    # Build the graph
    graph = StateGraph(SpecialistState)

    graph.add_node("classify_risk", classify_risk)
    graph.add_node("extract_entities", extract_entities_node)
    graph.add_node("analyze_sentiment", analyze_sentiment_node)
    graph.add_node("score_severity", score_severity_node)
    graph.add_node("generate_summary", generate_summary_node)
    graph.add_node("assemble_output", assemble_output)

    graph.set_entry_point("classify_risk")
    graph.add_edge("classify_risk", "extract_entities")
    graph.add_edge("extract_entities", "analyze_sentiment")
    graph.add_edge("analyze_sentiment", "score_severity")
    graph.add_edge("score_severity", "generate_summary")
    graph.add_edge("generate_summary", "assemble_output")
    graph.add_edge("assemble_output", END)

    return graph
