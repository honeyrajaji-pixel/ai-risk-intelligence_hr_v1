"""Regulatory Analyst specialist agent."""

from app.agents.specialist_base import build_specialist_graph
from app.agents.prompts.regulatory_analyst import (
    CLASSIFY_RISK_PROMPT,
    EXTRACT_ENTITIES_PROMPT,
    ANALYZE_SENTIMENT_PROMPT,
    SCORE_SEVERITY_PROMPT,
    GENERATE_SUMMARY_PROMPT,
)

regulatory_analyst_graph = build_specialist_graph(
    agent_name="regulatory_analyst",
    classify_prompt=CLASSIFY_RISK_PROMPT,
    entity_prompt=EXTRACT_ENTITIES_PROMPT,
    sentiment_prompt=ANALYZE_SENTIMENT_PROMPT,
    severity_prompt=SCORE_SEVERITY_PROMPT,
    summary_prompt=GENERATE_SUMMARY_PROMPT,
    default_category="regulatory",
)

regulatory_analyst_app = regulatory_analyst_graph.compile()
