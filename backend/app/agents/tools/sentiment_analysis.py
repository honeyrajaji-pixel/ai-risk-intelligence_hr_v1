"""Sentiment analysis tool for specialist agents."""

import structlog

from app.agents.llm import call_llm

logger = structlog.get_logger()


def analyze_sentiment(title: str, content: str, prompt_template: str, metadata: dict | None = None) -> float:
    """Analyze sentiment of a signal using LLM. Returns -1.0 to 1.0."""
    format_args = {"title": title, "content": content[:3000]}
    if metadata:
        format_args["metadata"] = str(metadata)[:1000]

    prompt = prompt_template.format(**format_args)
    result = call_llm(prompt)

    sentiment = float(result.get("sentiment", 0.0))
    sentiment = max(-1.0, min(1.0, sentiment))

    logger.info("sentiment_analyzed", sentiment=sentiment)
    return sentiment
