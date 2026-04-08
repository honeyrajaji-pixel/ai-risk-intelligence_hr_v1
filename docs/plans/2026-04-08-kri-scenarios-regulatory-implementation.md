# KRI Thresholds, Scenario Simulation & Regulatory Mapping — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add KRI threshold monitoring with risk appetite traffic lights, scenario simulation for "what if" analysis, and regulatory mapping to connect risks to specific compliance obligations.

**Architecture:** Three new model groups (KRIThreshold, Scenario, Regulation) with seeded data. KRI thresholds connect to existing DomainMicroVariable. Scenarios use rules-based risk discovery + AI narrative. Regulations auto-map during processing via category matching. Two new frontend pages (/risk-appetite, /scenarios) plus new sections on risk detail and briefing pages.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy, Alembic, OpenAI GPT-4o, Next.js 15, Zustand, Tailwind CSS.

---

## Phase 1: KRI Thresholds & Risk Appetite

### Task 1.1: KRIThreshold Model + Migration + Seed Data

**Files:**
- Create: `backend/app/models/kri_threshold.py`
- Modify: `backend/app/models/__init__.py`
- Create: `backend/app/scripts/seed_kri_thresholds.py`

**Model:**
```python
class KRIThreshold(Base, TimestampMixin):
    __tablename__ = "kri_thresholds"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    domain_id: Mapped[UUID] = mapped_column(ForeignKey("domains.id"), index=True)
    variable_slug: Mapped[str] = mapped_column(String(64), index=True)
    green_max: Mapped[float] = mapped_column(Float)
    amber_max: Mapped[float] = mapped_column(Float)
    current_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str] = mapped_column(String(20))  # "percent", "ratio", "currency", "count"
    last_updated: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    domain = relationship("Domain")
```

**Seed data:** ~25 thresholds across 5 domains with realistic demo values.

**Steps:** Create model → Add to __init__.py → Generate alembic migration → Apply → Create and run seed script.

---

### Task 1.2: KRI API Endpoints

**Files:**
- Create: `backend/app/api/v1/kri.py`
- Modify: `backend/app/api/v1/router.py`

**Endpoints:**
```
GET  /api/v1/kri/status?domain=retail_banking
  → Returns all KRIs with traffic light status (green/amber/red) based on current_value vs thresholds
  → Includes count of risk signals affecting each variable this week

GET  /api/v1/kri/thresholds?domain=retail_banking
  → Raw threshold config

PUT  /api/v1/kri/thresholds/{id}
  → Update threshold values (green_max, amber_max)

PUT  /api/v1/kri/current-values
  → Batch update current values: [{"variable_slug": "arrears_rate", "domain_slug": "retail_banking", "value": 2.8}]
```

**Traffic light logic:**
```python
def get_status(current, green_max, amber_max):
    if current is None: return "unknown"
    if current <= green_max: return "green"
    if current <= amber_max: return "amber"
    return "red"
```

**Signal count:** Query RiskItem.domain_impacts_json for risks in last 7 days that impact each variable.

---

### Task 1.3: Risk Appetite Dashboard Page

**Files:**
- Create: `frontend/src/app/risk-appetite/page.tsx`
- Create: `frontend/src/stores/useKRIStore.ts`
- Modify: `frontend/src/components/layout/Sidebar.tsx` — add "Risk Appetite" nav item

**Page layout:**
- Domain selector at top (or uses global context bar domain)
- Grid of KRI cards, each showing:
  - Variable name
  - Current value with unit
  - Traffic light indicator (green/amber/red circle)
  - Threshold bar visualization: [===green===|==amber==|red]
  - Signal count badge: "5 signals this week"
  - Click → navigates to risks filtered by impacted variable
- "Update Values" button → modal to edit current values

---

## Phase 2: Regulatory Mapping

### Task 2.1: Regulation Model + Migration + Seed Data

**Files:**
- Create: `backend/app/models/regulation.py`
- Modify: `backend/app/models/__init__.py`
- Modify: `backend/app/models/risk.py` — add `regulations_json` field
- Create: `backend/app/scripts/seed_regulations.py`

**Model:**
```python
class Regulation(Base, TimestampMixin):
    __tablename__ = "regulations"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(256))
    jurisdiction: Mapped[str] = mapped_column(String(64))  # "international", "south_africa"
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    applicable_categories: Mapped[list] = mapped_column(JSON)
    applicable_subcategories: Mapped[list | None] = mapped_column(JSON, nullable=True)
    key_requirements: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
```

**RiskItem addition:** `regulations_json: Mapped[list | None] = mapped_column(JSON, nullable=True)`

**Seed data:** 15 regulations as defined in the design doc.

---

### Task 2.2: Regulation Matching in Signal Processing

**Files:**
- Modify: `backend/app/services/signal_service.py` — in `persist_orchestrator_result`, after creating RiskItem, match regulations

**Logic (rules-based, no LLM needed):**
```python
def match_regulations(db, category: str, subcategory: str | None) -> list[str]:
    regs = db.execute(select(Regulation).where(Regulation.is_active == True)).scalars().all()
    matched = []
    for reg in regs:
        cats = reg.applicable_categories or []
        subcats = reg.applicable_subcategories or []
        if category in cats or (subcategory and subcategory in subcats):
            matched.append(reg.code)
    return matched
```

Store as `risk_item.regulations_json = matched_codes`.

---

### Task 2.3: Regulation API + Risk Detail Section

**Files:**
- Create: `backend/app/api/v1/regulations.py`
- Modify: `backend/app/api/v1/router.py`
- Modify: `backend/app/api/v1/risks.py` — include `regulations_json` in serialization
- Modify: `frontend/src/app/risks/[id]/page.tsx` — add "Regulatory Implications" section
- Modify: `frontend/src/lib/types.ts` — add regulation types

**API:**
```
GET /api/v1/regulations — list all with risk counts
GET /api/v1/regulations/{code} — detail with related risks
```

**Risk Detail Section:** After "Domain Impact Analysis", show matched regulations with their name, jurisdiction, key requirements, and a link to the full regulation detail.

---

### Task 2.4: Backfill Existing Risks with Regulations

**Files:**
- Create: `backend/app/scripts/backfill_regulations.py`

Simple script: for each risk without `regulations_json`, run `match_regulations` and update. No LLM needed — pure category matching, very fast.

---

## Phase 3: Scenario Simulation

### Task 3.1: Scenario Model + Migration + Seed Templates

**Files:**
- Create: `backend/app/models/scenario.py`
- Modify: `backend/app/models/__init__.py`
- Create: `backend/app/scripts/seed_scenarios.py`

**Model:**
```python
class Scenario(Base, TimestampMixin):
    __tablename__ = "scenarios"
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(256))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    trigger_type: Mapped[str] = mapped_column(String(64))
    trigger_params: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    search_keywords: Mapped[list] = mapped_column(JSON)
    search_categories: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_template: Mapped[bool] = mapped_column(Boolean, default=True)
```

**Seed:** 8 scenario templates as defined in design doc.

---

### Task 3.2: Scenario Execution Service

**Files:**
- Create: `backend/app/services/scenario_service.py`

**Core function: `run_scenario(db, scenario_id) -> dict`**

1. Load scenario → get keywords and categories
2. Query risks matching keywords (text search in title/summary via ILIKE) AND categories
3. Collect all `domain_impacts_json` from matched risks
4. Aggregate by domain → by variable → count signals, dominant direction/magnitude
5. Load KRI thresholds → compute projected status (directional: current + signal pressure)
6. Call LLM for narrative summary of scenario impact
7. Return structured result

**Return format:**
```json
{
  "scenario": {"name": "...", "description": "..."},
  "matched_risk_count": 47,
  "domain_impacts": {
    "retail_banking": {
      "severity": "high",
      "variables": [
        {"slug": "arrears_rate", "direction": "increase", "magnitude": "high", "signal_count": 12, "current_value": 2.8, "threshold_status": "amber", "projected_status": "red"}
      ]
    }
  },
  "kri_breaches": 3,
  "narrative": "AI-generated scenario impact summary...",
  "matched_risk_ids": ["uuid1", "uuid2", ...]
}
```

---

### Task 3.3: Scenario API Endpoints

**Files:**
- Create: `backend/app/api/v1/scenarios.py`
- Modify: `backend/app/api/v1/router.py`

```
GET    /api/v1/scenarios              — list templates + custom
POST   /api/v1/scenarios              — create custom scenario
POST   /api/v1/scenarios/{id}/run     — execute scenario
DELETE /api/v1/scenarios/{id}         — delete custom scenario
```

---

### Task 3.4: Scenario Frontend Page

**Files:**
- Create: `frontend/src/app/scenarios/page.tsx`
- Create: `frontend/src/stores/useScenarioStore.ts`
- Modify: `frontend/src/components/layout/Sidebar.tsx` — add "Scenarios" nav item
- Modify: `frontend/src/lib/types.ts` — add scenario types

**Page layout:**
- Scenario library: grid of template cards + "Create Custom" button
- Each card: name, trigger type, description, "Run" button
- Results view (after running):
  - Header: scenario name + matched risk count
  - Per-domain impact cards with KRI traffic lights (before → after)
  - AI narrative section
  - "View matched risks" link → /risks?ids=...
  - Regulations triggered by matched risks

---

## Summary

| Task | Phase | Effort | Dependencies |
|------|-------|--------|-------------|
| 1.1 KRI Model + Seed | Phase 1 | Small | Domain model (done) |
| 1.2 KRI API | Phase 1 | Small | Task 1.1 |
| 1.3 Risk Appetite Page | Phase 1 | Medium | Task 1.2 |
| 2.1 Regulation Model + Seed | Phase 2 | Small | None |
| 2.2 Regulation Matching | Phase 2 | Small | Task 2.1 |
| 2.3 Regulation API + UI | Phase 2 | Medium | Task 2.2 |
| 2.4 Regulation Backfill | Phase 2 | Small | Task 2.2 |
| 3.1 Scenario Model + Seed | Phase 3 | Small | None |
| 3.2 Scenario Service | Phase 3 | Medium | Tasks 1.2, 2.1 |
| 3.3 Scenario API | Phase 3 | Small | Task 3.2 |
| 3.4 Scenario Page | Phase 3 | Medium | Task 3.3 |
