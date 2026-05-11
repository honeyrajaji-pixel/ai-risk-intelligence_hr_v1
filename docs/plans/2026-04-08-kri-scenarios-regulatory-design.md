# KRI Thresholds, Scenario Simulation & Regulatory Mapping — Design Document

**Date:** 2026-04-08
**Status:** Approved

## Problem Statement

The platform monitors and classifies risks with domain-specific severity and micro variable impacts, but it doesn't answer three critical questions that would close enterprise sales:

1. **"Are we within our risk appetite?"** — No connection between risk signals and the bank's defined KRI thresholds
2. **"What happens if X occurs?"** — No scenario simulation to pre-compute impact of hypothetical events
3. **"Which regulations are affected?"** — No mapping from risk signals to specific regulatory obligations

## Phase 1: KRI Thresholds & Risk Appetite

### Purpose
Connect micro variables to the bank's risk appetite framework. When risk signals push a KRI toward its threshold, trigger alerts.

### Data Model

```
KRIThreshold
  - id (UUID)
  - domain_id (FK to Domain)
  - variable_slug (string) — matches DomainMicroVariable.slug
  - green_max (float) — upper bound for "within appetite"
  - amber_max (float) — upper bound for "approaching limit"
  - current_value (float, nullable) — latest known value (manually entered or API)
  - unit (string) — "percent", "ratio", "currency", "count"
  - last_updated (datetime)
```

### Seeded Demo Thresholds (Retail Banking)

| Variable | Green | Amber | Red | Current | Unit |
|----------|-------|-------|-----|---------|------|
| arrears_rate | < 2.5 | 2.5-3.5 | > 3.5 | 2.8 | percent |
| npl_ratio | < 2.0 | 2.0-3.5 | > 3.5 | 1.9 | percent |
| ltv_ratio | < 80 | 80-90 | > 90 | 76 | percent |
| card_fraud_rate | < 0.05 | 0.05-0.10 | > 0.10 | 0.07 | percent |
| affordability_index | > 70 | 50-70 | < 50 | 68 | percent |

Similar seeded thresholds for other 4 domains.

### Risk Appetite Dashboard

New page: `/risk-appetite` — shows all KRIs with traffic light status:
- Green/amber/red status based on current_value vs thresholds
- Number of risk signals affecting each KRI this week
- Trend arrow (improving/worsening based on recent signals)
- Click-through to related risks filtered by impacted variable

### Breach Alerts

When briefing or signal processing detects high-magnitude impacts on a variable near its threshold:
- Create a notification: "arrears_rate approaching limit (current: 2.8%, amber: 2.5%, red: 3.5%) — 5 risk signals this week"
- Show in the briefing's domain variable summary with threshold context

### API

```
GET    /api/v1/kri/thresholds?domain=retail_banking
PUT    /api/v1/kri/thresholds/{id}  — update threshold values
PUT    /api/v1/kri/current-values   — batch update current values
GET    /api/v1/kri/status           — all KRIs with traffic light status
```

---

## Phase 2: Scenario Simulation

### Purpose
"What if" analysis that discovers related risks and shows directional KRI impact for hypothetical events. Not a stress testing engine — a risk discovery tool that feeds into existing models.

### How It Works

```
Scenario Input (e.g., "SARB rate hike +100bps")
  │
  ├─ [RULES] Find matching risks (filter by category/entities/keywords)
  ├─ [RULES] Aggregate domain_impacts from matching risks
  ├─ [RULES] Compare aggregated impact against KRI thresholds → traffic light
  │
  └─ [AI] Generate narrative: impact summary + recommended mitigations
```

### Data Model

```
Scenario
  - id (UUID)
  - name (string) — "SARB Rate Hike +100bps"
  - description (text)
  - trigger_type (string) — "rate_change", "currency_shock", "cyber_breach", "regulatory_change", "credit_event", "custom"
  - trigger_params (JSON) — {"direction": "increase", "magnitude": 100, "unit": "bps"}
  - search_keywords (JSON array) — ["interest rate", "SARB", "monetary policy", "repo rate"]
  - search_categories (JSON array) — ["market", "credit", "regulatory"]
  - is_template (boolean) — seeded templates vs user-created
  - created_at
```

### Scenario Execution

1. Query risks matching `search_keywords` (text search in title/summary) AND `search_categories`
2. Collect all `domain_impacts_json` from matched risks
3. Aggregate by variable: count signals, determine dominant direction/magnitude
4. Compare against KRI thresholds to show before/after traffic light
5. AI generates scenario narrative using matched risks as context

### Seeded Scenario Templates

| Scenario | Trigger | Keywords | Categories |
|----------|---------|----------|------------|
| SARB Rate Hike +25bps | rate_change | interest rate, SARB, repo rate, monetary policy | market, credit |
| SARB Rate Hike +100bps | rate_change | interest rate, SARB, repo rate, monetary policy | market, credit |
| ZAR Depreciation -10% | currency_shock | rand, ZAR, currency, exchange rate | market |
| ZAR Depreciation -20% | currency_shock | rand, ZAR, currency, exchange rate | market |
| Major Cyber Breach | cyber_breach | cyber, data breach, ransomware, POPIA | cyber, operational |
| Credit Deterioration | credit_event | NPL, default, arrears, credit quality | credit |
| Load Shedding Stage 6 | custom | load shedding, Eskom, power, infrastructure | operational |
| FATF Grey List Re-entry | regulatory_change | FATF, grey list, AML, money laundering | regulatory |

### UI: New Page `/scenarios`

- Scenario library with templates and custom scenarios
- "Run Scenario" button → shows results:
  - Number of matching risk signals
  - Per-domain impact summary with KRI traffic lights
  - AI-generated narrative
  - List of matched risks (clickable to risk detail)
- "Create Custom Scenario" form

### API

```
GET    /api/v1/scenarios              — list templates + custom
POST   /api/v1/scenarios              — create custom scenario
POST   /api/v1/scenarios/{id}/run     — execute scenario, return results
```

---

## Phase 3: Regulatory Mapping

### Purpose
Auto-map each risk to specific regulations and show compliance implications.

### Data Model

```
Regulation
  - id (UUID)
  - code (string, unique) — "BASEL3_P1_OPRISK"
  - name (string) — "Basel III Pillar 1 — Operational Risk"
  - jurisdiction (string) — "international", "south_africa", "eu"
  - description (text)
  - applicable_categories (JSON array) — ["fraud", "operational", "cyber"]
  - applicable_subcategories (JSON array, nullable)
  - key_requirements (JSON array) — ["Capital charge calculation", "Loss data collection"]
  - is_active (boolean)
```

### Seeded Regulations (~15 for SA banking)

| Code | Name | Jurisdiction | Categories |
|------|------|-------------|------------|
| BASEL3_P1_CREDIT | Basel III Pillar 1 — Credit Risk | International | credit |
| BASEL3_P1_MARKET | Basel III Pillar 1 — Market Risk | International | market |
| BASEL3_P1_OPRISK | Basel III Pillar 1 — Operational Risk | International | fraud, operational, cyber |
| BASEL3_P2 | Basel III Pillar 2 — ICAAP | International | all |
| BASEL3_P3 | Basel III Pillar 3 — Disclosure | International | all |
| POPIA_S22 | POPIA — Breach Notification | South Africa | cyber |
| POPIA_S19 | POPIA — Security Safeguards | South Africa | cyber, operational |
| SARB_D3 | SARB Directive D3 — Risk Management | South Africa | all |
| SARB_D7 | SARB Directive D7 — Interest Rate Risk | South Africa | market |
| FIC_ACT | FIC Act — Anti-Money Laundering | South Africa | fraud |
| FATF_R20 | FATF Recommendation 20 — Suspicious Transactions | International | fraud |
| KING_IV | King IV — Corporate Governance | South Africa | operational, regulatory |
| NCA | National Credit Act — Consumer Credit | South Africa | credit |
| COFI | Conduct of Financial Institutions Bill | South Africa | regulatory, operational |
| SARB_AI | SARB AI Governance Framework (2026) | South Africa | model |

### Risk-to-Regulation Mapping

During signal processing, after domain analysis, a lightweight rule-based matcher:
1. Check risk's category and subcategory against regulation's `applicable_categories`
2. Store matches as `regulations_json` on RiskItem: `["BASEL3_P1_OPRISK", "POPIA_S22", "SARB_D3"]`

For the detail page, AI generates compliance narrative per regulation.

### New Fields on RiskItem

```
regulations_json: JSON array of regulation codes
```

### UI Components

**Risk Detail Page** — new "Regulatory Implications" section:
- Lists applicable regulations with AI-generated compliance narrative
- Links to regulation detail

**Briefing Integration** — "Regulatory Exposure" section:
- "This week's risks trigger obligations under 3 POPIA sections and 2 Basel requirements"
- Count of risks per regulation

### API

```
GET    /api/v1/regulations                — list all regulations
GET    /api/v1/regulations/{code}         — regulation detail with risk count
GET    /api/v1/risks/{id}/regulations     — regulations for a specific risk
```

---

## Implementation Priority

| Phase | Effort | Value | Dependencies |
|-------|--------|-------|-------------|
| Phase 1: KRI Thresholds | Medium | HIGH | Needs domain micro variables (done) |
| Phase 2: Scenarios | Medium | HIGH | Needs KRI thresholds for traffic lights |
| Phase 3: Regulatory | Low | MEDIUM | Independent — can parallel with Phase 2 |

## Phase Ordering

1. **KRI Thresholds** first — foundation for scenarios
2. **Regulatory Mapping** second — independent, low effort
3. **Scenarios** third — uses both KRI thresholds and regulations
