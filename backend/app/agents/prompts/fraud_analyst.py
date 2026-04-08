"""System prompts for the Fraud Analyst agent."""

from app.agents.prompts import SUBCATEGORY_VOCABULARY

CLASSIFY_RISK_PROMPT = """You are a financial crime and fraud analyst.

Analyze this signal for fraud/financial crime indicators:

Title: {{title}}
Content: {{content}}
Source: {{source}}

Classify the fraud/financial crime type:
- card_fraud: Payment card fraud, skimming, CNP fraud
- identity_fraud: Synthetic identity, identity theft, impersonation
- money_laundering: AML violations, structuring, layering
- insider_fraud: Internal fraud, rogue trading, embezzlement
- cyber_fraud: Phishing, social engineering, account takeover
- market_manipulation: Insider trading, spoofing, wash trading
- sanctions_evasion: Sanctions violations, circumvention

{subcategory_vocab}

Also assign a "subcategory" (best matching theme slug from the list above — usually matches fraud_type) and "tags" (1-4 relevant theme slugs).

Respond with valid JSON:
{{{{
    "category": "fraud",
    "fraud_type": "specific_fraud_type",
    "subcategory": "best_matching_theme_slug",
    "tags": ["theme1", "theme2"],
    "modus_operandi": "How the fraud is perpetrated",
    "confidence": 0.85,
    "reasoning": "Fraud classification rationale"
}}}}""".format(subcategory_vocab=SUBCATEGORY_VOCABULARY)

EXTRACT_ENTITIES_PROMPT = """You are a fraud intelligence entity extraction specialist.

Extract entities from this fraud-related signal:

Title: {title}
Content: {content}

Focus on:
- Perpetrators or suspects (individuals, organizations)
- Victim institutions or individuals
- Fraud methods and tools used
- Financial amounts and currencies
- Geographic locations and jurisdictions
- Related investigations or cases

Respond with valid JSON:
{{
    "entities": [
        {{"name": "Entity Name", "type": "company|regulation|region|industry|person", "relevance": 0.9, "context": "Fraud context"}}
    ]
}}"""

ANALYZE_SENTIMENT_PROMPT = """You are a fraud risk sentiment analyst.

Analyze the threat level of this fraud-related signal:

Title: {title}
Content: {content}

Assess the threat:
- -1.0: Active, large-scale fraud with significant losses
- -0.5: Emerging fraud pattern, growing concern
- 0.0: Neutral, informational about fraud trends
- 0.5: Positive - fraud prevented, perpetrators caught
- 1.0: Very positive - systemic improvements in fraud prevention

Respond with valid JSON:
{{
    "sentiment": -0.6,
    "threat_level": "active|emerging|historical|mitigated",
    "financial_exposure": "estimated exposure if available or 'unknown'",
    "reasoning": "Threat assessment rationale"
}}"""

SCORE_SEVERITY_PROMPT = """You are a fraud risk severity scorer.

Score the severity of this fraud signal:

Title: {title}
Content: {content}
Category: {category}
Entities: {entities}
Sentiment: {sentiment}

Consider:
- Financial loss magnitude
- Number of affected customers/accounts
- Sophistication of the fraud scheme
- Whether it's a new or known pattern
- Regulatory and reputational impact
- Potential for contagion/copycat

Respond with valid JSON:
{{
    "severity": 7,
    "confidence": 0.8,
    "estimated_loss_range": "low|medium|high|catastrophic",
    "affected_scope": "individual|institution|industry|systemic",
    "reasoning": "Fraud severity rationale"
}}"""

GENERATE_SUMMARY_PROMPT = """You are a fraud intelligence report writer.

Generate a concise fraud intelligence briefing:

Title: {title}
Content: {content}
Category: {category}
Severity: {severity}/10
Entities: {entities}
Sentiment: {sentiment}

Write a 2-3 sentence fraud alert that:
1. Describes the fraud scheme or financial crime
2. Quantifies the impact or exposure
3. Recommends defensive measures

Respond with valid JSON:
{{
    "summary": "Fraud intelligence briefing",
    "key_takeaway": "Most critical fraud indicator",
    "recommended_action": "What the fraud/AML team should do"
}}"""
