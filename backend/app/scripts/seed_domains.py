"""Seed the domains and domain_micro_variables tables.

Usage:
    python -m app.scripts.seed_domains
"""

import sys

from sqlalchemy import select

from app.core.database import SyncSessionLocal
from app.models.domain import Domain, DomainMicroVariable


SEED_DATA: list[dict] = [
    {
        "slug": "retail_banking",
        "name": "Retail Banking",
        "description": "Consumer-facing banking services including mortgages, credit cards, personal loans, and deposit accounts.",
        "variables": [
            {
                "slug": "arrears_rate",
                "name": "Arrears Rate",
                "description": "Percentage of loan accounts with payments overdue beyond 30 days.",
                "category": "credit_quality",
            },
            {
                "slug": "ltv_ratio",
                "name": "Loan-to-Value Ratio",
                "description": "Average ratio of outstanding mortgage balance to property valuation.",
                "category": "credit_quality",
            },
            {
                "slug": "affordability_index",
                "name": "Affordability Index",
                "description": "Composite measure of borrower debt-service capacity relative to income.",
                "category": "credit_quality",
            },
            {
                "slug": "card_fraud_rate",
                "name": "Card Fraud Rate",
                "description": "Incidence of fraudulent transactions per thousand card payments.",
                "category": "operational",
            },
            {
                "slug": "npl_ratio",
                "name": "Non-Performing Loan Ratio",
                "description": "Proportion of loans classified as non-performing against total loan book.",
                "category": "credit_quality",
            },
            {
                "slug": "digital_adoption_rate",
                "name": "Digital Adoption Rate",
                "description": "Share of customers actively using digital banking channels.",
                "category": "operational",
            },
            {
                "slug": "consumer_confidence",
                "name": "Consumer Confidence",
                "description": "Index reflecting household sentiment toward personal financial outlook.",
                "category": "market",
            },
            {
                "slug": "branch_footfall",
                "name": "Branch Footfall",
                "description": "Average daily customer visits per branch location.",
                "category": "operational",
            },
        ],
    },
    {
        "slug": "corporate_banking",
        "name": "Corporate Banking",
        "description": "Lending, trade finance, and treasury services for corporate and institutional clients.",
        "variables": [
            {
                "slug": "credit_utilisation",
                "name": "Credit Utilisation",
                "description": "Proportion of committed credit facilities currently drawn down by borrowers.",
                "category": "credit_quality",
            },
            {
                "slug": "covenant_breach_rate",
                "name": "Covenant Breach Rate",
                "description": "Percentage of corporate loans with at least one financial covenant breach.",
                "category": "compliance",
            },
            {
                "slug": "sector_concentration",
                "name": "Sector Concentration",
                "description": "Herfindahl index measuring portfolio exposure concentration across industry sectors.",
                "category": "credit_quality",
            },
            {
                "slug": "trade_finance_volume",
                "name": "Trade Finance Volume",
                "description": "Total value of outstanding trade finance instruments including letters of credit.",
                "category": "performance",
            },
            {
                "slug": "syndication_exposure",
                "name": "Syndication Exposure",
                "description": "Aggregate exposure to syndicated loan facilities as lead or participant.",
                "category": "credit_quality",
            },
            {
                "slug": "corporate_default_rate",
                "name": "Corporate Default Rate",
                "description": "Annualised rate of corporate borrower defaults across the portfolio.",
                "category": "credit_quality",
            },
        ],
    },
    {
        "slug": "insurance",
        "name": "Insurance",
        "description": "Life and general insurance underwriting, claims management, and reinsurance operations.",
        "variables": [
            {
                "slug": "claims_ratio",
                "name": "Claims Ratio",
                "description": "Ratio of claims incurred to premiums earned in a given period.",
                "category": "performance",
            },
            {
                "slug": "combined_ratio",
                "name": "Combined Ratio",
                "description": "Sum of loss ratio and expense ratio indicating underwriting profitability.",
                "category": "performance",
            },
            {
                "slug": "reinsurance_cost",
                "name": "Reinsurance Cost",
                "description": "Cost of reinsurance premiums as a percentage of gross written premium.",
                "category": "pricing",
            },
            {
                "slug": "policy_lapse_rate",
                "name": "Policy Lapse Rate",
                "description": "Percentage of policies not renewed or cancelled before term expiry.",
                "category": "operational",
            },
            {
                "slug": "catastrophe_exposure",
                "name": "Catastrophe Exposure",
                "description": "Estimated maximum loss from a single catastrophic event at a given return period.",
                "category": "market",
            },
            {
                "slug": "reserve_adequacy",
                "name": "Reserve Adequacy",
                "description": "Ratio of actual reserves held to actuarially estimated required reserves.",
                "category": "compliance",
            },
            {
                "slug": "underwriting_margin",
                "name": "Underwriting Margin",
                "description": "Net underwriting profit as a percentage of net earned premium.",
                "category": "performance",
            },
        ],
    },
    {
        "slug": "wealth_management",
        "name": "Wealth Management",
        "description": "Advisory, discretionary portfolio management, and private banking services for high-net-worth clients.",
        "variables": [
            {
                "slug": "aum_volatility",
                "name": "AUM Volatility",
                "description": "Standard deviation of month-over-month changes in assets under management.",
                "category": "market",
            },
            {
                "slug": "client_attrition",
                "name": "Client Attrition",
                "description": "Annual rate of client relationship closures or transfers away.",
                "category": "operational",
            },
            {
                "slug": "portfolio_concentration",
                "name": "Portfolio Concentration",
                "description": "Degree of asset concentration in top holdings across managed portfolios.",
                "category": "market",
            },
            {
                "slug": "regulatory_compliance_cost",
                "name": "Regulatory Compliance Cost",
                "description": "Total spend on regulatory compliance as a percentage of revenue.",
                "category": "compliance",
            },
            {
                "slug": "fee_compression_rate",
                "name": "Fee Compression Rate",
                "description": "Year-over-year decline in average management and advisory fee rates.",
                "category": "pricing",
            },
        ],
    },
    {
        "slug": "treasury",
        "name": "Treasury",
        "description": "Balance-sheet management, funding, liquidity, and market risk operations.",
        "variables": [
            {
                "slug": "fx_exposure",
                "name": "FX Exposure",
                "description": "Net open foreign-exchange position across all currency pairs.",
                "category": "market",
            },
            {
                "slug": "interest_rate_gap",
                "name": "Interest Rate Gap",
                "description": "Mismatch between rate-sensitive assets and liabilities across time buckets.",
                "category": "market",
            },
            {
                "slug": "liquidity_coverage_ratio",
                "name": "Liquidity Coverage Ratio",
                "description": "Ratio of high-quality liquid assets to net cash outflows over 30 days.",
                "category": "compliance",
            },
            {
                "slug": "counterparty_risk",
                "name": "Counterparty Risk",
                "description": "Aggregate credit exposure to derivative and repo counterparties.",
                "category": "credit_quality",
            },
            {
                "slug": "bond_duration",
                "name": "Bond Duration",
                "description": "Weighted-average modified duration of the fixed-income portfolio.",
                "category": "market",
            },
            {
                "slug": "funding_cost",
                "name": "Funding Cost",
                "description": "Blended cost of wholesale and retail funding sources.",
                "category": "pricing",
            },
        ],
    },
]


def seed() -> dict:
    """Insert seed domains and micro-variables (idempotent by slug)."""

    session = SyncSessionLocal()
    stats = {"domains_created": 0, "domains_skipped": 0, "variables_created": 0, "variables_skipped": 0}

    try:
        for domain_data in SEED_DATA:
            existing = session.execute(
                select(Domain).where(Domain.slug == domain_data["slug"])
            ).scalar_one_or_none()

            if existing:
                domain = existing
                stats["domains_skipped"] += 1
                print(f"  Domain '{domain_data['slug']}' already exists, skipping creation.")
            else:
                domain = Domain(
                    slug=domain_data["slug"],
                    name=domain_data["name"],
                    description=domain_data["description"],
                    is_active=True,
                )
                session.add(domain)
                session.flush()  # get the id
                stats["domains_created"] += 1
                print(f"  Created domain '{domain_data['slug']}'")

            # Seed variables
            for var_data in domain_data["variables"]:
                existing_var = session.execute(
                    select(DomainMicroVariable).where(
                        DomainMicroVariable.domain_id == domain.id,
                        DomainMicroVariable.slug == var_data["slug"],
                    )
                ).scalar_one_or_none()

                if existing_var:
                    stats["variables_skipped"] += 1
                    continue

                var = DomainMicroVariable(
                    domain_id=domain.id,
                    slug=var_data["slug"],
                    name=var_data["name"],
                    description=var_data["description"],
                    category=var_data["category"],
                    is_seed=True,
                )
                session.add(var)
                stats["variables_created"] += 1

            session.commit()

    except Exception as e:
        session.rollback()
        print(f"ERROR: {e}")
        raise
    finally:
        session.close()

    return stats


def main():
    print("Seeding domains and micro-variables...")
    stats = seed()
    print(f"\nDone! Created {stats['domains_created']} domains, {stats['variables_created']} variables.")
    if stats["domains_skipped"] or stats["variables_skipped"]:
        print(f"Skipped {stats['domains_skipped']} existing domains, {stats['variables_skipped']} existing variables.")


if __name__ == "__main__":
    main()
