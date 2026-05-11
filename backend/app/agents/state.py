"""Shared state definitions for LangGraph multi-agent system."""

from typing import Annotated, TypedDict
from operator import add


class ExtractedEntity(TypedDict):
    name: str
    type: str  # "company", "regulation", "region", "industry", "person"
    relevance: float  # 0.0 - 1.0


class AgentResult(TypedDict):
    risk_category: str
    severity: int  # 1-10
    confidence: float  # 0.0-1.0
    summary: str
    entities: list[ExtractedEntity]
    regions: list[str]
    sentiment: float  # -1.0 to 1.0
    alert_level: str  # "info", "warning", "critical"
    agent_name: str
    reasoning: str
    subcategory: str | None  # risk theme / subcategory slug
    tags: list[str]  # additional risk theme tags


class OrchestratorState(TypedDict):
    """Top-level orchestrator graph state."""
    raw_signal_id: str
    signal_source: str
    signal_title: str
    signal_content: str
    signal_metadata: dict
    signal_published_at: str | None  # ISO 8601 timestamp from source
    route_decision: str
    agent_results: Annotated[list[AgentResult], add]
    final_risk_item: dict | None
    alert_decision: str | None
    impact_assessment: str
    recommended_actions: list
    urgency: str
    error: str | None
    domain_scores: dict  # {"retail_banking": 8, "corporate_banking": 5, ...}
    domain_impacts: dict  # {"retail_banking": [{"variable": ..., "direction": ..., ...}]}


class SpecialistState(TypedDict):
    """Shared state for all specialist subgraphs."""
    signal_title: str
    signal_content: str
    signal_metadata: dict
    classification_result: dict | None
    entity_extraction_result: list[ExtractedEntity] | None
    sentiment_result: float | None
    severity_result: int | None
    summary_result: str | None
    final_output: AgentResult | None
