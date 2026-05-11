"""Run domain score backfill in continuous batches until all risks are processed."""

import time
from sqlalchemy import select, func
from app.core.database import SyncSessionLocal
from app.models.risk import RiskItem
from app.scripts.backfill_domain_scores import backfill


def remaining_count():
    db = SyncSessionLocal()
    try:
        return db.query(func.count(RiskItem.id)).filter(
            RiskItem.domain_scores_json.is_(None)
        ).scalar()
    finally:
        db.close()


if __name__ == "__main__":
    batch_size = 50
    batch_num = 0

    while True:
        left = remaining_count()
        if left == 0:
            print("\nAll risks have been backfilled!")
            break

        batch_num += 1
        print(f"\n{'='*60}")
        print(f"BATCH {batch_num} — {left} risks remaining, processing {min(batch_size, left)}")
        print(f"{'='*60}")

        try:
            backfill(limit=batch_size)
        except Exception as e:
            print(f"Batch error: {e}")
            print("Waiting 10s before retrying...")
            time.sleep(10)
            continue

        # Brief pause between batches
        time.sleep(3)
