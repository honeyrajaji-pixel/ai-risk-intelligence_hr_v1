# AI Risk Intelligence Platform

An AI-powered early warning and risk monitoring system that transforms raw signals from regulatory bodies, news feeds, and market data into actionable intelligence for financial institutions.

## Overview

The platform continuously ingests risk signals from 34+ configured sources (SARB, BIS, ECB, Reuters, NewsAPI, and custom RSS feeds), processes them through a multi-agent AI pipeline, and delivers narrative-driven intelligence briefs, alerts, and risk assessments.

Built for financial institutions operating in complex regulatory environments, with initial focus on the South African banking sector (ABSA Group).

## Key Features

- **Source Traceability** - Every risk links back to its original signal with source URL, publication date, and full audit trail
- **Global Region Filter** - Persistent context bar scopes the entire platform (dashboard, alerts, digest) to any region
- **Intelligence Briefings** - AI-generated narrative briefs with threat clusters, week-over-week trends, and recommended actions
- **Knowledge Graph** - Interactive force-graph visualization of risk correlations, entity relationships, and regional impact
- **Custom Watchlists** - User-defined focus areas tracking specific entities, regions, and categories with matching risk counts
- **AI Impact Assessment** - "So What" analysis for every risk: who's affected, estimated exposure, recommended actions
- **Risk Detail Dossier** - Full intelligence page with source signal, connected risks, timeline, entities, and alerts
- **Automated Pipeline** - Scheduled ingestion, processing, and digest generation with on/off toggles per task
- **AI Copilot** - RAG-powered chat assistant for querying risk intelligence with source citations

## Tech Stack

### Backend
- **Python 3.12** / **FastAPI** - Async REST API with Pydantic schemas
- **SQLAlchemy** (async) - PostgreSQL ORM with Alembic migrations
- **Celery** + **Redis** - Background task processing with beat scheduler
- **LangGraph** - Multi-agent orchestration with 4 specialist agents (News, Regulatory, Fraud, Internal Risk)
- **OpenAI GPT-4o** - Signal classification, entity extraction, severity scoring, impact assessment
- **Neo4j** - Knowledge graph for risk-entity-region relationships and correlation discovery
- **Qdrant** - Vector database for semantic risk search and RAG context

### Frontend
- **Next.js 15** / **TypeScript** - React server components with App Router
- **Zustand** - State management with 10+ stores
- **Tailwind CSS** - Utility-first styling with dark/light mode
- **react-force-graph-2d** - Interactive canvas-based graph visualization
- **Lucide Icons** - Consistent icon system

### Infrastructure
- **Docker Compose** - PostgreSQL 16, Redis 7, Neo4j 5, Qdrant
- **Celery Beat** - Scheduled RSS ingestion (30 min), NewsAPI (1 hr), processing (10 min), daily digest (6 AM UTC)

## Architecture

```
External Sources (RSS, NewsAPI, CSV)
    |
RawSignal (persisted, deduplicated)
    |
[LangGraph Orchestrator]
classify -> route -> agents -> aggregate -> alert -> impact -> persist
    |
Three-way Persistence:
+-- PostgreSQL: RiskItem, Alert, Notification
+-- Qdrant: Vector embedding for semantic search
+-- Neo4j: Knowledge graph (Risk, Entity, Region, Signal nodes)
    |
Frontend:
+-- Dashboard: KPIs, radar, trends, themes, top risks
+-- Risks: Filterable list with source links, detail dossier
+-- Alerts: Status workflow (New -> Acknowledged -> Investigating -> Escalated/Resolved)
+-- Briefing: AI intelligence briefs with threat clusters
+-- Graph: Interactive force-directed visualization
+-- Watchlist: Custom focus areas
+-- Copilot: RAG-powered Q&A
+-- Pipeline: Job tracking with auto/manual tags
+-- Settings: Schedule toggles, processing config, system health
```

## Signal Sources (34 configured)

| Category | Sources | Risk Types |
|----------|---------|------------|
| Regulatory Bodies | SARB, BIS, ECB, FSB, Basel Committee | Regulatory, Compliance |
| SA-Specific | ABSA News, SABRIC, FSCA, SARS, National Treasury | Fraud, Regulatory, Operational |
| Market & Economy | ZAR/EM Currency, SA Credit Risk, Consumer Debt | Market, Credit |
| Fraud & Cyber | SA Banking Fraud, Cyber Threats, POPIA | Fraud, Cyber |
| Climate & ESG | SA Just Energy Transition, Climate Risk Finance | Climate |
| Pan-African | African Development Bank, African Banking News | Credit, Regulatory |
| Industry Analysis | Risk.net, IRM, Allianz, ORX, WEF | Operational, Model |
| AML & Compliance | FATF, SA Anti-Money Laundering, FIC | Regulatory |

## Getting Started

### Prerequisites
- Docker & Docker Compose
- Python 3.12
- Node.js 18+
- OpenAI API key

### Quick Start
```bash
# Start all services (Docker + Backend + Celery + Frontend)
bash start-dev.sh

# Stop all services
bash stop-dev.sh
```

### Manual Start
```bash
# 1. Start infrastructure
docker compose up -d

# 2. Run migrations
cd backend && python -m alembic upgrade head

# 3. Start backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

# 4. Start Celery worker + beat
python -m celery -A app.workers.celery_app worker --loglevel=info --pool=solo
python -m celery -A app.workers.celery_app beat --loglevel=info

# 5. Start frontend
cd frontend && npm run dev
```

### Access
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **API Docs**: http://localhost:8000/docs
- **Neo4j Browser**: http://localhost:7474

## Risk Categories

| Category | Description |
|----------|-------------|
| Credit | Consumer debt, NPL trends, default risk |
| Fraud | Card fraud, ATM skimming, digital fraud, financial crime |
| Market | Currency volatility, interest rates, emerging market dynamics |
| Operational | Load shedding, infrastructure failures, business continuity |
| Model | AI/ML governance, model drift, validation |
| Regulatory | SARB, Basel III/IV, FSCA, FATF compliance |
| Climate | Just energy transition, ESG, physical climate risk |
| Cyber | Data breaches, POPIA, ransomware, infrastructure attacks |

## Project Structure

```
ai_risk_intelligence/
+-- backend/
|   +-- app/
|   |   +-- agents/          # LangGraph orchestrator + 4 specialist agents
|   |   +-- api/v1/          # FastAPI route handlers
|   |   +-- graph/           # Neo4j operations and Cypher queries
|   |   +-- ingestion/       # RSS and NewsAPI fetchers
|   |   +-- models/          # SQLAlchemy ORM models
|   |   +-- schemas/         # Pydantic request/response schemas
|   |   +-- services/        # Business logic (digest, briefing, notification)
|   |   +-- workers/         # Celery tasks (ingest, process, digest)
|   +-- alembic/             # Database migrations
+-- frontend/
|   +-- src/
|   |   +-- app/             # Next.js pages (12 routes)
|   |   +-- components/      # Reusable UI components
|   |   +-- stores/          # Zustand state management
|   |   +-- lib/             # API client, types, constants, utilities
+-- docs/
|   +-- plans/               # Design documents
|   +-- deck/                # Client presentation
+-- docker-compose.yml
+-- start-dev.sh
+-- stop-dev.sh
```

## License

Proprietary - Zot Technologies
