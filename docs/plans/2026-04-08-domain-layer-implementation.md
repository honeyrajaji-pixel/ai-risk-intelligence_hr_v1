# Domain Layer & Micro Variable Impact — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a configurable domain dimension (Retail Banking, Corporate Banking, Insurance, Wealth Management, Treasury) with multi-dimensional severity scoring and micro variable impact analysis to the AI Risk Intelligence Platform.

**Architecture:** New Domain + MicroVariable models with seed data. New LangGraph orchestrator node generates per-domain severity and variable impacts during signal processing. Domain selector in the global context bar filters the entire platform. Risk detail page shows domain impact analysis. Briefing aggregates variable-level impact when domain is selected.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy, Alembic, LangGraph, OpenAI GPT-4o, Next.js 15, Zustand, Tailwind CSS.

---

## Phase 1: Domain Models, Migration & Seed Data

### Task 1.1: Create Domain and MicroVariable Models

**Files:**
- Create: `backend/app/models/domain.py`
- Modify: `backend/app/models/__init__.py` (lines 1-29)

**Step 1: Create domain model file**

```python
# backend/app/models/domain.py
from uuid import UUID, uuid4
from sqlalchemy import Boolean, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.models.base import Base, TimestampMixin


class Domain(Base, TimestampMixin):
    __tablename__ = "domains"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    config_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    variables = relationship("DomainMicroVariable", back_populates="domain", lazy="selectin")


class DomainMicroVariable(Base, TimestampMixin):
    __tablename__ = "domain_micro_variables"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    domain_id: Mapped[UUID] = mapped_column(ForeignKey("domains.id"), index=True)
    slug: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    is_seed: Mapped[bool] = mapped_column(Boolean, default=True)

    domain = relationship("Domain", back_populates="variables")
```

**Step 2: Add to models __init__.py**

Add imports for `Domain` and `DomainMicroVariable` and add to `__all__`.

**Step 3: Add domain_scores_json and domain_impacts_json to RiskItem**

In `backend/app/models/risk.py`, after line 55 (`processing_metadata`), add:
```python
    domain_scores_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    domain_impacts_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
```

**Step 4: Generate and apply Alembic migration**

```bash
cd backend
python -m alembic revision --autogenerate -m "add domains, micro_variables, and domain fields on risk_items"
python -m alembic upgrade head
```

**Step 5: Create seed data script**

Create `backend/app/scripts/seed_domains.py` that inserts the 5 domains and their micro variables using SyncSessionLocal. Run it once after migration.

---

### Task 1.2: Create Domain CRUD API

**Files:**
- Create: `backend/app/api/v1/domains.py`
- Modify: `backend/app/api/v1/router.py` (line 25)

**Step 1: Create domains router**

```python
# backend/app/api/v1/domains.py
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.models.domain import Domain, DomainMicroVariable

router = APIRouter()

@router.get("")
async def list_domains(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Domain).where(Domain.is_active == True).order_by(Domain.name))
    domains = result.scalars().all()
    return [
        {
            "id": str(d.id), "slug": d.slug, "name": d.name,
            "description": d.description, "is_active": d.is_active,
            "variable_count": len(d.variables) if d.variables else 0,
            "variables": [
                {"slug": v.slug, "name": v.name, "description": v.description, "category": v.category}
                for v in (d.variables or [])
            ],
        }
        for d in domains
    ]

@router.get("/{slug}")
async def get_domain(slug: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Domain).where(Domain.slug == slug))
    domain = result.scalar_one_or_none()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found")
    return {
        "id": str(domain.id), "slug": domain.slug, "name": domain.name,
        "description": domain.description, "is_active": domain.is_active,
        "variables": [
            {"id": str(v.id), "slug": v.slug, "name": v.name, "description": v.description, "category": v.category, "is_seed": v.is_seed}
            for v in (domain.variables or [])
        ],
    }
```

**Step 2: Register router**

In `backend/app/api/v1/router.py`, add:
```python
from app.api.v1 import domains
api_router.include_router(domains.router, prefix="/domains", tags=["domains"])
```

**Step 3: Verify**

```bash
curl http://localhost:8000/api/v1/domains | python -m json.tool
```

---

## Phase 2: AI Domain Analysis (Orchestrator Node)

### Task 2.1: Add Domain Analysis to Orchestrator

**Files:**
- Modify: `backend/app/agents/state.py` (line 42)
- Modify: `backend/app/agents/orchestrator.py` (lines 268-286)
- Modify: `backend/app/services/signal_service.py` (lines 40-60)

**Step 1: Add domain fields to OrchestratorState**

In `backend/app/agents/state.py`, add to OrchestratorState (after line 42):
```python
    domain_scores: dict  # {"retail_banking": 8, ...}
    domain_impacts: dict  # {"retail_banking": [{"variable": ..., "direction": ..., "magnitude": ..., "reasoning": ...}]}
```

**Step 2: Create the `generate_domain_analysis` function**

In `backend/app/agents/orchestrator.py`, add a new function before the graph build (before line 268):

```python
def generate_domain_analysis(state: OrchestratorState) -> dict:
    """Score this risk across all active business domains and identify impacted micro variables."""
    from app.core.database import SyncSessionLocal
    from app.models.domain import Domain
    from sqlalchemy import select

    # Load active domains with their variables
    db = SyncSessionLocal()
    try:
        domains = db.execute(select(Domain).where(Domain.is_active == True)).scalars().all()
    finally:
        db.close()

    if not domains:
        return {"domain_scores": {}, "domain_impacts": {}}

    # Build domain context for the prompt
    domain_context = ""
    for d in domains:
        vars_list = ", ".join(v.slug for v in (d.variables or []))
        domain_context += f"\n- {d.name} ({d.slug}): {d.description or ''}. Variables: [{vars_list}]"

    risk_item = state.get("final_risk_item") or {}
    title = risk_item.get("title", state.get("signal_title", ""))
    category = risk_item.get("category", "")
    severity = risk_item.get("severity", 5)
    summary = risk_item.get("summary", "")[:800]
    entities = [e.get("name", "") for e in risk_item.get("entities", [])[:8]]
    regions = risk_item.get("regions", [])[:5]

    prompt = f"""You are a banking and financial services risk analyst.

Given this risk:
Title: {title}
Category: {category}
Base Severity: {severity}/10
Summary: {summary}
Entities: {entities}
Regions: {regions}

And these business domains:{domain_context}

For each domain, provide:
1. A severity score (1-10) reflecting how much this risk impacts that specific domain
2. A relevance level ("high", "medium", "low")
3. Which micro variables from that domain are impacted, with direction ("increase", "decrease", "stress", "volatile"), magnitude ("high", "medium", "low"), and a one-sentence reasoning

Return ONLY valid JSON:
{{
  "domain_scores": {{
    "domain_slug": {{"severity": N, "relevance": "high|medium|low"}}
  }},
  "domain_impacts": {{
    "domain_slug": [
      {{"variable": "var_slug", "direction": "increase|decrease|stress|volatile", "magnitude": "high|medium|low", "reasoning": "one sentence"}}
    ]
  }}
}}"""

    try:
        result = call_llm(prompt, max_tokens=2048)
        return {
            "domain_scores": result.get("domain_scores", {}),
            "domain_impacts": result.get("domain_impacts", {}),
        }
    except Exception as e:
        logger.warning("domain_analysis_failed", error=str(e))
        return {"domain_scores": {}, "domain_impacts": {}}
```

**Step 3: Wire into the graph**

In the graph build section (line 268+), add the node and edge:
```python
orchestrator_graph.add_node("generate_domain_analysis", generate_domain_analysis)
# Change the edge from impact_assessment -> persist_results to:
# impact_assessment -> domain_analysis -> persist_results
orchestrator_graph.add_edge("generate_impact_assessment", "generate_domain_analysis")
orchestrator_graph.add_edge("generate_domain_analysis", "persist_results")
# Remove: orchestrator_graph.add_edge("generate_impact_assessment", "persist_results")
```

**Step 4: Store domain data in persist_orchestrator_result**

In `backend/app/services/signal_service.py`, update the `persist_orchestrator_result` function:
- Add `domain_scores` and `domain_impacts` parameters
- Store on the RiskItem: `domain_scores_json=domain_scores`, `domain_impacts_json=domain_impacts`

**Step 5: Update all callers** of `persist_orchestrator_result` to pass the new fields from the orchestrator result.

---

## Phase 3: Domain Selector UI + Backend Params

### Task 3.1: Add Domain to Context Store

**Files:**
- Modify: `frontend/src/stores/useContextStore.ts`

Add `selectedDomain: string | null` to the store state, with `setDomain()`, `clearDomain()`, hydration from localStorage key `"context-domain"`.

### Task 3.2: Add Domain Selector to Context Bar

**Files:**
- Modify: `frontend/src/components/layout/ContextBar.tsx`

Add a domain dropdown next to the region selector. Fetches domain list from `GET /api/v1/domains`. Single-select. Shows domain name with a building icon.

### Task 3.3: Wire All Stores to Pass Domain Param

**Files:**
- Modify: `frontend/src/stores/useDashboardStore.ts`
- Modify: `frontend/src/stores/useRiskStore.ts`
- Modify: `frontend/src/stores/useAlertStore.ts`
- Modify: `frontend/src/stores/useBriefingStore.ts`

In each store's fetch functions, read `selectedDomain` from `useContextStore.getState()` and pass as `?domain=X` query param.

### Task 3.4: Backend — Add Domain Param to Key Endpoints

**Files:**
- Modify: `backend/app/api/v1/risks.py` — sort by `domain_scores_json->domain` when domain param present
- Modify: `backend/app/api/v1/dashboard.py` — use domain severity for KPI calculations
- Modify: `backend/app/api/v1/briefing.py` — pass domain to briefing service

---

## Phase 4: Risk Detail — Domain Impact View

### Task 4.1: Update Frontend Types

**Files:**
- Modify: `frontend/src/lib/types.ts`

Add to `RiskDetail` interface:
```typescript
  domain_scores?: Record<string, number> | null;
  domain_impacts?: Record<string, Array<{
    variable: string;
    direction: string;
    magnitude: string;
    reasoning: string;
  }>> | null;
```

### Task 4.2: Add Domain Impact Section to Risk Detail Page

**Files:**
- Modify: `frontend/src/app/risks/[id]/page.tsx`

New section after "Impact Assessment". Shows:
- All 5 domains sorted by severity descending
- Each domain card: name, severity badge, relevance label
- Expanded view: impacted micro variables with direction arrows, magnitude badges, reasoning
- Low-relevance domains collapsed by default

### Task 4.3: Update Risk API to Include Domain Data

**Files:**
- Modify: `backend/app/api/v1/risks.py` — `_serialize_risk()` function

Add `domain_scores` and `domain_impacts` to the serialized output when `detail=True`.

---

## Phase 5: Risk List + Dashboard Domain Integration

### Task 5.1: Risk Cards Show Domain Severity

**Files:**
- Modify: `frontend/src/app/risks/page.tsx`

When a domain is selected in context:
- Show domain severity alongside base severity
- Show impacted micro variables as compact tags: "arrears_rate ↑, ltv_ratio ↓"

### Task 5.2: Dashboard Domain-Adjusted KPIs

**Files:**
- Modify: `backend/app/api/v1/dashboard.py`

When `domain` param is present:
- Use `domain_scores_json->>domain` for severity calculations instead of base `severity`
- Critical risks = those with domain severity >= 8 (not base severity)

---

## Phase 6: Briefing Domain Impact Summary

### Task 6.1: Generate Domain Variable Summary in Briefing Service

**Files:**
- Modify: `backend/app/services/briefing_service.py`

When `domain` param is passed to `generate_intelligence_brief`:
1. Collect all `domain_impacts_json[domain]` from the week's risks
2. Group by variable slug, count signal frequency, determine dominant magnitude
3. Generate consolidated summary per variable
4. Store as `domain_variable_summary` in the brief's actions or a new field

### Task 6.2: Frontend Briefing Domain Impact Section

**Files:**
- Modify: `frontend/src/app/briefing/page.tsx`

New section between Executive Summary and Week-over-Week Trends (only when domain selected):
- Each variable as a card with direction arrow, magnitude badge, signal count, narrative
- Variables sorted by magnitude then signal count

---

## Phase 7: Backfill Existing Risks

### Task 7.1: Create Backfill Script

**Files:**
- Create: `backend/app/scripts/backfill_domain_scores.py`

Batch script that:
1. Queries RiskItem records where `domain_scores_json IS NULL`
2. For each, calls `generate_domain_analysis` with the risk's data
3. Updates the record with domain scores and impacts
4. Processes in batches of 10 with 1s delay between signals
5. CLI flags: `--limit N`, `--dry-run`

---

## Summary

| Phase | Tasks | Key Deliverables |
|-------|-------|-----------------|
| **Phase 1** | 1.1-1.2 | Domain + MicroVariable models, seed data, CRUD API |
| **Phase 2** | 2.1 | AI domain analysis in orchestrator, stored on RiskItem |
| **Phase 3** | 3.1-3.4 | Domain selector in context bar, all stores pass domain param |
| **Phase 4** | 4.1-4.3 | Risk detail domain impact view (the selling point) |
| **Phase 5** | 5.1-5.2 | Risk cards + dashboard domain-adjusted KPIs |
| **Phase 6** | 6.1-6.2 | Briefing domain variable impact summary |
| **Phase 7** | 7.1 | Backfill existing risks with domain scores |
