"""Seed the regulations table.

Usage:
    python -m app.scripts.seed_regulations
"""

from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.regulation import Regulation


REGULATIONS = [
    {"code": "BASEL3_P1_CREDIT", "name": "Basel III Pillar 1 -- Credit Risk", "jurisdiction": "international", "applicable_categories": ["credit"], "key_requirements": ["Risk-weighted assets calculation", "Credit risk mitigation techniques", "Standardised/IRB approach compliance"]},
    {"code": "BASEL3_P1_MARKET", "name": "Basel III Pillar 1 -- Market Risk", "jurisdiction": "international", "applicable_categories": ["market"], "key_requirements": ["Trading book capital charge", "Interest rate risk in banking book", "FX risk capital requirements"]},
    {"code": "BASEL3_P1_OPRISK", "name": "Basel III Pillar 1 -- Operational Risk", "jurisdiction": "international", "applicable_categories": ["fraud", "operational", "cyber"], "key_requirements": ["Operational risk capital charge", "Loss data collection", "Business continuity planning"]},
    {"code": "BASEL3_P2", "name": "Basel III Pillar 2 -- ICAAP/SREP", "jurisdiction": "international", "applicable_categories": ["credit", "fraud", "market", "operational", "model", "regulatory", "climate", "cyber"], "key_requirements": ["Internal capital adequacy assessment", "Supervisory review and evaluation", "Risk appetite framework"]},
    {"code": "BASEL3_P3", "name": "Basel III Pillar 3 -- Disclosure", "jurisdiction": "international", "applicable_categories": ["credit", "fraud", "market", "operational", "model", "regulatory", "climate", "cyber"], "key_requirements": ["Public disclosure of risk exposures", "Capital adequacy reporting", "Remuneration disclosure"]},
    {"code": "POPIA_S22", "name": "POPIA Section 22 -- Breach Notification", "jurisdiction": "south_africa", "applicable_categories": ["cyber"], "applicable_subcategories": ["data_breach"], "key_requirements": ["72-hour notification to Information Regulator", "Notify affected data subjects", "Document breach details and response"]},
    {"code": "POPIA_S19", "name": "POPIA Section 19 -- Security Safeguards", "jurisdiction": "south_africa", "applicable_categories": ["cyber", "operational"], "key_requirements": ["Appropriate technical and organisational measures", "Regular security assessments", "Access control and encryption"]},
    {"code": "SARB_D3", "name": "SARB Directive D3 -- Risk Management", "jurisdiction": "south_africa", "applicable_categories": ["credit", "fraud", "market", "operational", "model", "regulatory", "climate", "cyber"], "key_requirements": ["Enterprise risk management framework", "Board risk committee oversight", "Material risk event reporting"]},
    {"code": "SARB_D7", "name": "SARB Directive D7 -- Interest Rate Risk", "jurisdiction": "south_africa", "applicable_categories": ["market"], "applicable_subcategories": ["interest_rate_risk", "fx_risk"], "key_requirements": ["Interest rate risk in banking book management", "Rate sensitivity analysis", "Hedging strategy documentation"]},
    {"code": "FIC_ACT", "name": "Financial Intelligence Centre Act -- AML/CFT", "jurisdiction": "south_africa", "applicable_categories": ["fraud"], "applicable_subcategories": ["money_laundering", "sanctions_evasion"], "key_requirements": ["Customer due diligence", "Suspicious transaction reporting", "Record keeping obligations"]},
    {"code": "FATF_R20", "name": "FATF Recommendation 20 -- Suspicious Transactions", "jurisdiction": "international", "applicable_categories": ["fraud"], "key_requirements": ["Suspicious activity reporting", "Transaction monitoring", "Cross-border cooperation"]},
    {"code": "KING_IV", "name": "King IV -- Corporate Governance", "jurisdiction": "south_africa", "applicable_categories": ["operational", "regulatory"], "key_requirements": ["Board governance structures", "Integrated reporting", "Stakeholder relationship management"]},
    {"code": "NCA", "name": "National Credit Act -- Consumer Credit", "jurisdiction": "south_africa", "applicable_categories": ["credit"], "applicable_subcategories": ["consumer_stress", "npl_increase"], "key_requirements": ["Affordability assessment", "Reckless lending provisions", "Debt counselling obligations"]},
    {"code": "COFI", "name": "Conduct of Financial Institutions Bill", "jurisdiction": "south_africa", "applicable_categories": ["regulatory", "operational"], "key_requirements": ["Treating customers fairly", "Product governance", "Conduct risk management"]},
    {"code": "SARB_AI", "name": "SARB AI Governance Framework (2026)", "jurisdiction": "south_africa", "applicable_categories": ["model"], "applicable_subcategories": ["ai_risk", "model_drift"], "key_requirements": ["AI model risk management", "Explainability requirements", "Bias detection and mitigation"]},
]


def seed() -> dict:
    """Insert seed regulations (idempotent by code)."""

    session = SyncSessionLocal()
    stats = {"created": 0, "skipped": 0}

    try:
        for reg_data in REGULATIONS:
            existing = session.execute(
                select(Regulation).where(Regulation.code == reg_data["code"])
            ).scalar_one_or_none()

            if existing:
                stats["skipped"] += 1
                print(f"  Regulation '{reg_data['code']}' already exists, skipping.")
                continue

            regulation = Regulation(
                code=reg_data["code"],
                name=reg_data["name"],
                jurisdiction=reg_data["jurisdiction"],
                applicable_categories=reg_data["applicable_categories"],
                applicable_subcategories=reg_data.get("applicable_subcategories"),
                key_requirements=reg_data.get("key_requirements"),
                is_active=True,
            )
            session.add(regulation)
            stats["created"] += 1
            print(f"  Created regulation '{reg_data['code']}'")

        session.commit()

    except Exception as e:
        session.rollback()
        print(f"ERROR: {e}")
        raise
    finally:
        session.close()

    return stats


def main():
    print("Seeding regulations...")
    stats = seed()
    print(f"\nDone! Created {stats['created']} regulations.")
    if stats["skipped"]:
        print(f"Skipped {stats['skipped']} existing regulations.")


if __name__ == "__main__":
    main()
