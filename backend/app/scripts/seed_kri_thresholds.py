"""Seed KRI thresholds for each domain.

Usage:
    python -m app.scripts.seed_kri_thresholds
"""

from datetime import datetime, timezone

from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.domain import Domain
from app.models.kri_threshold import KRIThreshold


SEED_DATA: dict[str, list[dict]] = {
    "retail_banking": [
        {"variable_slug": "arrears_rate", "green_max": 2.5, "amber_max": 3.5, "current_value": 2.8, "unit": "percent"},
        {"variable_slug": "ltv_ratio", "green_max": 80.0, "amber_max": 90.0, "current_value": 76.0, "unit": "percent"},
        {"variable_slug": "affordability_index", "green_max": 70.0, "amber_max": 50.0, "current_value": 68.0, "unit": "percent"},
        {"variable_slug": "card_fraud_rate", "green_max": 0.05, "amber_max": 0.10, "current_value": 0.07, "unit": "percent"},
        {"variable_slug": "npl_ratio", "green_max": 2.0, "amber_max": 3.5, "current_value": 1.9, "unit": "percent"},
        {"variable_slug": "digital_adoption_rate", "green_max": 60.0, "amber_max": 40.0, "current_value": 72.0, "unit": "percent"},
        {"variable_slug": "consumer_confidence", "green_max": 50.0, "amber_max": 35.0, "current_value": 45.0, "unit": "index"},
        {"variable_slug": "branch_footfall", "green_max": 80.0, "amber_max": 60.0, "current_value": 75.0, "unit": "percent"},
    ],
    "corporate_banking": [
        {"variable_slug": "credit_utilisation", "green_max": 70.0, "amber_max": 85.0, "current_value": 65.0, "unit": "percent"},
        {"variable_slug": "covenant_breach_rate", "green_max": 3.0, "amber_max": 5.0, "current_value": 2.1, "unit": "percent"},
        {"variable_slug": "sector_concentration", "green_max": 25.0, "amber_max": 35.0, "current_value": 22.0, "unit": "percent"},
        {"variable_slug": "corporate_default_rate", "green_max": 1.5, "amber_max": 3.0, "current_value": 1.2, "unit": "percent"},
    ],
    "insurance": [
        {"variable_slug": "claims_ratio", "green_max": 65.0, "amber_max": 75.0, "current_value": 62.0, "unit": "percent"},
        {"variable_slug": "combined_ratio", "green_max": 95.0, "amber_max": 100.0, "current_value": 92.0, "unit": "percent"},
        {"variable_slug": "policy_lapse_rate", "green_max": 8.0, "amber_max": 12.0, "current_value": 7.5, "unit": "percent"},
        {"variable_slug": "reserve_adequacy", "green_max": 110.0, "amber_max": 100.0, "current_value": 115.0, "unit": "percent"},
    ],
    "wealth_management": [
        {"variable_slug": "aum_volatility", "green_max": 12.0, "amber_max": 18.0, "current_value": 10.5, "unit": "percent"},
        {"variable_slug": "client_attrition", "green_max": 5.0, "amber_max": 8.0, "current_value": 4.2, "unit": "percent"},
        {"variable_slug": "fee_compression_rate", "green_max": 10.0, "amber_max": 15.0, "current_value": 8.0, "unit": "percent"},
    ],
    "treasury": [
        {"variable_slug": "fx_exposure", "green_max": 15.0, "amber_max": 25.0, "current_value": 12.0, "unit": "percent"},
        {"variable_slug": "interest_rate_gap", "green_max": 2.0, "amber_max": 3.5, "current_value": 1.8, "unit": "percent"},
        {"variable_slug": "liquidity_coverage_ratio", "green_max": 120.0, "amber_max": 100.0, "current_value": 135.0, "unit": "percent"},
        {"variable_slug": "counterparty_risk", "green_max": 5.0, "amber_max": 10.0, "current_value": 4.5, "unit": "percent"},
        {"variable_slug": "funding_cost", "green_max": 5.0, "amber_max": 7.0, "current_value": 4.8, "unit": "percent"},
    ],
}


def seed() -> dict:
    """Insert seed KRI thresholds (idempotent by domain + variable_slug)."""

    session = SyncSessionLocal()
    stats = {"created": 0, "skipped": 0}
    now = datetime.now(timezone.utc)

    try:
        for domain_slug, thresholds in SEED_DATA.items():
            domain = session.execute(
                select(Domain).where(Domain.slug == domain_slug)
            ).scalar_one_or_none()

            if not domain:
                print(f"  WARNING: Domain '{domain_slug}' not found, skipping its thresholds.")
                stats["skipped"] += len(thresholds)
                continue

            for t in thresholds:
                existing = session.execute(
                    select(KRIThreshold).where(
                        KRIThreshold.domain_id == domain.id,
                        KRIThreshold.variable_slug == t["variable_slug"],
                    )
                ).scalar_one_or_none()

                if existing:
                    stats["skipped"] += 1
                    continue

                row = KRIThreshold(
                    domain_id=domain.id,
                    variable_slug=t["variable_slug"],
                    green_max=t["green_max"],
                    amber_max=t["amber_max"],
                    current_value=t["current_value"],
                    unit=t["unit"],
                    last_updated=now,
                )
                session.add(row)
                stats["created"] += 1

        session.commit()

    except Exception as e:
        session.rollback()
        print(f"ERROR: {e}")
        raise
    finally:
        session.close()

    return stats


def main():
    print("Seeding KRI thresholds...")
    stats = seed()
    print(f"\nDone! Created {stats['created']} thresholds.")
    if stats["skipped"]:
        print(f"Skipped {stats['skipped']} existing thresholds.")


if __name__ == "__main__":
    main()
