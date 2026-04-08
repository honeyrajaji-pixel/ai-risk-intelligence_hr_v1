"""Entity extraction tool for specialist agents."""

import structlog

from app.agents.llm import call_llm
from app.agents.state import ExtractedEntity

logger = structlog.get_logger()


def extract_entities(title: str, content: str, prompt_template: str, metadata: dict | None = None) -> list[ExtractedEntity]:
    """Extract entities from a signal using LLM."""
    format_args = {"title": title, "content": content[:3000]}
    if metadata:
        format_args["metadata"] = str(metadata)[:1000]

    prompt = prompt_template.format(**format_args)
    result = call_llm(prompt)

    entities = []
    for e in result.get("entities", []):
        entities.append(ExtractedEntity(
            name=e.get("name", "Unknown"),
            type=e.get("type", "company"),
            relevance=float(e.get("relevance", 0.5)),
        ))

    logger.info("entities_extracted", count=len(entities))
    return entities
