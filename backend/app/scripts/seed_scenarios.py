"""Seed the scenarios table with template scenarios.

Usage:
    python -m app.scripts.seed_scenarios
"""

from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.scenario import Scenario


SCENARIOS = [
    {"name": "SARB Rate Hike +25bps", "trigger_type": "rate_change", "trigger_params": {"direction": "increase", "magnitude": 25, "unit": "bps"}, "search_keywords": ["interest rate", "SARB", "repo rate", "monetary policy", "rate hike"], "search_categories": ["market", "credit"]},
    {"name": "SARB Rate Hike +100bps", "trigger_type": "rate_change", "trigger_params": {"direction": "increase", "magnitude": 100, "unit": "bps"}, "search_keywords": ["interest rate", "SARB", "repo rate", "monetary policy", "rate hike"], "search_categories": ["market", "credit"]},
    {"name": "ZAR Depreciation -10%", "trigger_type": "currency_shock", "trigger_params": {"direction": "decrease", "magnitude": 10, "unit": "percent"}, "search_keywords": ["rand", "ZAR", "currency", "exchange rate", "depreciation"], "search_categories": ["market"]},
    {"name": "ZAR Depreciation -20%", "trigger_type": "currency_shock", "trigger_params": {"direction": "decrease", "magnitude": 20, "unit": "percent"}, "search_keywords": ["rand", "ZAR", "currency", "exchange rate", "depreciation"], "search_categories": ["market"]},
    {"name": "Major Cyber Breach", "trigger_type": "cyber_breach", "trigger_params": {"severity": "critical"}, "search_keywords": ["cyber", "data breach", "ransomware", "POPIA", "hack", "security incident"], "search_categories": ["cyber", "operational"]},
    {"name": "Credit Deterioration", "trigger_type": "credit_event", "trigger_params": {"direction": "increase", "magnitude": 50, "unit": "percent_change"}, "search_keywords": ["NPL", "default", "arrears", "credit quality", "impairment", "write-off"], "search_categories": ["credit"]},
    {"name": "Load Shedding Stage 6", "trigger_type": "custom", "trigger_params": {"event": "load_shedding", "stage": 6}, "search_keywords": ["load shedding", "Eskom", "power", "electricity", "infrastructure", "outage"], "search_categories": ["operational"]},
    {"name": "FATF Grey List Re-entry", "trigger_type": "regulatory_change", "trigger_params": {"body": "FATF", "action": "grey_list"}, "search_keywords": ["FATF", "grey list", "AML", "money laundering", "FIC", "compliance"], "search_categories": ["regulatory"]},
]


def seed() -> dict:
    """Insert seed scenario templates (idempotent by name)."""

    session = SyncSessionLocal()
    stats = {"created": 0, "skipped": 0}

    try:
        for sc_data in SCENARIOS:
            existing = session.execute(
                select(Scenario).where(Scenario.name == sc_data["name"])
            ).scalar_one_or_none()

            if existing:
                stats["skipped"] += 1
                print(f"  Scenario '{sc_data['name']}' already exists, skipping.")
                continue

            scenario = Scenario(
                name=sc_data["name"],
                trigger_type=sc_data["trigger_type"],
                trigger_params=sc_data.get("trigger_params"),
                search_keywords=sc_data["search_keywords"],
                search_categories=sc_data.get("search_categories"),
                is_template=True,
            )
            session.add(scenario)
            stats["created"] += 1
            print(f"  Created scenario '{sc_data['name']}'")

        session.commit()

    except Exception as e:
        session.rollback()
        print(f"ERROR: {e}")
        raise
    finally:
        session.close()

    return stats


def main():
    print("Seeding scenario templates...")
    stats = seed()
    print(f"\nDone! Created {stats['created']} scenarios.")
    if stats["skipped"]:
        print(f"Skipped {stats['skipped']} existing scenarios.")


if __name__ == "__main__":
    main()
