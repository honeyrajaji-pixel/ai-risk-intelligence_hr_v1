# Setup scripts

Two scripts that get ARIP onto a new host. Use in this order:

| | Script | Where it runs | What it does |
|---|---|---|---|
| 1 | `export-bundle.sh` | **Source** host (the one with live data) | Dumps Postgres + Qdrant + Neo4j + `.env` into a single `.tar.gz` |
| 2 | `setup-new-system.sh` | **Target** host (the fresh one) | Installs deps, starts containers, applies migrations, restores from bundle (or seeds fresh) |

---

## Quick start

### Clone an existing system to a new machine

**On the source host:**
```bash
bash scripts/setup/export-bundle.sh
# produces ./backup/arip-bundle-YYYYMMDD-HHMMSS.tar.gz
```

Copy the tarball to the target host (scp, rsync, USB stick — whatever you use).

**On the target host:**
```bash
git clone <repo-url> ai_risk_intelligence
cd ai_risk_intelligence
bash scripts/setup/setup-new-system.sh --bundle /path/to/arip-bundle-*.tar.gz
```

When it finishes you'll have an exact copy of the source host — same risks, briefings, shock runs, governance telemetry, everything.

### Fresh setup (no data migration)

If you just want a clean install with seed catalogs but no live data:

```bash
git clone <repo-url> ai_risk_intelligence
cd ai_risk_intelligence
bash scripts/setup/setup-new-system.sh
```

This seeds: regulations, internal policies, ingestion sources, pipeline topology, domains, KRI thresholds, macro variables + graph + baselines, scenarios. Then you're ready to ingest fresh signals from RSS / NewsAPI.

---

## What's in the bundle

`export-bundle.sh` collects:

| Component | Source | Notes |
|---|---|---|
| **Postgres dump** | `pg_dump` via `docker exec` | Schema + every row across all tables. Gzipped. |
| **Qdrant volume** | `tar` of the `arip_qdrant_data` volume | Semantic-dedup + risk-signal vectors. |
| **Neo4j volume** | `tar` of the `arip_neo4j_data` volume | Knowledge-graph state. |
| **`.env` backup** | Copy of `.env` | **Contains secrets.** Skip with `--no-env` if sharing. |
| **MANIFEST.json** | Auto-generated | Timestamp, source host, git ref, which components included. |

**Not** included (rides with the git repo anyway):
- Source code, seed YAMLs, Alembic migrations, Dockerfiles, package manifests

**Not** included (ephemeral):
- Redis queues — rebuild on startup

---

## Flags

### `export-bundle.sh`
| Flag | Effect |
|---|---|
| `-o <dir>` | Change output directory (default `./backup`) |
| `--no-env` | Skip `.env` backup — recommended if the bundle will be shared |
| `--no-qdrant` | Skip vector store — smaller bundle, semantic dedup will rebuild |
| `--no-neo4j` | Skip knowledge graph — will re-sync from risks on demand |

### `setup-new-system.sh`
| Flag | Effect |
|---|---|
| `--bundle <path>` | Restore from the given bundle; skip seed step |
| `--skip-frontend` | Don't install Node deps (backend-only host) |
| `--skip-deps` | Don't touch pip / npm (CI scenarios, pre-built images) |
| `--no-start` | Finish setup but don't launch `start-dev.sh` |

---

## Prerequisites

The setup script checks for these before doing anything:

- `git`
- `docker` + `docker compose` (or legacy `docker-compose`)
- `python` 3.12+
- `pip`
- `node` 18+ and `npm` (unless `--skip-frontend`)

---

## Environment variables

If the bundle contains `.env.backup`, setup copies it to `.env`. Otherwise it copies `.env.example` and **pauses** so you can fill in:

- `OPENAI_API_KEY` — required for all LLM-backed steps (classification, Prism fallback, shock narrator)
- `NEWSAPI_KEY` — required for NewsAPI ingestion; RSS-only setups can leave this blank
- DB / Redis / Neo4j / Qdrant URLs — only change if you're not using the bundled `docker-compose.yml`

---

## What setup does, step by step

1. **Prereq check** — fails fast if a tool or Python version is missing.
2. **`.env`** — pulls from bundle, falls back to `.env.example` (with a "fill it in" pause).
3. **Docker containers** — `docker compose up -d` and waits for Postgres readiness.
4. **Bundle restore** (if `--bundle` given):
   - Postgres: `gunzip | psql ... --single-transaction` over the dump
   - Qdrant: stop container, wipe volume, untar, restart
   - Neo4j: same volume-swap dance, then wait for `neo4j status`
5. **Backend deps** — `pip install -e backend` (editable so dev work keeps working).
6. **Alembic `upgrade head`** — no-op on bundle restores, runs all migrations on greenfield.
7. **Seeds** (greenfield only) — domains, KRI thresholds, regulations, governance catalogs, scenarios, macro graph + insurance baselines.
8. **Frontend deps** — `npm install`.
9. **Smoke checks** — prints row counts for key tables + the current alembic revision so you can verify at a glance.
10. **Hand-off** — either auto-runs `start-dev.sh`, or prints the commands you can run when ready.

Each step is **idempotent** — running the script twice on the same host is safe. Restoring a bundle is destructive by design (the dump starts with `DROP`s).

---

## Troubleshooting

**"container 'arip_postgres' not found"** — run `docker compose up -d` first, or let setup do it.

**"bundle looks empty"** — the tarball didn't unpack into a directory. Check it's not corrupted: `tar -tzf bundle.tar.gz | head`.

**Postgres restore errors mid-way** — `--single-transaction --set ON_ERROR_STOP=1` means the whole restore is rolled back on any failure. Re-check the dump is from a compatible schema version (MANIFEST.json has the source git ref).

**Neo4j won't start after restore** — version mismatch. The bundle captures the raw data directory; the target must run a compatible Neo4j version (we pin `neo4j:5-community` in `docker-compose.yml`).

**Qdrant collection missing after restore** — the `--no-qdrant` flag was used at export time, or the tar was skipped. Semantic dedup will work but be cold; re-embed by re-running ingestion or use `python -m app.scripts.reembed` if available.

---

## Making the scripts executable on Unix

Windows Git Bash runs them as-is. On macOS / Linux:

```bash
chmod +x scripts/setup/export-bundle.sh scripts/setup/setup-new-system.sh
```
