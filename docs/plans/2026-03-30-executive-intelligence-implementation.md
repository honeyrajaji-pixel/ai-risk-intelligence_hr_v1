# Executive Intelligence Platform — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Transform the AI Risk Intelligence Platform from a data browser into a narrative-driven executive intelligence tool with source traceability, regional filtering, intelligence briefings, enriched risk detail, improved graph, watchlists, and AI-powered "So What" analysis.

**Architecture:** Five-phase incremental delivery. Each phase is independently shippable. Backend-first (API + models), then frontend. All new endpoints follow existing patterns (async SQLAlchemy, Redis caching, Pydantic schemas).

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy async, Redis, Neo4j, LangGraph, Next.js 15, Zustand, Tailwind CSS, Lucide icons.

---

## Phase 1: Source Traceability + Global Context Bar

### Task 1.1: Enhance Risk API to Include Source Signal Data

**Files:**
- Modify: `backend/app/api/v1/risks.py` (lines 52-58, the `get_risk` endpoint)
- Reference: `backend/app/models/risk.py:58` (RiskItem.raw_signal relationship already exists with `lazy="selectin"`)

**Step 1: Modify the `get_risk` endpoint to return source signal data**

The `RiskItem` model already has `raw_signal = relationship("RawSignal", lazy="selectin")` at line 58 of `risk.py`. The `selectin` strategy already eager-loads the signal. But the current endpoint just returns the raw ORM object. We need to serialize it properly.

In `backend/app/api/v1/risks.py`, replace the `get_risk` endpoint (around line 52):

```python
@router.get("/{risk_id}")
async def get_risk(risk_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(RiskItem).where(RiskItem.id == risk_id))
    risk = result.scalar_one_or_none()
    if not risk:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Risk not found")

    # Build response with source signal
    risk_data = {
        "id": str(risk.id),
        "raw_signal_id": str(risk.raw_signal_id),
        "category": risk.category.value if hasattr(risk.category, "value") else risk.category,
        "subcategory": risk.subcategory,
        "tags_json": risk.tags_json,
        "severity": risk.severity,
        "confidence": risk.confidence,
        "title": risk.title,
        "summary": risk.summary,
        "entities_json": risk.entities_json,
        "regions_json": risk.regions_json,
        "sentiment": risk.sentiment,
        "alert_level": risk.alert_level,
        "agent_used": risk.agent_used,
        "processing_metadata": risk.processing_metadata,
        "created_at": str(risk.created_at),
    }

    # Include source signal data
    if risk.raw_signal:
        risk_data["source_signal"] = {
            "id": str(risk.raw_signal.id),
            "source": risk.raw_signal.source.value if hasattr(risk.raw_signal.source, "value") else risk.raw_signal.source,
            "source_url": risk.raw_signal.source_url,
            "title": risk.raw_signal.title,
            "published_at": str(risk.raw_signal.published_at) if risk.raw_signal.published_at else None,
            "created_at": str(risk.raw_signal.created_at),
        }
    else:
        risk_data["source_signal"] = None

    return risk_data
```

**Step 2: Add source_signal summary to list endpoint**

In the same file, modify `list_risks` (line 13) to include a lightweight source reference in each item. After getting risks, build a response:

```python
    items = []
    for risk in risks:
        item = {
            "id": str(risk.id),
            "raw_signal_id": str(risk.raw_signal_id),
            "category": risk.category.value if hasattr(risk.category, "value") else risk.category,
            "subcategory": risk.subcategory,
            "tags_json": risk.tags_json,
            "severity": risk.severity,
            "confidence": risk.confidence,
            "title": risk.title,
            "summary": risk.summary,
            "entities_json": risk.entities_json,
            "regions_json": risk.regions_json,
            "sentiment": risk.sentiment,
            "alert_level": risk.alert_level,
            "agent_used": risk.agent_used,
            "created_at": str(risk.created_at),
        }
        if risk.raw_signal:
            item["source_signal"] = {
                "source": risk.raw_signal.source.value if hasattr(risk.raw_signal.source, "value") else risk.raw_signal.source,
                "source_url": risk.raw_signal.source_url,
                "title": risk.raw_signal.title,
                "published_at": str(risk.raw_signal.published_at) if risk.raw_signal.published_at else None,
            }
        items.append(item)

    return {"items": items, "total": total, "page": page, "page_size": page_size}
```

**Step 3: Verify backend works**

Run: `curl http://localhost:8000/api/v1/risks?page_size=1 | python -m json.tool`
Expected: Each risk item now has a `source_signal` object with `source`, `source_url`, `title`, `published_at`.

**Step 4: Commit**
```bash
git add backend/app/api/v1/risks.py
git commit -m "feat: include source signal data in risk API responses"
```

---

### Task 1.2: Add Region Filter to All Backend Endpoints

**Files:**
- Modify: `backend/app/api/v1/dashboard.py` (add `region` param to summary, radar, trends, themes, top-risks)
- Modify: `backend/app/api/v1/alerts.py` (add `region` param to list and count)
- Modify: `backend/app/api/v1/digests.py` (add `region` param to latest)
- Reference: `backend/app/api/v1/risks.py:28-29` (already has region filter — use same pattern)

**Step 1: Create a shared region filter helper**

Create `backend/app/services/region_filter.py`:

```python
"""Shared region filtering logic for all endpoints."""
from sqlalchemy import cast, String


def apply_region_filter(query, model_class, region: str | None):
    """Apply region filter to a SQLAlchemy query using JSON containment on regions_json."""
    if region:
        query = query.where(cast(model_class.regions_json, String).contains(region))
    return query


def region_cache_key(base_key: str, region: str | None) -> str:
    """Generate a region-aware cache key."""
    if region:
        return f"{base_key}:region:{region}"
    return base_key
```

**Step 2: Add `region` param to dashboard endpoints**

In `backend/app/api/v1/dashboard.py`, add `region: str | None = None` param to each endpoint. Import the helpers and apply filtering. For `summary`:

```python
from app.services.region_filter import apply_region_filter, region_cache_key

@router.get("/summary")
async def dashboard_summary(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
    r: aioredis.Redis = Depends(get_redis),
):
    cache_key = region_cache_key("dashboard:summary", region)
    cached = await _get_cached(r, cache_key)
    if cached:
        return cached

    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    # Base queries with optional region filter
    risk_base = select(func.count(RiskItem.id))
    if region:
        risk_base = risk_base.where(cast(RiskItem.regions_json, String).contains(region))

    total_risks = (await db.execute(risk_base)).scalar()
    critical_risks = (await db.execute(
        apply_region_filter(
            select(func.count(RiskItem.id)).where(RiskItem.severity >= 8),
            RiskItem, region
        )
    )).scalar()
    # ... same pattern for all queries
```

Apply same pattern to `/radar`, `/trends`, `/themes`, `/top-risks`. Each gets `region` param and region-aware cache key.

**Step 3: Add `region` param to alerts list and count**

In `backend/app/api/v1/alerts.py`, modify `list_alerts` and `alert_counts` to accept `region` and join through Alert.risk_item:

```python
from sqlalchemy.orm import joinedload

@router.get("")
async def list_alerts(
    level: str | None = None,
    status: AlertStatus | None = None,
    region: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(Alert).order_by(Alert.created_at.desc())
    if level:
        query = query.where(Alert.level == level)
    if status:
        query = query.where(Alert.status == status)
    if region:
        query = query.join(Alert.risk_item).where(
            cast(RiskItem.regions_json, String).contains(region)
        )
    # ... rest unchanged
```

**Step 4: Verify**

Run: `curl "http://localhost:8000/api/v1/dashboard/summary?region=South%20Africa" | python -m json.tool`
Expected: Filtered counts for South Africa only.

**Step 5: Commit**
```bash
git add backend/app/services/region_filter.py backend/app/api/v1/dashboard.py backend/app/api/v1/alerts.py backend/app/api/v1/digests.py
git commit -m "feat: add region filter param to all list/dashboard endpoints"
```

---

### Task 1.3: Create Context Store (Frontend)

**Files:**
- Create: `frontend/src/stores/useContextStore.ts`
- Modify: `frontend/src/lib/types.ts` (add source_signal to RiskItem)

**Step 1: Update types**

In `frontend/src/lib/types.ts`, add after line 47:

```typescript
export interface SourceSignal {
  id?: string;
  source: string;
  source_url: string | null;
  title: string;
  published_at: string | null;
  created_at?: string;
}
```

And add to `RiskItem` interface (after `agent_used`):
```typescript
  source_signal?: SourceSignal | null;
```

**Step 2: Create context store**

```typescript
// frontend/src/stores/useContextStore.ts
"use client";

import { create } from "zustand";

interface ContextState {
  selectedRegions: string[];
  setRegions: (regions: string[]) => void;
  clearRegions: () => void;
}

export const useContextStore = create<ContextState>((set) => ({
  selectedRegions: JSON.parse(
    typeof window !== "undefined"
      ? localStorage.getItem("context-regions") || "[]"
      : "[]"
  ),

  setRegions: (regions) => {
    localStorage.setItem("context-regions", JSON.stringify(regions));
    set({ selectedRegions: regions });
  },

  clearRegions: () => {
    localStorage.removeItem("context-regions");
    set({ selectedRegions: [] });
  },
}));
```

**Step 3: Commit**
```bash
git add frontend/src/stores/useContextStore.ts frontend/src/lib/types.ts
git commit -m "feat: add context store for global region filtering"
```

---

### Task 1.4: Create Context Bar UI Component

**Files:**
- Create: `frontend/src/components/layout/ContextBar.tsx`
- Modify: `frontend/src/app/layout.tsx` or the layout wrapper (add ContextBar below Header)

**Step 1: Build ContextBar component**

```tsx
// frontend/src/components/layout/ContextBar.tsx
"use client";

import { useState, useEffect } from "react";
import { Globe, X } from "lucide-react";
import { useContextStore } from "@/stores/useContextStore";
import api from "@/lib/api";

const REGION_GROUPS: Record<string, string[]> = {
  Africa: ["South Africa", "Nigeria", "Kenya", "Ghana", "Egypt"],
  Europe: ["United Kingdom", "Germany", "France", "Switzerland"],
  Americas: ["United States", "Canada", "Brazil"],
  "Asia-Pacific": ["China", "Japan", "India", "Australia", "Singapore"],
  "Middle East": ["UAE", "Saudi Arabia"],
  Global: ["Global"],
};

export function ContextBar() {
  const { selectedRegions, setRegions, clearRegions } = useContextStore();
  const [open, setOpen] = useState(false);
  const [availableRegions, setAvailableRegions] = useState<string[]>([]);

  useEffect(() => {
    // Fetch unique regions from backend
    api.get("/risks?page_size=1").then(({ data }) => {
      // We'll populate from a dedicated endpoint later
      // For now use the static list
    });
  }, []);

  const toggleRegion = (region: string) => {
    if (selectedRegions.includes(region)) {
      setRegions(selectedRegions.filter((r) => r !== region));
    } else {
      setRegions([...selectedRegions, region]);
    }
  };

  if (selectedRegions.length === 0 && !open) {
    return (
      <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-4 py-1.5 text-xs text-muted-foreground">
        <Globe className="h-3.5 w-3.5" />
        <button
          onClick={() => setOpen(true)}
          className="hover:text-foreground transition-colors"
        >
          All Regions — click to filter
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 border-b border-border bg-muted/30 px-4 py-1.5 text-xs">
      <Globe className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="font-medium text-foreground">Region:</span>
      <div className="flex flex-wrap gap-1">
        {selectedRegions.map((r) => (
          <span
            key={r}
            className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary"
          >
            {r}
            <button onClick={() => toggleRegion(r)}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <button
        onClick={() => setOpen(!open)}
        className="text-muted-foreground hover:text-foreground"
      >
        {open ? "Done" : "+ Add"}
      </button>
      {selectedRegions.length > 0 && (
        <button
          onClick={clearRegions}
          className="ml-auto text-muted-foreground hover:text-foreground"
        >
          Clear all
        </button>
      )}
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 border-b border-border bg-background p-4 shadow-lg">
          {Object.entries(REGION_GROUPS).map(([group, regions]) => (
            <div key={group} className="mb-3">
              <h4 className="mb-1 text-xs font-semibold text-muted-foreground uppercase">{group}</h4>
              <div className="flex flex-wrap gap-1.5">
                {regions.map((r) => (
                  <button
                    key={r}
                    onClick={() => toggleRegion(r)}
                    className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                      selectedRegions.includes(r)
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:border-primary/50"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 2: Add ContextBar to layout**

Find the main layout wrapper and add `<ContextBar />` right after `<Header />`.

**Step 3: Wire stores to pass region param**

In each store (`useRiskStore`, `useDashboardStore`, `useAlertStore`), modify fetch functions to read from `useContextStore` and pass `region` as a query param. Example for `useRiskStore.fetchRisks`:

```typescript
import { useContextStore } from "./useContextStore";

// Inside fetchRisks:
const { selectedRegions } = useContextStore.getState();
if (selectedRegions.length > 0) {
  params.region = selectedRegions[0]; // Primary region
}
```

**Step 4: Commit**
```bash
git add frontend/src/components/layout/ContextBar.tsx frontend/src/stores/
git commit -m "feat: add global context bar with region filter"
```

---

### Task 1.5: Add Source Links to Risk List and Alert Cards

**Files:**
- Modify: `frontend/src/app/risks/page.tsx` (add source line to risk cards)
- Modify: `frontend/src/app/alerts/page.tsx` (add source name to alert cards)

**Step 1: In risks page, add source line below each risk title**

After the risk title in the card, add:
```tsx
{risk.source_signal && (
  <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
    <span>{risk.source_signal.source.replace("rss_", "").replace("_", " ").toUpperCase()}</span>
    {risk.source_signal.published_at && (
      <>
        <span>·</span>
        <span>{new Date(risk.source_signal.published_at).toLocaleDateString()}</span>
      </>
    )}
    {risk.source_signal.source_url && (
      <>
        <span>·</span>
        <a
          href={risk.source_signal.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary hover:underline"
        >
          View Original →
        </a>
      </>
    )}
  </div>
)}
```

**Step 2: Same pattern for alert cards**

The alert has `risk_item` which has `raw_signal`. We need the alert list API to include the chain. For now, show the risk_item title as a link to the risk detail page.

**Step 3: Commit**
```bash
git add frontend/src/app/risks/page.tsx frontend/src/app/alerts/page.tsx
git commit -m "feat: add source signal links to risk and alert cards"
```

---

## Phase 2: Risk Detail Story Page

### Task 2.1: Enhance Risk Detail API with Correlations and Timeline

**Files:**
- Modify: `backend/app/api/v1/risks.py` (enhance `get_risk` endpoint)
- Reference: `backend/app/graph/operations.py:47` (get_risk_correlations)

**Step 1: Add correlations and timeline to risk detail response**

In the `get_risk` endpoint, after building `risk_data`, add:

```python
from app.graph.connection import get_neo4j_driver

# Correlated risks from Neo4j
try:
    driver = await get_neo4j_driver()
    from app.graph.operations import get_risk_correlations
    correlated = await get_risk_correlations(driver, str(risk.id), limit=5)
    risk_data["correlated_risks"] = [
        {"id": c.get("id"), "title": c.get("title"), "severity": c.get("severity"), "category": c.get("category")}
        for c in correlated
    ]
except Exception:
    risk_data["correlated_risks"] = []

# Timeline events
timeline = []
if risk.raw_signal:
    timeline.append({
        "event": "Signal ingested",
        "date": str(risk.raw_signal.created_at),
        "type": "signal",
    })
timeline.append({
    "event": "Risk identified",
    "date": str(risk.created_at),
    "detail": f"Severity: {risk.severity}/10",
    "type": "risk",
})

# Check for alert
from app.models.alert import Alert
alert_result = await db.execute(
    select(Alert).where(Alert.risk_item_id == risk.id).order_by(Alert.created_at)
)
alerts_for_risk = alert_result.scalars().all()
for a in alerts_for_risk:
    timeline.append({
        "event": f"Alert created ({a.level})",
        "date": str(a.created_at),
        "type": "alert",
    })
    if a.status.value != "new":
        timeline.append({
            "event": f"Status: {a.status.value}",
            "date": str(a.updated_at),
            "type": "status",
        })

risk_data["timeline"] = timeline
risk_data["alerts"] = [
    {"id": str(a.id), "level": a.level, "status": a.status.value, "title": a.title, "acknowledged_by": a.acknowledged_by}
    for a in alerts_for_risk
]
```

**Step 2: Verify**

Run: `curl http://localhost:8000/api/v1/risks/<some-risk-id> | python -m json.tool`
Expected: Response now includes `source_signal`, `correlated_risks`, `timeline`, `alerts`.

**Step 3: Commit**
```bash
git add backend/app/api/v1/risks.py
git commit -m "feat: enrich risk detail API with correlations, timeline, alerts"
```

---

### Task 2.2: Redesign Risk Detail Frontend Page

**Files:**
- Modify: `frontend/src/app/risks/[id]/page.tsx` (complete redesign)
- Modify: `frontend/src/lib/types.ts` (add new types)

**Step 1: Add new types**

```typescript
export interface RiskTimeline {
  event: string;
  date: string;
  detail?: string;
  type: "signal" | "risk" | "alert" | "status";
}

export interface CorrelatedRisk {
  id: string;
  title: string;
  severity: number;
  category: string;
}

export interface RiskDetail extends RiskItem {
  source_signal: SourceSignal | null;
  correlated_risks: CorrelatedRisk[];
  timeline: RiskTimeline[];
  alerts: Array<{
    id: string;
    level: string;
    status: string;
    title: string;
    acknowledged_by: string | null;
  }>;
}
```

**Step 2: Redesign the risk detail page**

Build the full dossier layout with sections:
1. Header with severity badge, confidence, date, category
2. Source Signal card with "View Original" link
3. AI Analysis (summary)
4. Impact Assessment (from processing_metadata if available)
5. Connected Risks (from correlated_risks)
6. Affected Entities (chips)
7. Affected Regions (chips)
8. Timeline (vertical timeline UI)
9. Alert Status (if alerts exist)
10. Recommended Actions (from processing_metadata if available)

This is a large component — build it section by section using Tailwind cards.

**Step 3: Commit**
```bash
git add frontend/src/app/risks/[id]/page.tsx frontend/src/lib/types.ts
git commit -m "feat: redesign risk detail page as intelligence dossier"
```

---

## Phase 3: Intelligence Briefing Room

### Task 3.1: Create IntelligenceBrief Model

**Files:**
- Create: `backend/app/models/intelligence_brief.py`
- Modify: `backend/app/models/__init__.py` (export new model)

**Step 1: Create the model**

```python
# backend/app/models/intelligence_brief.py
from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class IntelligenceBrief(Base, TimestampMixin):
    __tablename__ = "intelligence_briefs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    brief_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), unique=True, index=True)
    narrative: Mapped[str] = mapped_column(Text)
    clusters_json: Mapped[list | None] = mapped_column(JSON)
    trends_json: Mapped[dict | None] = mapped_column(JSON)
    actions_json: Mapped[list | None] = mapped_column(JSON)
    region_filter: Mapped[str | None] = mapped_column(String(128), nullable=True)
```

**Step 2: Add to models __init__.py**

Add `IntelligenceBrief` to the imports and `__all__`.

**Step 3: Generate migration**

```bash
cd backend && alembic revision --autogenerate -m "add intelligence_briefs table"
alembic upgrade head
```

**Step 4: Commit**
```bash
git add backend/app/models/intelligence_brief.py backend/app/models/__init__.py backend/alembic/versions/
git commit -m "feat: add IntelligenceBrief model and migration"
```

---

### Task 3.2: Create Briefing Service

**Files:**
- Create: `backend/app/services/briefing_service.py`

**Step 1: Build the service**

Core logic:
1. **Clustering**: Group risks from last 7 days by shared entities (2+ shared = same cluster) or same category+region
2. **Narrative**: LLM-generated daily brief from clusters
3. **Trends**: Compare this week's category counts vs last week
4. **Actions**: LLM-generated recommended actions from top clusters

```python
# backend/app/services/briefing_service.py
"""Intelligence briefing generation service."""

import json
import structlog
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from uuid import uuid4

from sqlalchemy.orm import Session
from sqlalchemy import select, func, desc, cast, String

from app.models.risk import RiskItem
from app.models.alert import Alert
from app.models.signal import RawSignal
from app.models.intelligence_brief import IntelligenceBrief
from app.config import get_settings

logger = structlog.get_logger()
settings = get_settings()


def _cluster_risks(risks: list[RiskItem]) -> list[dict]:
    """Group risks into threat clusters based on shared entities."""
    clusters = []
    assigned = set()

    for i, risk in enumerate(risks):
        if str(risk.id) in assigned:
            continue

        cluster_risks = [risk]
        assigned.add(str(risk.id))
        risk_entities = {e["name"].lower() for e in (risk.entities_json or [])}

        for j, other in enumerate(risks):
            if i == j or str(other.id) in assigned:
                continue
            other_entities = {e["name"].lower() for e in (other.entities_json or [])}
            shared = risk_entities & other_entities

            if len(shared) >= 2 or (
                risk.category == other.category
                and set(risk.regions_json or []) & set(other.regions_json or [])
            ):
                cluster_risks.append(other)
                assigned.add(str(other.id))

        # Build cluster summary
        all_entities = set()
        all_regions = set()
        all_sources = set()
        max_severity = 0
        for cr in cluster_risks:
            for e in (cr.entities_json or []):
                all_entities.add(e["name"])
            for r in (cr.regions_json or []):
                all_regions.add(r)
            if cr.raw_signal:
                src = cr.raw_signal.source.value if hasattr(cr.raw_signal.source, "value") else cr.raw_signal.source
                all_sources.add(src.replace("rss_", "").upper())
            max_severity = max(max_severity, cr.severity)

        clusters.append({
            "title": cluster_risks[0].title,
            "category": cluster_risks[0].category.value if hasattr(cluster_risks[0].category, "value") else cluster_risks[0].category,
            "risk_count": len(cluster_risks),
            "max_severity": max_severity,
            "risk_ids": [str(r.id) for r in cluster_risks],
            "entities": sorted(all_entities)[:10],
            "regions": sorted(all_regions),
            "sources": sorted(all_sources),
        })

    clusters.sort(key=lambda c: c["max_severity"], reverse=True)
    return clusters


def _compute_trends(db: Session, region: str | None = None) -> dict:
    """Compare this week vs last week risk counts by category."""
    now = datetime.now(timezone.utc)
    this_week_start = now - timedelta(days=7)
    last_week_start = now - timedelta(days=14)

    def count_by_category(start, end):
        query = (
            select(RiskItem.category, func.count(RiskItem.id))
            .where(RiskItem.created_at >= start, RiskItem.created_at < end)
            .group_by(RiskItem.category)
        )
        if region:
            query = query.where(cast(RiskItem.regions_json, String).contains(region))
        return {row[0].value if hasattr(row[0], "value") else row[0]: row[1] for row in db.execute(query).all()}

    this_week = count_by_category(this_week_start, now)
    last_week = count_by_category(last_week_start, this_week_start)

    trends = {}
    all_categories = set(this_week.keys()) | set(last_week.keys())
    for cat in all_categories:
        tw = this_week.get(cat, 0)
        lw = last_week.get(cat, 0)
        if lw == 0:
            direction = "new" if tw > 0 else "stable"
            pct = 0
        else:
            pct = round(((tw - lw) / lw) * 100)
            direction = "up" if pct > 10 else "down" if pct < -10 else "stable"
        trends[cat] = {"this_week": tw, "last_week": lw, "change_pct": pct, "direction": direction}

    return trends


def generate_intelligence_brief(db: Session, region: str | None = None) -> dict:
    """Generate the full intelligence brief."""
    now = datetime.now(timezone.utc)
    brief_date = now.date()
    lookback = now - timedelta(days=7)

    # Get recent risks
    query = (
        select(RiskItem)
        .where(RiskItem.created_at >= lookback)
        .order_by(desc(RiskItem.severity))
    )
    if region:
        query = query.where(cast(RiskItem.regions_json, String).contains(region))
    risks = db.execute(query).scalars().all()

    # Cluster risks
    clusters = _cluster_risks(risks)

    # Compute trends
    trends = _compute_trends(db, region)

    # Generate narrative (template fallback — LLM version later)
    total_risks = len(risks)
    critical = sum(1 for r in risks if r.severity >= 8)
    top_cluster = clusters[0] if clusters else None

    narrative_parts = [f"**Intelligence Brief — {brief_date.strftime('%B %d, %Y')}**\n"]
    if region:
        narrative_parts.append(f"*Filtered for: {region}*\n")
    narrative_parts.append(
        f"{total_risks} risks identified in the past 7 days, {critical} at critical severity.\n"
    )
    if top_cluster:
        narrative_parts.append(
            f"The highest-priority cluster involves **{top_cluster['title']}** "
            f"({top_cluster['risk_count']} related risks, max severity {top_cluster['max_severity']}/10). "
            f"Affected entities include {', '.join(top_cluster['entities'][:5])}."
        )

    # Generate action items (template fallback)
    actions = []
    for i, cluster in enumerate(clusters[:5]):
        urgency = "URGENT" if cluster["max_severity"] >= 8 else "REVIEW" if cluster["max_severity"] >= 5 else "MONITOR"
        actions.append({
            "urgency": urgency,
            "text": f"Review {cluster['category']} risks: {cluster['title']} ({cluster['risk_count']} signals)",
            "cluster_index": i,
        })

    narrative = "\n".join(narrative_parts)

    # Upsert brief
    existing = db.execute(
        select(IntelligenceBrief).where(
            IntelligenceBrief.brief_date == datetime.combine(brief_date, datetime.min.time()).replace(tzinfo=timezone.utc)
        )
    ).scalar_one_or_none()

    if existing:
        existing.narrative = narrative
        existing.clusters_json = clusters
        existing.trends_json = trends
        existing.actions_json = actions
        existing.region_filter = region
        brief = existing
    else:
        brief = IntelligenceBrief(
            brief_date=datetime.combine(brief_date, datetime.min.time()).replace(tzinfo=timezone.utc),
            narrative=narrative,
            clusters_json=clusters,
            trends_json=trends,
            actions_json=actions,
            region_filter=region,
        )
        db.add(brief)

    db.commit()
    db.refresh(brief)

    return {
        "id": str(brief.id),
        "brief_date": str(brief.brief_date),
        "narrative": brief.narrative,
        "clusters": brief.clusters_json,
        "trends": brief.trends_json,
        "actions": brief.actions_json,
        "region_filter": brief.region_filter,
        "total_risks": total_risks,
        "critical_risks": critical,
    }
```

**Step 2: Commit**
```bash
git add backend/app/services/briefing_service.py
git commit -m "feat: add intelligence briefing service with clustering and trends"
```

---

### Task 3.3: Create Briefing API Endpoints

**Files:**
- Create: `backend/app/api/v1/briefing.py`
- Modify: `backend/app/api/v1/__init__.py` or wherever routers are registered

**Step 1: Create the router**

```python
# backend/app/api/v1/briefing.py
from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db, SyncSessionLocal
from app.models.intelligence_brief import IntelligenceBrief
from app.services.briefing_service import generate_intelligence_brief

router = APIRouter()


@router.get("/latest")
async def latest_brief(
    region: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(IntelligenceBrief).order_by(IntelligenceBrief.brief_date.desc()).limit(1)
    )
    brief = result.scalar_one_or_none()
    if not brief:
        raise HTTPException(status_code=404, detail="No briefs available yet. Generate one first.")
    return {
        "id": str(brief.id),
        "brief_date": str(brief.brief_date),
        "narrative": brief.narrative,
        "clusters": brief.clusters_json,
        "trends": brief.trends_json,
        "actions": brief.actions_json,
        "region_filter": brief.region_filter,
    }


@router.post("/generate")
async def generate_brief(region: str | None = None):
    """Generate intelligence brief (runs synchronously with sync DB)."""
    sync_db = SyncSessionLocal()
    try:
        result = generate_intelligence_brief(sync_db, region=region)
        return {"message": "Brief generated successfully", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Brief generation failed: {str(e)}")
    finally:
        sync_db.close()
```

**Step 2: Register the router**

Find where routers are included (likely `backend/app/api/v1/__init__.py` or `backend/app/main.py`) and add:
```python
from app.api.v1.briefing import router as briefing_router
app.include_router(briefing_router, prefix="/api/v1/briefing", tags=["briefing"])
```

**Step 3: Verify**

```bash
curl -X POST "http://localhost:8000/api/v1/briefing/generate" | python -m json.tool
curl "http://localhost:8000/api/v1/briefing/latest" | python -m json.tool
```

**Step 4: Commit**
```bash
git add backend/app/api/v1/briefing.py backend/app/main.py
git commit -m "feat: add briefing API endpoints"
```

---

### Task 3.4: Build Briefing Room Frontend Page

**Files:**
- Create: `frontend/src/app/briefing/page.tsx`
- Create: `frontend/src/stores/useBriefingStore.ts`
- Modify: `frontend/src/components/layout/Sidebar.tsx` (replace Digest with Briefing)

**Step 1: Create briefing store**

```typescript
// frontend/src/stores/useBriefingStore.ts
"use client";

import { create } from "zustand";
import api from "@/lib/api";
import { useContextStore } from "./useContextStore";

interface ThreatCluster {
  title: string;
  category: string;
  risk_count: number;
  max_severity: number;
  risk_ids: string[];
  entities: string[];
  regions: string[];
  sources: string[];
}

interface TrendData {
  [category: string]: {
    this_week: number;
    last_week: number;
    change_pct: number;
    direction: "up" | "down" | "stable" | "new";
  };
}

interface ActionItem {
  urgency: "URGENT" | "REVIEW" | "MONITOR";
  text: string;
  cluster_index: number;
}

interface BriefingState {
  narrative: string | null;
  clusters: ThreatCluster[];
  trends: TrendData | null;
  actions: ActionItem[];
  briefDate: string | null;
  loading: boolean;
  error: string | null;
  fetchLatest: () => Promise<void>;
  generate: () => Promise<void>;
}

export const useBriefingStore = create<BriefingState>((set) => ({
  narrative: null,
  clusters: [],
  trends: null,
  actions: [],
  briefDate: null,
  loading: false,
  error: null,

  fetchLatest: async () => {
    set({ loading: true, error: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions[0];
      const { data } = await api.get("/briefing/latest", { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        briefDate: data.brief_date,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to load brief", loading: false });
    }
  },

  generate: async () => {
    set({ loading: true, error: null });
    try {
      const { selectedRegions } = useContextStore.getState();
      const params: Record<string, string> = {};
      if (selectedRegions.length > 0) params.region = selectedRegions[0];
      const { data } = await api.post("/briefing/generate", null, { params });
      set({
        narrative: data.narrative,
        clusters: data.clusters || [],
        trends: data.trends,
        actions: data.actions || [],
        briefDate: data.brief_date,
        loading: false,
      });
    } catch (e: any) {
      set({ error: e.response?.data?.detail || "Failed to generate brief", loading: false });
    }
  },
}));
```

**Step 2: Build the briefing page**

The page should have:
- Header with "Generate Brief" button and date
- Narrative section (rendered as markdown)
- Threat Clusters section (expandable cards with severity indicator, entities, sources)
- Trend Comparison cards (category cards with arrows and percentages)
- Action Items section (prioritized list with urgency badges)

**Step 3: Update sidebar navigation**

In `frontend/src/components/layout/Sidebar.tsx` line 33, change:
```typescript
{ name: "Digest", href: "/digest", icon: FileText },
```
to:
```typescript
{ name: "Briefing", href: "/briefing", icon: FileText },
```

**Step 4: Commit**
```bash
git add frontend/src/app/briefing/ frontend/src/stores/useBriefingStore.ts frontend/src/components/layout/Sidebar.tsx
git commit -m "feat: add intelligence briefing room page"
```

---

## Phase 4: Graph Improvements + Watchlists

### Task 4.1: Improve Graph Page UX

**Files:**
- Modify: `frontend/src/app/graph/page.tsx`
- Modify: `frontend/src/components/graph/GraphCanvas.tsx`

**Step 1: Change default behavior**

Instead of loading 80 nodes on mount, show the search UI first:
- Empty state: "Search for a risk, entity, or region to explore connections"
- Only load graph data after user searches or selects an entry point
- Reduce default depth to 1 (immediate neighbors only)

**Step 2: Add breadcrumb navigation**

Track exploration path as the user clicks nodes:
```typescript
const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; label: string }>>([]);
```

**Step 3: Add plain-English summary panel**

When a node is selected, show a summary like: "ABSA is connected to 12 risks, 3 of which are critical."

**Step 4: Commit**
```bash
git add frontend/src/app/graph/page.tsx frontend/src/components/graph/
git commit -m "feat: improve graph UX with search-first, breadcrumbs, summary"
```

---

### Task 4.2: Create Watchlist Model and API

**Files:**
- Create: `backend/app/models/watchlist.py`
- Create: `backend/app/api/v1/watchlists.py`
- Modify: `backend/app/models/__init__.py`

**Step 1: Create watchlist model**

```python
# backend/app/models/watchlist.py
from uuid import UUID, uuid4

from sqlalchemy import JSON, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Watchlist(Base, TimestampMixin):
    __tablename__ = "watchlists"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(256))
    regions_json: Mapped[list | None] = mapped_column(JSON)
    entities_json: Mapped[list | None] = mapped_column(JSON)
    categories_json: Mapped[list | None] = mapped_column(JSON)
```

**Step 2: Create CRUD endpoints**

Standard CRUD: GET /, GET /{id}, POST /, PATCH /{id}, DELETE /{id}
Plus: GET /{id}/summary — returns matching risk count, new risks since last check, trend

**Step 3: Generate migration, register router**

**Step 4: Commit**
```bash
git add backend/app/models/watchlist.py backend/app/api/v1/watchlists.py backend/app/models/__init__.py
git commit -m "feat: add watchlist model and CRUD API"
```

---

### Task 4.3: Build Watchlist Frontend Page

**Files:**
- Create: `frontend/src/app/watchlist/page.tsx`
- Create: `frontend/src/stores/useWatchlistStore.ts`
- Modify: `frontend/src/components/layout/Sidebar.tsx` (add Watchlist nav item)

**Step 1: Create watchlist store with CRUD operations**

**Step 2: Build watchlist page**
- List of watchlist cards showing name, regions, entities, categories
- Each card shows new risk count and trend direction
- "View Filtered Dashboard" button that sets context store regions
- Create/edit modal for watchlist management

**Step 3: Add to sidebar navigation** (add after Graph)

```typescript
{ name: "Watchlist", href: "/watchlist", icon: Eye },
```

**Step 4: Commit**
```bash
git add frontend/src/app/watchlist/ frontend/src/stores/useWatchlistStore.ts frontend/src/components/layout/Sidebar.tsx
git commit -m "feat: add watchlist page with create/edit/delete"
```

---

## Phase 5: AI "So What" + Export

### Task 5.1: Add Impact Assessment to Signal Processing

**Files:**
- Modify: `backend/app/agents/orchestrator.py` (add new node after `determine_alert`)
- Modify: `backend/app/agents/prompts/` (add impact assessment prompt)

**Step 1: Add a new orchestrator node `generate_impact_assessment`**

After the alert determination node, add:

```python
def generate_impact_assessment(state: OrchestratorState) -> dict:
    """Generate impact assessment and recommended actions."""
    prompt = f"""You are a risk intelligence analyst at a major bank.

Given this risk:
Title: {state.get('risk_title', '')}
Category: {state.get('category', '')}
Severity: {state.get('severity', 0)}/10
Summary: {state.get('summary', '')}
Entities: {state.get('entities', [])}
Regions: {state.get('regions', [])}

Provide:
1. IMPACT ASSESSMENT (2-3 sentences): Who is affected? What's the potential business impact?
2. RECOMMENDED ACTIONS (2-3 bullet points): Specific next steps
3. URGENCY: One of "immediate", "this_week", "monitor"

Return as JSON: {{"impact_assessment": "...", "recommended_actions": ["...", "..."], "urgency": "..."}}"""

    result = call_llm(prompt)
    return {
        "impact_assessment": result.get("impact_assessment", ""),
        "recommended_actions": result.get("recommended_actions", []),
        "urgency": result.get("urgency", "monitor"),
    }
```

**Step 2: Store in processing_metadata**

In the persist step, merge these fields into `RiskItem.processing_metadata`.

**Step 3: Commit**
```bash
git add backend/app/agents/orchestrator.py
git commit -m "feat: add AI impact assessment to signal processing pipeline"
```

---

### Task 5.2: Add PDF Export to Briefing

**Files:**
- Create: `backend/app/services/pdf_export.py`
- Modify: `backend/app/api/v1/briefing.py` (add export endpoint)

**Step 1: Install reportlab or weasyprint**

```bash
pip install reportlab
```

**Step 2: Create PDF generation service**

Generate a styled PDF from the IntelligenceBrief data — header, narrative, clusters table, trends, actions.

**Step 3: Add export endpoint**

```python
@router.get("/export/pdf")
async def export_brief_pdf(db: AsyncSession = Depends(get_db)):
    # Get latest brief, generate PDF, return FileResponse
    ...
```

**Step 4: Add "Export PDF" button to briefing page frontend**

**Step 5: Commit**
```bash
git add backend/app/services/pdf_export.py backend/app/api/v1/briefing.py
git commit -m "feat: add PDF export for intelligence briefs"
```

---

### Task 5.3: Add Unique Regions API Endpoint

**Files:**
- Modify: `backend/app/api/v1/risks.py` (add `/regions` endpoint)

**Step 1: Create endpoint to list all unique regions**

```python
@router.get("/regions")
async def list_regions(db: AsyncSession = Depends(get_db)):
    """Return all unique regions across all risks."""
    result = await db.execute(select(RiskItem.regions_json).where(RiskItem.regions_json.isnot(None)))
    all_regions = set()
    for row in result.scalars().all():
        if isinstance(row, list):
            all_regions.update(row)
    return sorted(all_regions)
```

**Step 2: Use this in the ContextBar component to populate region dropdown dynamically**

**Step 3: Commit**
```bash
git add backend/app/api/v1/risks.py frontend/src/components/layout/ContextBar.tsx
git commit -m "feat: add dynamic regions endpoint and populate context bar"
```

---

## Summary

| Phase | Tasks | Key Deliverables |
|-------|-------|-----------------|
| **Phase 1** | 1.1-1.5 | Source links on all risk/alert cards, global region filter bar, context store |
| **Phase 2** | 2.1-2.2 | Rich risk detail page with source, correlations, timeline, entities |
| **Phase 3** | 3.1-3.4 | IntelligenceBrief model, clustering service, briefing page replaces digest |
| **Phase 4** | 4.1-4.3 | Search-first graph, breadcrumbs, watchlist CRUD page |
| **Phase 5** | 5.1-5.3 | AI impact assessment in pipeline, PDF export, dynamic regions |
