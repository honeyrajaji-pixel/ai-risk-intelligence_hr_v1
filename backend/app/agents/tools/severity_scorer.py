"""Severity scoring tool for specialist agents."""

import structlog

from app.agents.llm import call_llm

logger = structlog.get_logger()


def score_severity(
    title: str,
    content: str,
    category: str,
    entities: list,
    sentiment: float,
    prompt_template: str,
    metadata: dict | None = None,
) -> int:
    """Score severity of a risk signal (1-10)."""
    entities_str = ", ".join(e.get("name", e["name"]) if isinstance(e, dict) else e.get("name", "") for e in entities[:10])

    format_args = {
        "title": title,
        "content": content[:3000],
        "category": category,
        "entities": entities_str,
        "sentiment": sentiment,
    }
    if metadata:
        format_args["metadata"] = str(metadata)[:1000]

    prompt = prompt_template.format(**format_args)
    result = call_llm(prompt)

    severity = int(result.get("severity", 5))
    severity = max(1, min(10, severity))

    logger.info("severity_scored", severity=severity)
    return severity
