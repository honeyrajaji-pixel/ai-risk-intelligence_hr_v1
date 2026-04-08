"""Daily digest generation service."""

import json
import structlog
from datetime import date, datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy.orm import Session
from sqlalchemy import select, func, desc

from app.models.risk import RiskItem
from app.models.alert import Alert
from app.models.signal import RawSignal
from app.models.digest import DailyDigest
from app.config import get_settings

logger = structlog.get_logger()
settings = get_settings()


def generate_daily_digest(db: Session, digest_date: date | None = None) -> dict:
    """Generate or regenerate the daily digest for a given date.

    Uses UTC date (not local system time) to match DB timestamps.
    If no data exists for the target date, falls back to a 7-day lookback
    window so the digest always surfaces the most recent intelligence.
    """
    if digest_date is None:
        # Always use UTC date to match stored UTC timestamps
        digest_date = datetime.now(timezone.utc).date()

    start = datetime.combine(digest_date, datetime.min.time()).replace(tzinfo=timezone.utc)
    end = start + timedelta(days=1)

    # Gather stats for the target date
    new_signals = db.execute(
        select(func.count(RawSignal.id))
        .where(RawSignal.created_at >= start, RawSignal.created_at < end)
    ).scalar() or 0

    # Risk items from this date
    risks = db.execute(
        select(RiskItem)
        .where(RiskItem.created_at >= start, RiskItem.created_at < end)
        .order_by(desc(RiskItem.severity))
    ).scalars().all()

    # Critical alerts from this date
    critical_count = db.execute(
        select(func.count(Alert.id))
        .where(Alert.created_at >= start, Alert.created_at < end)
        .where(Alert.level == "critical")
    ).scalar() or 0

    # Fallback: if no data for today, look back up to 7 days
    if new_signals == 0 and len(risks) == 0 and critical_count == 0:
        lookback_start = start - timedelta(days=7)
        logger.info(
            "digest_no_data_today_using_lookback",
            digest_date=str(digest_date),
            lookback_start=str(lookback_start),
        )

        new_signals = db.execute(
            select(func.count(RawSignal.id))
            .where(RawSignal.created_at >= lookback_start, RawSignal.created_at < end)
        ).scalar() or 0

        risks = db.execute(
            select(RiskItem)
            .where(RiskItem.created_at >= lookback_start, RiskItem.created_at < end)
            .order_by(desc(RiskItem.severity))
        ).scalars().all()

        critical_count = db.execute(
            select(func.count(Alert.id))
            .where(Alert.created_at >= lookback_start, Alert.created_at < end)
            .where(Alert.level == "critical")
        ).scalar() or 0

    # Category breakdown
    category_breakdown = {}
    for risk in risks:
        cat = risk.category.value
        if cat not in category_breakdown:
            category_breakdown[cat] = {"count": 0, "total_severity": 0}
        category_breakdown[cat]["count"] += 1
        category_breakdown[cat]["total_severity"] += risk.severity

    for cat in category_breakdown:
        count = category_breakdown[cat]["count"]
        category_breakdown[cat]["avg_severity"] = round(
            category_breakdown[cat]["total_severity"] / count, 1
        ) if count > 0 else 0
        del category_breakdown[cat]["total_severity"]

    # Top risks
    top_risks = [
        {
            "id": str(r.id),
            "title": r.title,
            "category": r.category.value,
            "severity": r.severity,
            "summary": r.summary[:200],
        }
        for r in risks[:10]
    ]

    # Generate summary using LLM if available
    summary = _generate_summary_text(digest_date, new_signals, len(risks), critical_count, category_breakdown, top_risks)

    # Upsert digest
    existing = db.execute(
        select(DailyDigest).where(DailyDigest.digest_date == digest_date)
    ).scalar_one_or_none()

    if existing:
        existing.summary = summary
        existing.top_risks_json = top_risks
        existing.category_breakdown_json = category_breakdown
        existing.new_signals_count = new_signals
        existing.critical_alerts_count = critical_count
    else:
        digest = DailyDigest(
            id=uuid4(),
            digest_date=digest_date,
            summary=summary,
            top_risks_json=top_risks,
            category_breakdown_json=category_breakdown,
            new_signals_count=new_signals,
            critical_alerts_count=critical_count,
        )
        db.add(digest)

    db.commit()

    logger.info(
        "digest_generated",
        date=str(digest_date),
        signals=new_signals,
        risks=len(risks),
        critical=critical_count,
    )

    return {
        "digest_date": str(digest_date),
        "new_signals": new_signals,
        "risks_count": len(risks),
        "critical_alerts": critical_count,
        "categories": len(category_breakdown),
    }


def _generate_summary_text(
    digest_date: date,
    new_signals: int,
    risks_count: int,
    critical_count: int,
    category_breakdown: dict,
    top_risks: list,
) -> str:
    """Generate a human-readable digest summary."""
    if settings.OPENAI_API_KEY:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.OPENAI_API_KEY)

            context = f"""
Date: {digest_date}
New signals: {new_signals}
Risks identified: {risks_count}
Critical alerts: {critical_count}
Category breakdown: {json.dumps(category_breakdown)}
Top risks: {json.dumps(top_risks[:5])}
"""
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL_BULK,
                messages=[
                    {
                        "role": "system",
                        "content": "You are a risk intelligence analyst. Write a concise daily risk digest (3-5 sentences) summarizing the day's risk landscape for senior bank executives.",
                    },
                    {"role": "user", "content": f"Generate the daily risk digest:\n{context}"},
                ],
                temperature=0.3,
                max_tokens=300,
            )
            return response.choices[0].message.content or ""
        except Exception as e:
            logger.warning("llm_digest_failed", error=str(e))

    # Fallback: template-based summary
    top_cats = sorted(category_breakdown.items(), key=lambda x: x[1]["count"], reverse=True)
    cat_text = ", ".join(f"{c} ({d['count']})" for c, d in top_cats[:3])

    return (
        f"Daily Risk Digest for {digest_date}: "
        f"{new_signals} new signals processed, yielding {risks_count} risk items. "
        f"{critical_count} critical alerts raised. "
        f"Top risk categories: {cat_text}. "
        + (f"Highest severity risk: {top_risks[0]['title']} ({top_risks[0]['severity']}/10)." if top_risks else "")
    )
