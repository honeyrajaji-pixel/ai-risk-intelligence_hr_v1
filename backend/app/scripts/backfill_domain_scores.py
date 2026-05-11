"""Backfill existing risks with domain severity scores and micro variable impacts."""

import argparse
import time
import structlog
from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.risk import RiskItem
from app.agents.orchestrator import generate_domain_analysis

logger = structlog.get_logger()


def backfill(limit: int = 20, dry_run: bool = False):
    db = SyncSessionLocal()
    try:
        # Get risks without domain scores
        risks = db.execute(
            select(RiskItem)
            .where(RiskItem.domain_scores_json.is_(None))
            .order_by(RiskItem.severity.desc())  # Prioritize high-severity
            .limit(limit)
        ).scalars().all()

        total = len(risks)
        print(f"Found {total} risks without domain scores (limit: {limit})")

        if total == 0:
            print("Nothing to backfill.")
            return

        processed = 0
        errors = 0

        for i, risk in enumerate(risks):
            print(f"\n[{i+1}/{total}] Processing: {risk.title[:60]}... (severity: {risk.severity})")

            # Build a minimal state dict for the domain analysis function
            state = {
                "final_risk_item": {
                    "title": risk.title,
                    "category": risk.category.value if hasattr(risk.category, "value") else str(risk.category),
                    "severity": risk.severity,
                    "summary": risk.summary or "",
                    "entities": risk.entities_json or [],
                    "regions": risk.regions_json or [],
                },
                "signal_title": risk.title,
            }

            try:
                result = generate_domain_analysis(state)
                domain_scores = result.get("domain_scores", {})
                domain_impacts = result.get("domain_impacts", {})

                if dry_run:
                    print(f"  [DRY RUN] Would set scores: {domain_scores}")
                    print(f"  [DRY RUN] Impact domains: {list(domain_impacts.keys())}")
                else:
                    risk.domain_scores_json = domain_scores
                    risk.domain_impacts_json = domain_impacts
                    db.commit()
                    print(f"  Scores: {domain_scores}")

                processed += 1

            except Exception as e:
                errors += 1
                print(f"  ERROR: {str(e)[:100]}")
                logger.warning("backfill_error", risk_id=str(risk.id), error=str(e))

            # Rate limit: pause between batches of 5
            if (i + 1) % 5 == 0 and i < total - 1:
                print(f"\n  -- Pausing 2s (rate limit) after batch of 5 --")
                time.sleep(2)

        print(f"\nBackfill complete: {processed} processed, {errors} errors out of {total}")

    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Backfill domain scores for existing risks")
    parser.add_argument("--limit", type=int, default=20, help="Max risks to process (default: 20)")
    parser.add_argument("--dry-run", action="store_true", help="Preview without writing to DB")
    args = parser.parse_args()

    backfill(limit=args.limit, dry_run=args.dry_run)
