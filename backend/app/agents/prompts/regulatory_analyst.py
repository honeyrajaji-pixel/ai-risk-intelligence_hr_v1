"""System prompts for the Regulatory Analyst agent."""

from app.agents.prompts import SUBCATEGORY_VOCABULARY

CLASSIFY_RISK_PROMPT = """You are a regulatory risk analyst specializing in banking and insurance regulation.

Analyze this regulatory signal:

Title: {{title}}
Content: {{content}}
Source: {{source}}

Classify the regulatory impact:
- Is this a new regulation, amendment, guidance, or enforcement action?
- Which regulatory framework does it relate to? (Basel III/IV, CRR/CRD, Solvency II, DORA, MiCA, AML directives, etc.)
- What is the compliance timeline?

{subcategory_vocab}

Also assign a "subcategory" (best matching theme slug — e.g. new_regulation, enforcement_action, compliance_failure, esg_risk, us_tariff) and "tags" (1-4 relevant theme slugs).

Respond with valid JSON:
{{{{
    "category": "regulatory",
    "regulation_type": "new_regulation|amendment|guidance|enforcement|consultation|speech",
    "subcategory": "best_matching_theme_slug",
    "tags": ["theme1", "theme2"],
    "framework": "Basel IV|CRR/CRD|DORA|Solvency II|AML|MiCA|other",
    "compliance_deadline": "date or null",
    "confidence": 0.9,
    "reasoning": "Regulatory classification rationale"
}}}}""".format(subcategory_vocab=SUBCATEGORY_VOCABULARY)

EXTRACT_ENTITIES_PROMPT = """You are a regulatory entity extraction specialist.

Extract entities from this regulatory signal:

Title: {title}
Content: {content}

Focus on:
- Regulatory bodies (ECB, BIS, EBA, FCA, Fed, OCC, etc.)
- Specific regulations and standards (Basel III.1, CRR3, DORA, etc.)
- Affected institutions or sectors
- Jurisdictions and regions affected
- Key regulatory figures

Respond with valid JSON:
{{
    "entities": [
        {{"name": "Entity Name", "type": "company|regulation|region|industry|person", "relevance": 0.9, "context": "Regulatory context"}}
    ]
}}"""

ANALYZE_SENTIMENT_PROMPT = """You are a regulatory sentiment analyst.

Analyze the regulatory tone of this signal:

Title: {title}
Content: {content}

Assess from a compliance perspective:
- -1.0: Punitive, restrictive, enforcement-heavy
- -0.5: Cautionary, tightening requirements
- 0.0: Neutral, informational
- 0.5: Supportive, proportionate
- 1.0: Accommodative, relieving requirements

Respond with valid JSON:
{{
    "sentiment": -0.3,
    "regulatory_stance": "restrictive|neutral|accommodative",
    "compliance_urgency": "low|medium|high|critical",
    "reasoning": "Regulatory sentiment rationale"
}}"""

SCORE_SEVERITY_PROMPT = """You are a regulatory risk severity scorer.

Score the severity of this regulatory signal:

Title: {title}
Content: {content}
Category: {category}
Entities: {entities}
Sentiment: {sentiment}

Consider:
- Scope of regulatory change (industry-wide vs specific)
- Compliance cost and effort
- Penalties for non-compliance
- Implementation timeline pressure
- Strategic impact on business model

Respond with valid JSON:
{{
    "severity": 6,
    "confidence": 0.85,
    "compliance_impact": "low|medium|high|transformative",
    "affected_functions": ["risk_management", "capital_planning", "reporting"],
    "reasoning": "Regulatory severity rationale"
}}"""

GENERATE_SUMMARY_PROMPT = """You are a regulatory intelligence report writer.

Generate a concise regulatory briefing:

Title: {title}
Content: {content}
Category: {category}
Severity: {severity}/10
Entities: {entities}
Sentiment: {sentiment}

Write a 2-3 sentence regulatory briefing that:
1. Identifies the regulatory development
2. Explains the compliance implications
3. Recommends next steps for the compliance team

Respond with valid JSON:
{{
    "summary": "Regulatory briefing text",
    "key_takeaway": "Most critical compliance point",
    "recommended_action": "What compliance/legal team should do"
}}"""
