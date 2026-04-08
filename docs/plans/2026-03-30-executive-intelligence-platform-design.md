# Executive Intelligence Platform — Design Document

**Date:** 2026-03-30
**Status:** Approved
**Target User:** ABSA (South African bank) risk professionals

## Problem Statement

The AI Risk Intelligence Platform processes signals into risks, alerts, and digests, but:
1. **No source traceability** — Risks/alerts/digests don't link back to original news articles or source signals
2. **No regional focus** — No way to scope the platform to a specific region (e.g., South Africa for ABSA)
3. **No coherent story** — Data is fragmented across pages with no narrative thread, no actionable insight, and no connected picture
4. **Graph adds complexity without value** — Force-graph visualization is overwhelming and hard to use
5. **No personalization** — Can't track specific entities, regions, or topics of interest

## Design — Five Pillars

---

### Pillar 1: Source Traceability

**Goal:** Every risk, alert, and digest item links back to the original signal/article.

#### Backend
- Enhance risk API responses to include full `RawSignal` data via the existing FK relationship (`RiskItem.raw_signal_id`)
- Chain-load: Alert → RiskItem → RawSignal
- Fields exposed: `source_url`, `source` (enum name), `title`, `published_at`

#### Frontend
- **Risk list cards:** Subtle source line: `Reuters · Mar 28, 2026 [View Original →]`
- **Risk detail page:** Dedicated "Source Signal" card with original article title, source, date, and clickable link
- **Alert cards:** Source name inline
- **Digest/Briefing top risks:** Link to risk detail (which has the source)

#### Display Format
```
📰 Reuters · Mar 28, 2026  [View Original →]
```

---

### Pillar 2: Global Context Bar (Region Filter)

**Goal:** Persistent region selector that scopes ALL pages to show only region-relevant content.

#### UI — Context Bar Component
Persistent bar below header on all pages:
```
🌍 Region: [South Africa ▼]  │  Showing 47 of 866 risks  │  [Clear Filter]
```

- Multi-select region dropdown with search, grouped by continent
- Stored in localStorage + `useContextStore` (Zustand)
- Survives page navigation and refresh
- Scope indicator shows filtered vs total count

#### Backend
- New optional `region` query param on all list/aggregate endpoints:
  - `/risks`, `/alerts`, `/alerts/count`
  - `/dashboard/summary`, `/radar`, `/trends`, `/themes`, `/top-risks`
  - `/digests/latest`
  - `/signals`
- Filter logic: PostgreSQL JSON containment on `regions_json`
- Cache keys become region-aware: `dashboard:summary:{region_hash}`

#### Frontend
- New `useContextStore` holds `selectedRegions: string[]`
- Every store's fetch functions pass `region` param from context store
- All pages re-fetch when region changes

---

### Pillar 3: Intelligence Briefing Room

**Goal:** Replace basic digest with an executive-ready intelligence briefing that tells a story.

#### New Page: `/briefing` (replaces `/digest`)

##### 3a. Daily Narrative
LLM-generated intelligence brief from the day's risks, grouped by theme:
```
Today's Key Developments:
South African banking sector faces elevated fraud risk as three
independent signals indicate coordinated card-skimming operations
targeting ATM networks in Gauteng province...
```
- Respects global region filter
- Includes "So What" analysis — impact and recommended actions

##### 3b. Threat Clusters
Group related risks into clusters based on shared entities, regions, or categories:
```
🔴 ATM Fraud Cluster (3 risks)
   Severity trend: ↑ Rising
   Regions: South Africa, Nigeria
   Entities: ABSA, Standard Bank, FNB
   Sources: Reuters, BIS Bulletin
```
- Clustering logic: Risks sharing 2+ entities OR same region+category within 7-day window
- Each cluster is expandable to show individual risks

##### 3c. Trend Comparison
- Week-over-week deltas by category: "Fraud risks ↑ 40%" / "Regulatory → Stable"
- Simple trend cards with directional arrows

##### 3d. Action Items
AI-generated recommended actions from the day's intelligence:
```
1. 🔴 URGENT: Review ATM monitoring for Gauteng branches
2. 🟡 REVIEW: Assess AI model governance compliance ahead of SARB deadline
3. 🟢 MONITOR: Climate risk exposure in agricultural lending portfolio
```

##### 3e. Export
- PDF export — styled briefing document
- Email digest — configurable daily/weekly delivery to stakeholders

#### Backend
- New model: `IntelligenceBrief` — stores briefs with clusters, narrative, actions, trends
- New service: `briefing_service.py` — clustering, narrative generation, trend comparison
- New endpoint: `POST /api/v1/briefing/generate`, `GET /api/v1/briefing/latest`
- Clustering algorithm: Group risks by shared entity count (threshold: 2+), then by region+category

---

### Pillar 4: Risk Detail as Story Page

**Goal:** Transform risk detail from a data card into a full intelligence dossier.

#### Redesigned `/risks/[id]` Page

Sections (top to bottom):
1. **Header:** Title, severity badge, confidence, date, category breadcrumb
2. **Source Signal:** Original article with title, source name, date, [View Original →] link
3. **AI Analysis:** Risk summary (existing)
4. **So What — Impact Assessment:** LLM-generated impact analysis (who's affected, estimated exposure)
5. **Connected Risks:** From Neo4j CORRELATED_WITH — shown as linked cards, not a graph
6. **Affected Entities:** Chips/tags for each entity with type
7. **Affected Regions:** Region chips
8. **Timeline:** Visual timeline: Signal ingested → Risk identified → Alert created → Status changes
9. **Alert Status:** Current status with action buttons (Escalate, Resolve)
10. **Recommended Actions:** AI-generated 2-3 specific next steps

#### Backend
- Enhance `GET /risks/{id}` response to include:
  - Full `RawSignal` data (existing FK)
  - Correlated risks from Neo4j (call existing graph service)
  - Timeline events (constructed from timestamps)
- New fields in `RiskItem.processing_metadata`: `impact_assessment`, `recommended_actions`
- Populated during signal processing (new orchestrator node)

---

### Pillar 5: Improved Graph + Watchlists + AI "So What"

#### 5a. Guided Graph Exploration
- **Entry point:** Search-first UI — "Search for a risk, entity, or region to explore"
- **Focused subgraph:** Show depth 1-2 neighborhood of selected item, not 80 random nodes
- **Simplified visuals:** Fewer node types by default (Risk + Entity), larger labels, better spacing
- **Breadcrumb navigation:** `ABSA → Card Fraud → ATM Skimming → Gauteng`
- **Summary panel:** Plain-English summary of what the user is looking at

#### 5b. Watchlists
New page: `/watchlist`

- User-defined focus areas with regions, entities, and categories
- Each watchlist shows: new risk count since last visit, trend direction
- "View Filtered Dashboard" button sets the global context bar
- Notification triggers: new risks matching a watchlist criteria

##### Backend
- New model: `Watchlist` — `id`, `name`, `regions_json`, `entities_json`, `categories_json`
- CRUD endpoints + `GET /watchlist/{id}/summary`
- Notification creation when new risks match watchlist criteria

#### 5c. AI "So What" Analysis
- New orchestrator node: `generate_impact_assessment`
- During signal processing, LLM produces:
  - Impact statement (who's affected and how)
  - Recommended actions (2-3 specific next steps)
  - Urgency level (Immediate / This week / Monitor)
- Stored in `RiskItem.processing_metadata`

---

## Implementation Priority

| Phase | Scope | Pages Touched |
|-------|-------|---------------|
| **Phase 1** | Source traceability + Global context bar | All pages (backend filters + frontend context store) |
| **Phase 2** | Risk detail story page + AI "So What" in processing | `/risks/[id]`, orchestrator |
| **Phase 3** | Intelligence Briefing Room | `/briefing` (new), remove `/digest` |
| **Phase 4** | Graph improvements + Watchlists | `/graph`, `/watchlist` (new) |
| **Phase 5** | PDF/Email export + Notification triggers | `/briefing`, notifications |

---

## New Models

```
IntelligenceBrief
  - id (UUID)
  - brief_date (Date, unique)
  - narrative (Text) — LLM-generated daily narrative
  - clusters_json (JSON) — threat clusters with risk IDs
  - trends_json (JSON) — week-over-week category trends
  - actions_json (JSON) — recommended action items
  - region_filter (String, nullable) — region context used
  - created_at, updated_at

Watchlist
  - id (UUID)
  - name (String)
  - regions_json (JSON list)
  - entities_json (JSON list)
  - categories_json (JSON list)
  - created_at, updated_at
```

## New Endpoints

```
GET/POST  /api/v1/briefing/generate
GET       /api/v1/briefing/latest
GET       /api/v1/briefing/{date}
GET       /api/v1/briefing/export/pdf

CRUD      /api/v1/watchlists
GET       /api/v1/watchlists/{id}/summary
```

## Existing Endpoint Changes

All list endpoints gain optional `region` query parameter.
Risk detail endpoint gains correlated risks + timeline + source signal in response.
