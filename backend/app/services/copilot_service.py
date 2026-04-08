"""Copilot service — RAG-powered risk analysis assistant."""

import json
import structlog
from typing import AsyncGenerator

from openai import OpenAI
from sqlalchemy.orm import Session
from sqlalchemy import select, func, desc

from app.config import get_settings
from app.models.risk import RiskItem, RiskCategory
from app.models.alert import Alert
from app.models.signal import RawSignal

logger = structlog.get_logger()
settings = get_settings()

COPILOT_SYSTEM_PROMPT = """You are an AI Risk Intelligence Copilot for a banking and insurance risk platform.
You help risk professionals understand their risk landscape by:
- Analyzing current risk trends and patterns
- Explaining specific risk items and their implications
- Providing context from the knowledge graph (entity relationships, correlations)
- Offering actionable recommendations

You have access to:
- Risk items database with severity scores, categories, entities, and regions
- Knowledge graph showing entity relationships and risk correlations
- Historical signal data from RSS feeds, news, and internal systems

When answering:
- Be concise and actionable
- Reference specific data when available
- Use risk management terminology appropriate for banking/insurance professionals
- If you don't have enough data, say so honestly

Context from the risk database:
{context}
"""


def _build_context(db: Session, query: str) -> str:
    """Build context from database for the copilot to use."""
    context_parts = []

    # 1. Get recent high-severity risks
    recent_risks = db.execute(
        select(RiskItem)
        .where(RiskItem.severity >= 5)
        .order_by(desc(RiskItem.created_at))
        .limit(10)
    ).scalars().all()

    if recent_risks:
        context_parts.append("## Recent High-Severity Risks:")
        for r in recent_risks:
            context_parts.append(
                f"- [{r.category.value}] Severity {r.severity}/10: {r.title}\n  Summary: {r.summary[:200]}"
            )

    # 2. Get risk category breakdown
    category_counts = db.execute(
        select(
            RiskItem.category,
            func.count(RiskItem.id).label("count"),
            func.avg(RiskItem.severity).label("avg_sev"),
        )
        .group_by(RiskItem.category)
        .order_by(desc("count"))
    ).all()

    if category_counts:
        context_parts.append("\n## Risk Category Breakdown:")
        for cat, count, avg_sev in category_counts:
            context_parts.append(
                f"- {cat.value if hasattr(cat, 'value') else cat}: {count} risks, avg severity {avg_sev:.1f}"
            )

    # 3. Get active critical alerts
    critical_alerts = db.execute(
        select(Alert)
        .where(Alert.level == "critical")
        .where(Alert.status.in_(["new", "acknowledged", "investigating"]))
        .order_by(desc(Alert.created_at))
        .limit(5)
    ).scalars().all()

    if critical_alerts:
        context_parts.append("\n## Active Critical Alerts:")
        for a in critical_alerts:
            context_parts.append(f"- [{a.status}] {a.title}: {a.description[:150]}")

    # 4. Semantic search in Qdrant if API key available
    if settings.OPENAI_API_KEY and query:
        try:
            from app.vector.embeddings import get_embedding
            from app.vector.client import get_qdrant_client

            embedding = get_embedding(query)
            client = get_qdrant_client()

            results = client.search(
                collection_name="risk_signals",
                query_vector=embedding,
                limit=5,
            )

            if results:
                context_parts.append("\n## Semantically Related Risks:")
                for r in results:
                    payload = r.payload or {}
                    context_parts.append(
                        f"- [{payload.get('category', 'unknown')}] Score {r.score:.2f}: {payload.get('title', 'N/A')}"
                    )
        except Exception as e:
            logger.debug("qdrant_search_skipped", error=str(e))

    # 5. Total signal count
    signal_count = db.execute(select(func.count(RawSignal.id))).scalar() or 0
    risk_count = db.execute(select(func.count(RiskItem.id))).scalar() or 0
    context_parts.append(f"\n## Platform Stats: {signal_count} signals ingested, {risk_count} risks identified")

    return "\n".join(context_parts) if context_parts else "No risk data available yet."


async def generate_copilot_response(
    message: str,
    db: Session,
) -> AsyncGenerator[str, None]:
    """Generate streaming copilot response using RAG."""
    context = _build_context(db, message)

    system_prompt = COPILOT_SYSTEM_PROMPT.format(context=context)

    client = OpenAI(api_key=settings.OPENAI_API_KEY)

    try:
        stream = client.chat.completions.create(
            model=settings.OPENAI_MODEL_COMPLEX,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": message},
            ],
            temperature=0.3,
            max_tokens=1024,
            stream=True,
        )

        for chunk in stream:
            if chunk.choices[0].delta.content:
                yield chunk.choices[0].delta.content

    except Exception as e:
        logger.error("copilot_response_failed", error=str(e))
        yield f"I apologize, but I encountered an error: {str(e)}. Please ensure the OpenAI API key is configured."


def generate_copilot_response_sync(message: str, db: Session) -> str:
    """Non-streaming copilot response for simple queries."""
    context = _build_context(db, message)
    system_prompt = COPILOT_SYSTEM_PROMPT.format(context=context)

    client = OpenAI(api_key=settings.OPENAI_API_KEY)

    try:
        response = client.chat.completions.create(
            model=settings.OPENAI_MODEL_COMPLEX,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": message},
            ],
            temperature=0.3,
            max_tokens=1024,
        )
        return response.choices[0].message.content or "No response generated."
    except Exception as e:
        return f"Error: {str(e)}. Please ensure the OpenAI API key is configured."
