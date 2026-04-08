# Domain Layer & Micro Variable Impact — Design Document

**Date:** 2026-04-08
**Status:** Approved

## Problem Statement

The platform currently treats all risks with a single severity score (1-10), but the same risk event has dramatically different implications depending on the business domain. An interest rate hike is severity 9 for Home Loans (arrears spike) but severity 3 for Insurance (indirect portfolio impact). Without domain context, the platform can't answer "what does this risk mean for MY part of the business?"

The real selling point is connecting each risk to domain-specific micro variables (LTV ratios, claims ratios, NPL rates) — this transforms generic risk intelligence into actionable, domain-specific impact analysis.

## Design

### 1. Domain Model & Configuration

#### Data Models

```
Domain
  - id (UUID, PK)
  - slug (string, unique) — "retail_banking"
  - name (string) — "Retail Banking"
  - description (text)
  - is_active (boolean, default true)
  - config_json (JSON) — extensible client config
  - created_at, updated_at

DomainMicroVariable
  - id (UUID, PK)
  - domain_id (FK to Domain)
  - slug (string) — "arrears_rate"
  - name (string) — "Arrears Rate"
  - description (text) — "Percentage of loans in arrears > 90 days"
  - category (string) — "credit_quality" | "pricing" | "operational" | "compliance"
  - is_seed (boolean) — true for pre-defined, false for AI-discovered
  - created_at
```

#### 5 Seeded Domains

| Domain | Slug | Key Micro Variables |
|--------|------|-------------------|
| Retail Banking | retail_banking | arrears_rate, ltv_ratio, affordability_index, card_fraud_rate, npl_ratio, digital_adoption_rate, consumer_confidence, branch_footfall |
| Corporate Banking | corporate_banking | credit_utilisation, covenant_breach_rate, sector_concentration, trade_finance_volume, syndication_exposure, corporate_default_rate |
| Insurance | insurance | claims_ratio, combined_ratio, reinsurance_cost, policy_lapse_rate, catastrophe_exposure, reserve_adequacy, underwriting_margin |
| Wealth Management | wealth_management | aum_volatility, client_attrition, portfolio_concentration, regulatory_compliance_cost, fee_compression_rate |
| Treasury | treasury | fx_exposure, interest_rate_gap, liquidity_coverage_ratio, counterparty_risk, bond_duration, funding_cost |

Variables are seeded with `is_seed = true`. AI can discover and add new ones with `is_seed = false`.

---

### 2. Multi-Dimensional Severity & Domain Impact

#### New Orchestrator Node: `generate_domain_analysis`

Runs after `generate_impact_assessment` in the LangGraph pipeline. Receives the risk context + active domains + their micro variable lists.

**LLM Output:**
```json
{
  "domain_scores": {
    "retail_banking": {"severity": 8, "relevance": "high"},
    "corporate_banking": {"severity": 5, "relevance": "medium"},
    "insurance": {"severity": 3, "relevance": "low"},
    "wealth_management": {"severity": 6, "relevance": "medium"},
    "treasury": {"severity": 4, "relevance": "low"}
  },
  "domain_impacts": {
    "retail_banking": [
      {
        "variable": "arrears_rate",
        "direction": "increase",
        "magnitude": "high",
        "reasoning": "Rate hike directly increases monthly repayments, pushing borderline borrowers into arrears"
      },
      {
        "variable": "ltv_ratio",
        "direction": "stress",
        "magnitude": "medium",
        "reasoning": "Property valuations may soften as demand declines"
      }
    ],
    "corporate_banking": [
      {
        "variable": "credit_utilisation",
        "direction": "increase",
        "magnitude": "medium",
        "reasoning": "Corporates draw on facilities to manage cash flow pressure"
      }
    ]
  }
}
```

#### Storage on RiskItem

Two new JSON fields:
- `domain_scores_json` — compact severity map: `{"retail_banking": 8, "corporate_banking": 5, ...}`
- `domain_impacts_json` — full impact analysis per domain with variable/direction/magnitude/reasoning

---

### 3. Global Domain Filter (UI)

#### Context Bar Enhancement

Domain selector added next to the existing region filter:
```
🌍 South Africa ×  |  🏦 Retail Banking ▼  |  Showing 47 risks  |  Clear all
```

- **Single-select** dropdown (view from one domain at a time)
- Stored in `useContextStore` as `selectedDomain: string | null`
- Persisted to localStorage

#### Platform-Wide Impact

When a domain is selected:
- **StatCards** — severity stats use domain-adjusted scores
- **Risk list** — severity column shows domain severity, sorted by it
- **Risk cards** — show domain severity alongside base severity, plus impacted micro variables
- **Briefing** — clusters and actions scored against domain
- **Alerts** — prioritised by domain relevance
- **Graph insights** — category breakdown by domain severity

#### Risk Card Enhancement (when domain selected)

```
┌─────────────────────────────────────────────┐
│ ▎ SARB Raises Interest Rate by 50bps        │  Base: 7/10
│ ▎ Regulatory > New Regulation               │  Retail: 9/10 ▲
│ ▎ Affects: arrears_rate ↑, ltv_ratio ↓      │
└─────────────────────────────────────────────┘
```

---

### 4. Risk Detail — Domain Impact View

New section on `/risks/[id]` after "Impact Assessment":

**"Domain Impact Analysis"** — shows all 5 domains with:
- Domain name + domain-specific severity (color-coded)
- List of impacted micro variables with:
  - Direction arrows (↑ increase, ↓ decrease, ↕ volatile)
  - Magnitude badge (HIGH / MEDIUM / LOW)
  - AI-generated reasoning
- Sorted by severity descending (most impacted first)
- Low-relevance domains collapsed by default

---

### 5. Backend API Changes

#### New Endpoints

```
GET    /api/v1/domains              — List active domains with variable counts
GET    /api/v1/domains/{slug}       — Get domain with its micro variables
POST   /api/v1/domains              — Create custom domain (admin)
PATCH  /api/v1/domains/{slug}       — Update domain config
```

#### Modified Endpoints

All endpoints that accept `region` also accept `domain`:
- `/dashboard/summary?domain=retail_banking` — uses domain severity for KPIs
- `/risks?domain=retail_banking` — sorts by domain severity
- `/briefing/generate?domain=retail_banking` — clusters by domain severity
- `/alerts?domain=retail_banking` — prioritises by domain relevance

#### New Risk Detail Fields

`GET /risks/{id}` response gains:
```json
{
  "domain_scores": {"retail_banking": 8, "corporate_banking": 5, ...},
  "domain_impacts": {
    "retail_banking": [
      {"variable": "arrears_rate", "direction": "increase", "magnitude": "high", "reasoning": "..."}
    ]
  }
}
```

---

### 5. Briefing — Domain Impact Summary

When a domain is selected, the Intelligence Briefing gets a new section between Executive Summary and Week-over-Week Trends: **"Domain Impact on Key Variables"**

This aggregates all `domain_impacts_json` entries across the week's risks for the selected domain and shows a consolidated view:

- **Group by micro variable** — count how many risks affect each variable
- **Sort by**: magnitude (HIGH first) → signal count (most signals first)
- **Consolidated narrative per variable** — LLM-synthesized summary combining individual risk reasonings
- **Variables with no signals** show as "STABLE — No new signals"

Example output:
```
🏦 RETAIL BANKING — Variable Impact This Week

  ▲ arrears_rate      HIGH    5 risk signals
    "Multiple rate hike signals and consumer debt indicators
     point to 15-25% increase in 90+ day arrears"

  ▲ npl_ratio         HIGH    3 risk signals
    "Credit deterioration across consumer lending, correlated
     with unemployment trends"

  ↓ digital_adoption  MEDIUM  2 risk signals
    "Cyber fraud incidents may slow digital banking adoption"

  ✓ card_fraud_rate   STABLE  No new signals
```

#### Backend
- New field in briefing generation: `domain_variable_summary_json`
- During `generate_intelligence_brief(domain=...)`:
  1. Collect all `domain_impacts_json[domain]` from the week's risks
  2. Group by variable slug, aggregate signal count and magnitudes
  3. Generate consolidated summary per variable (template or LLM)
  4. Store in the IntelligenceBrief record

#### Frontend
- New section in briefing page between Executive Summary and Trends
- Only shown when a domain is selected in the context bar
- Each variable is a card with direction arrow, magnitude badge, signal count, and narrative

---

### 6. Implementation Phases

| Phase | Scope |
|-------|-------|
| **Phase 1** | Domain + MicroVariable models, migration, seed data, CRUD API |
| **Phase 2** | `generate_domain_analysis` orchestrator node, store in RiskItem |
| **Phase 3** | Domain selector in context bar, domain param on all endpoints |
| **Phase 4** | Risk detail domain impact view |
| **Phase 5** | Risk list domain severity column, dashboard domain-adjusted KPIs |
| **Phase 6** | Briefing domain impact summary, domain-aware clustering |
| **Phase 7** | Backfill existing risks with domain scores |
