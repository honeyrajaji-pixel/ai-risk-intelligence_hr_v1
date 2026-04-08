"""Shared prompt constants for the multi-agent pipeline."""

# Canonical list of subcategory slugs injected into specialist classify prompts.
# AI agents can also invent NEW slugs; this list provides the seeded vocabulary.
SUBCATEGORY_VOCABULARY = """
Known risk themes (subcategory slugs) — pick the BEST match or invent a new snake_case slug:
Credit: consumer_stress, corporate_defaults, npl_increase, concentration_risk, credit_deterioration
Fraud: card_fraud, identity_fraud, money_laundering, insider_fraud, cyber_fraud, sanctions_evasion, market_manipulation
Market: interest_rate_risk, fx_risk, commodity_risk, geopolitical_risk, us_tariff, macroeconomic_development, increased_competition
Operational: third_party_resilience, business_interruption, skill_shortage, process_failure, data_quality, system_outage
Model: model_drift, model_validation, ai_risk, limit_breach
Regulatory: new_regulation, enforcement_action, compliance_failure
Climate: esg_risk, physical_climate_risk, transition_risk
Cyber: data_breach, ransomware, supply_chain_attack, ddos
""".strip()
