# AI Risk Intelligence Platform - Playbook

## Prerequisites

- **Node.js** 18+ (for frontend)
- **Python** 3.11+ (for backend)
- **Docker Desktop** (for infrastructure services)
- **OpenAI API Key** (for AI pipeline and copilot)

---

## 1. Infrastructure Setup

Start all infrastructure services using Docker Compose:

```bash
docker compose up -d
```

This starts:
| Service | Port | Purpose |
|---------|------|---------|
| PostgreSQL 16 | 5432 | Primary database |
| Redis 7 | 6379 | Caching & Celery broker |
| Neo4j 5 | 7474 (UI), 7687 (Bolt) | Knowledge graph |
| Qdrant | 6333 | Vector embeddings store |

Verify all containers are healthy:

```bash
docker compose ps
```

---

## 2. Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS/Linux

# Install dependencies
pip install -r requirements.txt

# Copy environment file
cp ../.env.example ../.env
# Edit .env and set your OPENAI_API_KEY
```

### Run Database Migrations

```bash
alembic upgrade head
```

### Generate Synthetic Data (Optional)

To populate the database with realistic sample data for testing:

```bash
python generate_synthetic_data.py
```

This creates ~850 signals, processes them through the AI pipeline, generates risks, alerts, and populates the knowledge graph.

### Start the Backend Server

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

The API will be available at `http://localhost:8000`. API docs at `http://localhost:8000/docs`.

---

## 3. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Copy environment file
cp .env.local.example .env.local

# Start dev server
npm run dev
```

The frontend will be available at `http://localhost:3000`.

---

## 4. Environment Variables

### Backend (`.env` in project root)

| Variable | Description | Example |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL async connection | `postgresql+asyncpg://arip_user:arip_dev_password@localhost:5432/ai_risk_intelligence` |
| `DATABASE_URL_SYNC` | PostgreSQL sync connection | `postgresql://arip_user:arip_dev_password@localhost:5432/ai_risk_intelligence` |
| `REDIS_URL` | Redis connection | `redis://localhost:6379/0` |
| `CELERY_BROKER_URL` | Celery task broker | `redis://localhost:6379/1` |
| `CELERY_RESULT_BACKEND` | Celery results store | `redis://localhost:6379/2` |
| `NEO4J_URI` | Neo4j Bolt protocol | `bolt://localhost:7687` |
| `NEO4J_USER` | Neo4j username | `neo4j` |
| `NEO4J_PASSWORD` | Neo4j password | `arip_dev_password` |
| `QDRANT_HOST` | Qdrant hostname | `localhost` |
| `QDRANT_PORT` | Qdrant port | `6333` |
| `OPENAI_API_KEY` | OpenAI API key | `sk-...` |
| `OPENAI_MODEL_COMPLEX` | Model for complex analysis | `gpt-4o` |
| `OPENAI_MODEL_BULK` | Model for bulk operations | `gpt-4o-mini` |
| `OPENAI_EMBEDDING_MODEL` | Embedding model | `text-embedding-3-small` |
| `NEWSAPI_KEY` | NewsAPI key (optional) | `your_key` |

### Frontend (`frontend/.env.local`)

| Variable | Description | Default |
|----------|-------------|---------|
| `NEXT_PUBLIC_API_URL` | Backend API base URL | `http://localhost:8000/api/v1` |

---

## 5. Available Pages

| Route | Description |
|-------|-------------|
| `/dashboard` | Risk overview with stat cards, radar chart, trend chart, top risks |
| `/risks` | All risk items with category filters and severity badges |
| `/risks/[id]` | Risk detail view with entities, regions, metadata |
| `/alerts` | Alert management with status dropdown (new/investigating/resolved) |
| `/signals` | Signal feed with ingestion trigger and pagination |
| `/upload` | CSV upload for internal data (drag & drop) |
| `/digest` | AI-generated daily risk digest for executives |
| `/copilot` | Chat interface for querying the risk knowledge base |
| `/graph` | Knowledge graph explorer with node search |

---

## 6. Data Pipeline

The AI pipeline processes signals through a LangGraph multi-agent workflow:

1. **Ingest** - RSS feeds, NewsAPI, or CSV uploads create signals
2. **Triage** - Signals are classified by risk category and relevance
3. **Analyze** - Deep analysis extracts entities, severity, regions
4. **Correlate** - Cross-references with existing risks in the knowledge graph
5. **Alert** - Generates alerts for high-severity items
6. **Store** - Persists to PostgreSQL, Neo4j, and Qdrant

To trigger the full pipeline:
```bash
# From the API
curl -X POST http://localhost:8000/api/v1/pipeline/process

# Or use the "Trigger Ingestion" button on the Signals page
```

To generate a daily digest:
```bash
curl -X POST http://localhost:8000/api/v1/digests/generate
# Or use the "Generate Now" button on the Digest page
```

---

## 7. Theme

The UI supports **light mode** and **dark mode** with a toggle in the header bar. It also respects system preference by default. The theme can be switched between:
- **Light** - Clean white/gray interface
- **Dark** - Dark slate interface (default)
- **System** - Follows OS preference

---

## 8. Claude Code Preview Configuration

The project includes a `.claude/launch.json` file that configures the frontend dev server for Claude Code's preview feature:

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "frontend",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "dev"],
      "port": 3000,
      "cwd": "frontend"
    }
  ]
}
```

To use it in Claude Code:
1. The `preview_start` tool with name `"frontend"` starts the Next.js dev server
2. Use `preview_screenshot` to capture the current page
3. Use `preview_snapshot` to get accessibility tree data
4. Use `preview_click` / `preview_fill` to interact with the UI
5. Use `preview_eval` for JavaScript debugging in the browser

This enables full visual verification and interaction with the running application directly from Claude Code.

---

## 9. Stopping Everything

```bash
# Stop frontend (Ctrl+C in terminal)

# Stop backend (Ctrl+C in terminal)

# Stop infrastructure
docker compose down

# To also remove data volumes:
docker compose down -v
```
