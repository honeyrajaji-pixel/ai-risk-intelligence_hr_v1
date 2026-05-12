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
        {"variable_slug": "arrears_rate", "green_max": 2.5, "amber_max": 3.5, "unit": "percent"},
        {"variable_slug": "ltv_ratio", "green_max": 80.0, "amber_max": 90.0, "unit": "percent"},
        {"variable_slug": "affordability_index", "green_max": 70.0, "amber_max": 50.0, "unit": "percent", "direction": "higher_is_better"},
        {"variable_slug": "card_fraud_rate", "green_max": 0.05, "amber_max": 0.10, "unit": "percent"},
        {"variable_slug": "npl_ratio", "green_max": 2.0, "amber_max": 3.5, "unit": "percent"},
        {"variable_slug": "digital_adoption_rate", "green_max": 60.0, "amber_max": 40.0, "unit": "percent", "direction": "higher_is_better"},
        {"variable_slug": "consumer_confidence", "green_max": 50.0, "amber_max": 35.0, "unit": "index", "direction": "higher_is_better"},
        {"variable_slug": "branch_footfall", "green_max": 80.0, "amber_max": 60.0, "unit": "percent", "direction": "higher_is_better"},
    ],
    "corporate_banking": [
        {"variable_slug": "credit_utilisation", "green_max": 70.0, "amber_max": 85.0, "unit": "percent"},
        {"variable_slug": "covenant_breach_rate", "green_max": 3.0, "amber_max": 5.0, "unit": "percent"},
        {"variable_slug": "sector_concentration", "green_max": 25.0, "amber_max": 35.0, "unit": "percent"},
        {"variable_slug": "corporate_default_rate", "green_max": 1.5, "amber_max": 3.0, "unit": "percent"},
    ],
    "insurance": [
        {"variable_slug": "claims_ratio", "green_max": 65.0, "amber_max": 75.0, "unit": "percent"},
        {"variable_slug": "combined_ratio", "green_max": 95.0, "amber_max": 100.0, "unit": "percent"},
        {"variable_slug": "policy_lapse_rate", "green_max": 8.0, "amber_max": 12.0, "unit": "percent"},
        {"variable_slug": "reserve_adequacy", "green_max": 110.0, "amber_max": 100.0, "unit": "percent", "direction": "higher_is_better"},
        # Backfilled in 2026-05 — net cat PML / shareholder funds.
        {"variable_slug": "catastrophe_exposure", "green_max": 15.0, "amber_max": 22.0, "unit": "percent"},
        # Underwriting margin: positive = profit, negative = loss. Higher is better.
        {"variable_slug": "underwriting_margin", "green_max": 3.0, "amber_max": 0.0, "unit": "percent", "direction": "higher_is_better"},
        # Reinsurance cost as % of GWP — industry-typical 6-9%; firms hard >11%.
        {"variable_slug": "reinsurance_cost", "green_max": 8.0, "amber_max": 11.0, "unit": "percent"},
    ],
    "wealth_management": [
        {"variable_slug": "aum_volatility", "green_max": 12.0, "amber_max": 18.0, "unit": "percent"},
        {"variable_slug": "client_attrition", "green_max": 5.0, "amber_max": 8.0, "unit": "percent"},
        {"variable_slug": "fee_compression_rate", "green_max": 10.0, "amber_max": 15.0, "unit": "percent"},
    ],
    "treasury": [
        {"variable_slug": "fx_exposure", "green_max": 15.0, "amber_max": 25.0, "unit": "percent"},
        {"variable_slug": "interest_rate_gap", "green_max": 2.0, "amber_max": 3.5, "unit": "percent"},
        {"variable_slug": "liquidity_coverage_ratio", "green_max": 120.0, "amber_max": 100.0, "unit": "percent", "direction": "higher_is_better"},
        {"variable_slug": "counterparty_risk", "green_max": 5.0, "amber_max": 10.0, "unit": "percent"},
        {"variable_slug": "funding_cost", "green_max": 5.0, "amber_max": 7.0, "unit": "percent"},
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
                    current_value=None,
                    unit=t["unit"],
                    direction=t.get("direction", "higher_is_worse"),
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
