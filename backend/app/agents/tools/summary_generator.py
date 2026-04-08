"""Summary generation tool for specialist agents."""

import structlog

from app.agents.llm import call_llm

logger = structlog.get_logger()


def generate_summary(
    title: str,
    content: str,
    category: str,
    severity: int,
    entities: list,
    sentiment: float,
    prompt_template: str,
) -> str:
    """Generate executive summary for a risk signal."""
    entities_str = ", ".join(e.get("name", e["name"]) if isinstance(e, dict) else str(e) for e in entities[:10])

    prompt = prompt_template.format(
        title=title,
        content=content[:3000],
        category=category,
        severity=severity,
        entities=entities_str,
        sentiment=sentiment,
    )
    result = call_llm(prompt)

    summary = result.get("summary", f"Risk signal: {title}")
    logger.info("summary_generated", length=len(summary))
    return summary
