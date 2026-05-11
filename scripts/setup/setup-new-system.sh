#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────
# setup-new-system.sh — one-shot bootstrap for a fresh ARIP host.
#
# Two modes:
#
#   1. Greenfield (no --bundle): empty DB, seed catalogs loaded, ready
#      to ingest fresh signals.
#
#   2. Cloned   (--bundle path/to/arip-bundle-*.tar.gz): restores
#      Postgres + Qdrant + Neo4j state from a bundle created by
#      ./export-bundle.sh. Ends with an exact copy of the source host.
#
# The script is idempotent — running it twice on the same host is safe.
# Each step prints its outcome; failures stop the run with a clear msg.
#
# Prereqs (checked at start):
#   • git, docker, docker compose, python 3.12+, node 18+, npm
#
# Usage:
#   ./setup-new-system.sh                             # greenfield
#   ./setup-new-system.sh --bundle backup/xyz.tar.gz  # clone from bundle
#   ./setup-new-system.sh --skip-frontend             # backend-only setup
#   ./setup-new-system.sh --skip-deps                 # don't touch pip / npm
#   ./setup-new-system.sh --no-start                  # don't launch services
# ─────────────────────────────────────────────────────────────────────

set -euo pipefail

# `dexec` / `drun` / `dcreate` wrap docker with MSYS path translation
# disabled, so in-container paths like `/tmp/x` aren't rewritten to
# `C:/...` under Git Bash on Windows. `docker cp` still needs translated
# host paths, so we don't disable globally.
dexec()   { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' docker exec   "$@"; }
drun()    { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' docker run    "$@"; }
dcreate() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' docker create "$@"; }

# ── Config ───────────────────────────────────────────────────────────
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BUNDLE=""
SKIP_FRONTEND=0
SKIP_DEPS=0
NO_START=0

PG_CONTAINER="${PG_CONTAINER:-arip_postgres}"
PG_USER="${PG_USER:-arip_user}"
PG_DB="${PG_DB:-ai_risk_intelligence}"

QDRANT_VOL="${QDRANT_VOL:-arip_qdrant_data}"
NEO4J_VOL="${NEO4J_VOL:-arip_neo4j_data}"

# ── Arg parse ────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --bundle)        BUNDLE="$2"; shift 2;;
    --skip-frontend) SKIP_FRONTEND=1; shift;;
    --skip-deps)     SKIP_DEPS=1;     shift;;
    --no-start)      NO_START=1;      shift;;
    -h|--help)
      sed -n '3,32p' "$0"; exit 0;;
    *) echo "Unknown flag: $1"; exit 1;;
  esac
done

# ── Output helpers ───────────────────────────────────────────────────
log()   { printf "\n\033[1;36m▶ %s\033[0m\n" "$*"; }
ok()    { printf "  \033[1;32m✓\033[0m %s\n" "$*"; }
warn()  { printf "  \033[1;33m!\033[0m %s\n" "$*" >&2; }
fail()  { printf "  \033[1;31m✗\033[0m %s\n" "$*" >&2; exit 1; }

section() { printf "\n\033[1;35m━━━ %s ━━━\033[0m\n" "$*"; }

# ── 0. Prereq check ──────────────────────────────────────────────────
section "Step 0 · Prerequisite check"

check_cmd() { command -v "$1" >/dev/null || fail "missing dependency: $1"; ok "$1 present"; }
check_cmd git
check_cmd docker
check_cmd python
check_cmd pip
if [[ $SKIP_FRONTEND == 0 ]]; then
  check_cmd node
  check_cmd npm
fi

# docker compose can be either `docker compose` or legacy `docker-compose`
if docker compose version >/dev/null 2>&1; then
  DC="docker compose"
elif command -v docker-compose >/dev/null; then
  DC="docker-compose"
else
  fail "neither 'docker compose' nor 'docker-compose' is available"
fi
ok "$DC available"

# Python version sanity
PY_VERSION=$(python -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
PY_MAJOR=${PY_VERSION%.*}
PY_MINOR=${PY_VERSION#*.}
if (( PY_MAJOR < 3 || (PY_MAJOR == 3 && PY_MINOR < 12) )); then
  fail "Python 3.12+ required (have $PY_VERSION)"
fi
ok "Python $PY_VERSION"

# Bundle sanity (must exist and look right)
if [[ -n "$BUNDLE" ]]; then
  [[ -f "$BUNDLE" ]] || fail "bundle not found: $BUNDLE"
  BUNDLE="$(cd "$(dirname "$BUNDLE")" && pwd)/$(basename "$BUNDLE")"  # absolute
  ok "bundle located: $BUNDLE ($(du -h "$BUNDLE" | cut -f1))"
fi

# ── 1. .env setup ────────────────────────────────────────────────────
section "Step 1 · Environment configuration (.env)"

cd "$REPO_ROOT"
if [[ -f .env ]]; then
  ok ".env already present — leaving untouched"
else
  if [[ -n "$BUNDLE" ]]; then
    # Try to pull .env.backup out of the bundle
    TMP_ENV_DIR="$(mktemp -d)"
    tar -xzf "$BUNDLE" -C "$TMP_ENV_DIR"
    BUNDLED_ENV="$(find "$TMP_ENV_DIR" -name .env.backup -print -quit)"
    if [[ -n "$BUNDLED_ENV" ]]; then
      cp "$BUNDLED_ENV" "$REPO_ROOT/.env"
      ok "restored .env from bundle"
    else
      cp "$REPO_ROOT/.env.example" "$REPO_ROOT/.env"
      warn "bundle had no .env.backup — seeded from .env.example (fill in secrets!)"
    fi
    rm -rf "$TMP_ENV_DIR"
  else
    cp "$REPO_ROOT/.env.example" "$REPO_ROOT/.env"
    warn "created .env from .env.example — EDIT IT NOW to set OPENAI_API_KEY and NEWSAPI_KEY"
    warn "press Ctrl-C to abort, or any key to continue..."
    read -n 1 -s -r || true
  fi
fi

# ── 2. Docker services ──────────────────────────────────────────────
section "Step 2 · Infrastructure containers"

log "starting docker compose services..."
$DC up -d 2>&1 | sed 's/^/  /'

log "waiting for Postgres to accept connections..."
for i in $(seq 1 30); do
  if dexec "$PG_CONTAINER" pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1; then
    ok "Postgres ready (${i}s)"
    break
  fi
  sleep 1
  if [[ $i -eq 30 ]]; then fail "Postgres did not become ready in 30s"; fi
done

# ── 3. Restore data from bundle (if provided) ───────────────────────
if [[ -n "$BUNDLE" ]]; then
  section "Step 3 · Data restore from bundle"

  TMPDIR_RESTORE="$(mktemp -d)"
  log "unpacking bundle..."
  tar -xzf "$BUNDLE" -C "$TMPDIR_RESTORE"
  EXTRACT_ROOT="$(find "$TMPDIR_RESTORE" -maxdepth 1 -mindepth 1 -type d | head -1)"
  [[ -n "$EXTRACT_ROOT" ]] || fail "bundle looks empty"
  ok "bundle extracted to $EXTRACT_ROOT"

  if [[ -f "$EXTRACT_ROOT/MANIFEST.json" ]]; then
    log "bundle manifest:"
    sed 's/^/  /' "$EXTRACT_ROOT/MANIFEST.json"
  fi

  # 3a. Postgres ────────────────────────────────────────────────────
  if [[ -f "$EXTRACT_ROOT/postgres.sql.gz" ]]; then
    log "restoring Postgres dump (drops existing objects first)..."
    gunzip -c "$EXTRACT_ROOT/postgres.sql.gz" \
      | dexec -i "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" \
        --quiet --single-transaction --set ON_ERROR_STOP=1 \
      > /dev/null
    ok "Postgres restored"
  else
    warn "no postgres.sql.gz in bundle — skipping"
  fi

  # 3b. Qdrant — restore volume via --volumes-from (no host path mount,
  #     so no Git Bash / Windows path-translation headaches) ─────────
  if [[ -f "$EXTRACT_ROOT/qdrant.tar" ]]; then
    log "restoring Qdrant volume contents..."
    $DC stop qdrant >/dev/null
    # Create a sibling that shares qdrant's volume, copy the tar IN via
    # docker cp, then run the wipe+extract, then discard the sibling.
    docker rm -f arip_restore_qdrant >/dev/null 2>&1 || true
    dcreate --name arip_restore_qdrant \
      --volumes-from "${QDRANT_CONTAINER:-arip_qdrant}" \
      alpine:latest \
      sh -c "find /qdrant/storage -mindepth 1 -delete && tar xf /tmp/qdrant.tar -C /qdrant/storage" \
      >/dev/null
    docker cp "$EXTRACT_ROOT/qdrant.tar" arip_restore_qdrant:/tmp/qdrant.tar
    docker start -a arip_restore_qdrant >/dev/null
    docker rm arip_restore_qdrant >/dev/null
    $DC start qdrant >/dev/null
    ok "Qdrant restored"
  else
    warn "no qdrant.tar in bundle — skipping"
  fi

  # 3c. Neo4j — same sibling-container dance ───────────────────────
  if [[ -f "$EXTRACT_ROOT/neo4j.tar" ]]; then
    log "restoring Neo4j volume contents..."
    $DC stop neo4j >/dev/null
    docker rm -f arip_restore_neo4j >/dev/null 2>&1 || true
    dcreate --name arip_restore_neo4j \
      --volumes-from "${NEO4J_CONTAINER:-arip_neo4j}" \
      alpine:latest \
      sh -c "find /data -mindepth 1 -delete && tar xf /tmp/neo4j.tar -C /data" \
      >/dev/null
    docker cp "$EXTRACT_ROOT/neo4j.tar" arip_restore_neo4j:/tmp/neo4j.tar
    docker start -a arip_restore_neo4j >/dev/null
    docker rm arip_restore_neo4j >/dev/null
    $DC start neo4j >/dev/null
    ok "Neo4j restored"

    # Wait for neo4j to accept connections before continuing
    for i in $(seq 1 30); do
      if dexec "${NEO4J_CONTAINER:-arip_neo4j}" neo4j status >/dev/null 2>&1; then
        ok "Neo4j ready (${i}s)"; break
      fi
      sleep 1
    done
  else
    warn "no neo4j.tar in bundle — skipping"
  fi

  rm -rf "$TMPDIR_RESTORE"
fi

# ── 4. Backend dependencies ─────────────────────────────────────────
if [[ $SKIP_DEPS == 0 ]]; then
  section "Step 4 · Backend Python dependencies"
  cd "$REPO_ROOT/backend"
  if [[ -f pyproject.toml ]]; then
    log "pip install -e ."
    pip install -q -e . 2>&1 | tail -3 | sed 's/^/  /' || warn "pip install emitted warnings"
  elif [[ -f requirements.txt ]]; then
    log "pip install -r requirements.txt"
    pip install -q -r requirements.txt 2>&1 | tail -3 | sed 's/^/  /'
  else
    warn "no pyproject.toml or requirements.txt found"
  fi
  ok "backend deps installed"
  cd "$REPO_ROOT"
fi

# ── 5. Database schema (migrations) ─────────────────────────────────
# Safe to run in both modes:
#   - Greenfield: brings the fresh DB up to current head.
#   - Restored:   no-op because the dump already contains the
#                 alembic_version row at the right revision.
section "Step 5 · Apply migrations"
cd "$REPO_ROOT/backend"
log "alembic upgrade head"
python -m alembic upgrade head 2>&1 | tail -5 | sed 's/^/  /'
ok "migrations applied"
cd "$REPO_ROOT"

# ── 6. Seeds (greenfield only) ──────────────────────────────────────
if [[ -z "$BUNDLE" ]]; then
  section "Step 6 · Seed reference catalogs"
  cd "$REPO_ROOT/backend"

  # Each seeder is idempotent; we run them in dependency order.
  run_seed() {
    local label="$1"; local module="$2"
    log "seed: $label"
    if python -m "$module" 2>&1 | tail -3 | sed 's/^/  /'; then
      ok "$label"
    else
      warn "$label failed — continuing (may need manual intervention)"
    fi
  }

  run_seed "Domains + micro variables" "app.scripts.seed_domains"
  run_seed "KRI thresholds"             "app.scripts.seed_kri_thresholds"
  run_seed "Regulations"                "app.scripts.seed_regulations"
  run_seed "Governance catalogs"        "app.scripts.seed_governance"
  run_seed "Scenarios"                  "app.scripts.seed_scenarios"

  # Macro graph / insurance baselines — run via the Celery task functions
  # directly, avoiding the need for a Celery worker during setup.
  log "seed: Macro graph + insurance baselines"
  python -c "
from app.core.database import SyncSessionLocal
from app.services.macro.seeder import seed_macro_graph, seed_insurance_baselines
db = SyncSessionLocal()
try:
    print('macro_graph:', seed_macro_graph(db))
    print('insurance_baselines:', seed_insurance_baselines(db))
finally:
    db.close()
" 2>&1 | tail -5 | sed 's/^/  /'
  ok "macro catalog seeded"

  cd "$REPO_ROOT"
else
  log "bundle mode — skipping seed step (data restored from dump already)"
fi

# ── 7. Frontend deps ────────────────────────────────────────────────
if [[ $SKIP_FRONTEND == 0 && $SKIP_DEPS == 0 ]]; then
  section "Step 7 · Frontend dependencies"
  cd "$REPO_ROOT/frontend"
  log "npm install"
  npm install --silent 2>&1 | tail -3 | sed 's/^/  /'
  ok "frontend deps installed"
  cd "$REPO_ROOT"
fi

# ── 8. Verify ───────────────────────────────────────────────────────
section "Step 8 · Smoke checks"
log "postgres row counts (top tables):"
dexec "$PG_CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -tc "
  SELECT relname, n_live_tup FROM pg_stat_user_tables
  WHERE relname IN ('risk_items','raw_signals','intelligence_briefs','shock_runs','agent_runs','regulations','internal_policies','ingestion_sources')
  ORDER BY n_live_tup DESC;
" 2>&1 | sed 's/^/  /'

log "migration head:"
cd "$REPO_ROOT/backend"
python -m alembic current 2>&1 | tail -1 | sed 's/^/  /'
cd "$REPO_ROOT"

# ── 9. Hand-off ─────────────────────────────────────────────────────
section "Setup complete"

cat <<EOF

  Next steps:

    1. Review .env — make sure OPENAI_API_KEY and NEWSAPI_KEY are set.
    2. Start the runtime (backend + celery + frontend):

         bash start-dev.sh

       …or for long-running use on Windows, spawn each via your
       preferred detached-process manager (see CLAUDE.md).

    3. Visit http://localhost:3000

EOF

if [[ $NO_START == 0 && -f "$REPO_ROOT/start-dev.sh" ]]; then
  log "auto-start: launching start-dev.sh..."
  warn "this will run until you Ctrl-C — skip with --no-start next time"
  sleep 1
  bash "$REPO_ROOT/start-dev.sh"
fi
