"""Backfill subcategories for existing RiskItem records.

Sends a lightweight classify-only prompt to GPT-4o-mini with the risk's
category, title, and summary to assign subcategory + tags.

Usage:
    python -m app.scripts.backfill_subcategories
    python -m app.scripts.backfill_subcategories --limit 50 --dry-run
    python -m app.scripts.backfill_subcategories --batch-size 25
"""

import argparse
import json
import sys
import time

import structlog
from sqlalchemy import select, func

from app.config import get_settings
from app.core.database import SyncSessionLocal
from app.models.risk import RiskItem
from app.agents.llm import call_llm
from app.agents.prompts import SUBCATEGORY_VOCABULARY

logger = structlog.get_logger()
settings = get_settings()

BACKFILL_PROMPT = """You are a risk classification specialist.

Given the risk category, title, and summary below, assign the most appropriate
subcategory slug and up to 4 additional tags from the known vocabulary.

Category: {category}
Title: {title}
Summary: {summary}

{subcategory_vocab}

Respond with valid JSON:
{{
    "subcategory": "best_matching_slug",
    "tags": ["tag1", "tag2"]
}}"""


def backfill(
    limit: int | None = None,
    batch_size: int = 50,
    dry_run: bool = False,
) -> dict:
    """Backfill subcategory and tags for RiskItem records where subcategory IS NULL."""

    session = SyncSessionLocal()
    stats = {"total_found": 0, "processed": 0, "errors": 0, "skipped": 0}

    try:
        # Count how many need backfilling
        count_q = select(func.count(RiskItem.id)).where(RiskItem.subcategory.is_(None))
        total_null = session.execute(count_q).scalar()
        stats["total_found"] = total_null
        logger.info("backfill_start", total_null=total_null, limit=limit, dry_run=dry_run)

        if total_null == 0:
            logger.info("backfill_nothing_to_do")
            return stats

        effective_limit = min(limit, total_null) if limit else total_null
        offset = 0

        while offset < effective_limit:
            current_batch = min(batch_size, effective_limit - offset)
            query = (
                select(RiskItem)
                .where(RiskItem.subcategory.is_(None))
                .order_by(RiskItem.created_at.desc())
                .offset(0)  # Always 0 because processed items drop out of the NULL filter
                .limit(current_batch)
            )
            result = session.execute(query)
            risks = result.scalars().all()

            if not risks:
                break

            logger.info("backfill_batch", batch_offset=offset, batch_size=len(risks))

            for risk in risks:
                try:
                    prompt = BACKFILL_PROMPT.format(
                        category=risk.category.value if hasattr(risk.category, "value") else risk.category,
                        title=risk.title or "",
                        summary=(risk.summary or "")[:500],
                        subcategory_vocab=SUBCATEGORY_VOCABULARY,
                    )

                    llm_result = call_llm(prompt, temperature=0.0, max_tokens=256)

                    subcategory = llm_result.get("subcategory")
                    tags = llm_result.get("tags", [])

                    if not isinstance(tags, list):
                        tags = []

                    # Validate subcategory is a non-empty string
                    if not subcategory or not isinstance(subcategory, str):
                        logger.warning(
                            "backfill_no_subcategory",
                            risk_id=str(risk.id),
                            llm_result=llm_result,
                        )
                        stats["skipped"] += 1
                        offset += 1
                        continue

                    if dry_run:
                        logger.info(
                            "backfill_dry_run",
                            risk_id=str(risk.id),
                            title=risk.title[:60],
                            category=risk.category.value if hasattr(risk.category, "value") else risk.category,
                            subcategory=subcategory,
                            tags=tags,
                        )
                    else:
                        risk.subcategory = subcategory
                        risk.tags_json = tags
                        session.commit()
                        logger.info(
                            "backfill_updated",
                            risk_id=str(risk.id),
                            subcategory=subcategory,
                            tags=tags,
                        )

                    stats["processed"] += 1
                    offset += 1

                except Exception as e:
                    logger.error(
                        "backfill_item_error",
                        risk_id=str(risk.id),
                        error=str(e),
                    )
                    stats["errors"] += 1
                    offset += 1
                    # Brief pause on error to avoid hammering
                    time.sleep(1)

            # Rate-limit: small pause between batches
            if offset < effective_limit:
                time.sleep(0.5)

    finally:
        session.close()

    logger.info("backfill_complete", **stats)
    return stats


def main():
    parser = argparse.ArgumentParser(description="Backfill subcategories for risk items")
    parser.add_argument("--limit", type=int, default=None, help="Max items to process (default: all)")
    parser.add_argument("--batch-size", type=int, default=50, help="Batch size (default: 50)")
    parser.add_argument("--dry-run", action="store_true", help="Print results without writing to DB")
    args = parser.parse_args()

    print(f"Backfill subcategories — limit={args.limit}, batch_size={args.batch_size}, dry_run={args.dry_run}")
    stats = backfill(limit=args.limit, batch_size=args.batch_size, dry_run=args.dry_run)
    print(f"\nDone! {json.dumps(stats, indent=2)}")


if __name__ == "__main__":
    main()
