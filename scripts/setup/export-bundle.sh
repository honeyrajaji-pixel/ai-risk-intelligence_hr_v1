#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────
# export-bundle.sh — package all runtime data from the current system
# into a single tarball that import-bundle.sh can restore on a new host.
#
# Captures:
#   • Postgres dump (schema + data) — every risk, signal, brief, run,
#     agent_runs telemetry, governance catalogs, KRI state.
#   • Qdrant volume — semantic-dedup + risk-signal vectors.
#   • Neo4j volume — knowledge-graph state.
#   • .env (optional; contains secrets — you may want to re-create on target).
#
# Does NOT capture:
#   • Source code, seeds, migrations — those ride with the git repo.
#   • Redis state — broker/result queues, rebuild on startup.
#
# Usage:
#   ./export-bundle.sh                      # default output dir
#   ./export-bundle.sh -o /tmp/arip-backup  # custom output dir
#   ./export-bundle.sh --no-env             # skip .env (recommended for shares)
#   ./export-bundle.sh --no-qdrant          # skip vector store (smaller bundle)
# ─────────────────────────────────────────────────────────────────────

set -euo pipefail

# `dexec` wraps `docker exec` with MSYS path translation disabled. Git
# Bash on Windows otherwise rewrites in-container paths like `/tmp/x`
# into `C:/Users/.../tmp/x` before they reach the container, which `tar`
# then treats as a remote hostname ("C:") and fails with "Cannot connect
# to C: resolve failed". Applied only to exec — `docker cp` still needs
# translated host paths.
dexec() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' docker exec "$@"; }

# ── Config ───────────────────────────────────────────────────────────
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TIMESTAMP="$(date +%Y%m%d-%H%M%S)"
OUTPUT_DIR="$REPO_ROOT/backup"
INCLUDE_ENV=1
INCLUDE_QDRANT=1
INCLUDE_NEO4J=1

PG_CONTAINER="${PG_CONTAINER:-arip_postgres}"
PG_USER="${PG_USER:-arip_user}"
PG_DB="${PG_DB:-ai_risk_intelligence}"

QDRANT_CONTAINER="${QDRANT_CONTAINER:-arip_qdrant}"
NEO4J_CONTAINER="${NEO4J_CONTAINER:-arip_neo4j}"

# ── Arg parse ────────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|--output)   OUTPUT_DIR="$2"; shift 2;;
    --no-env)      INCLUDE_ENV=0;    shift;;
    --no-qdrant)   INCLUDE_QDRANT=0; shift;;
    --no-neo4j)    INCLUDE_NEO4J=0;  shift;;
    -h|--help)
      sed -n '3,30p' "$0"; exit 0;;
    *) echo "Unknown flag: $1"; exit 1;;
  esac
done

STAGE_DIR="$OUTPUT_DIR/arip-bundle-$TIMESTAMP"
BUNDLE_FILE="$OUTPUT_DIR/arip-bundle-$TIMESTAMP.tar.gz"

# ── Helpers ──────────────────────────────────────────────────────────
log()  { printf "\033[1;34m[export]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[warn]\033[0m %s\n" "$*" >&2; }
fail() { printf "\033[1;31m[fail]\033[0m %s\n" "$*" >&2; exit 1; }

need_container() {
  if ! docker inspect "$1" >/dev/null 2>&1; then
    fail "container '$1' not found; is docker compose up?"
  fi
  local status
  status="$(docker inspect -f '{{.State.Status}}' "$1")"
  [[ "$status" == "running" ]] || fail "container '$1' is '$status', expected 'running'"
}

# ── Pre-flight ───────────────────────────────────────────────────────
command -v docker >/dev/null || fail "docker not on PATH"
mkdir -p "$STAGE_DIR"
log "staging to $STAGE_DIR"

need_container "$PG_CONTAINER"
[[ $INCLUDE_QDRANT == 1 ]] && need_container "$QDRANT_CONTAINER"
[[ $INCLUDE_NEO4J  == 1 ]] && need_container "$NEO4J_CONTAINER"

# ── 1. Postgres ──────────────────────────────────────────────────────
log "dumping Postgres ($PG_DB) → postgres.sql.gz"
dexec "$PG_CONTAINER" \
  pg_dump --clean --if-exists --no-owner --no-privileges \
  -U "$PG_USER" -d "$PG_DB" \
  | gzip > "$STAGE_DIR/postgres.sql.gz"

PG_SIZE=$(du -h "$STAGE_DIR/postgres.sql.gz" | cut -f1)
log "  postgres dump: $PG_SIZE"

# ── 2. Qdrant (tar INSIDE the container, then docker cp out) ────────
# Avoids `docker run -v $host:/out` which breaks under Git Bash path
# translation on Windows hosts. The qdrant image is based on Debian,
# so `tar` is available out of the box.
if [[ $INCLUDE_QDRANT == 1 ]]; then
  log "snapshotting Qdrant storage → qdrant.tar"
  if dexec "$QDRANT_CONTAINER" tar cf /tmp/qdrant.tar -C /qdrant/storage . ; then
    docker cp "$QDRANT_CONTAINER:/tmp/qdrant.tar" "$STAGE_DIR/qdrant.tar"
    dexec "$QDRANT_CONTAINER" rm -f /tmp/qdrant.tar || true
    log "  qdrant: $(du -h "$STAGE_DIR/qdrant.tar" | cut -f1)"
  else
    warn "qdrant snapshot failed (tar inside container) — continuing without vectors"
  fi
fi

# ── 3. Neo4j (same pattern) ──────────────────────────────────────────
if [[ $INCLUDE_NEO4J == 1 ]]; then
  log "snapshotting Neo4j storage → neo4j.tar"
  if dexec "$NEO4J_CONTAINER" tar cf /tmp/neo4j.tar -C /data . ; then
    docker cp "$NEO4J_CONTAINER:/tmp/neo4j.tar" "$STAGE_DIR/neo4j.tar"
    dexec "$NEO4J_CONTAINER" rm -f /tmp/neo4j.tar || true
    log "  neo4j: $(du -h "$STAGE_DIR/neo4j.tar" | cut -f1)"
  else
    warn "neo4j snapshot failed (tar inside container) — continuing without graph state"
  fi
fi

# ── 4. .env (optional; contains secrets) ─────────────────────────────
if [[ $INCLUDE_ENV == 1 && -f "$REPO_ROOT/.env" ]]; then
  log "copying .env → .env.backup (REVIEW before sharing — contains secrets)"
  cp "$REPO_ROOT/.env" "$STAGE_DIR/.env.backup"
fi

# ── 5. Metadata manifest ─────────────────────────────────────────────
cat > "$STAGE_DIR/MANIFEST.json" <<EOF
{
  "bundle_version": "1",
  "created_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "source_host": "$(hostname)",
  "repo_ref": "$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)",
  "repo_branch": "$(git -C "$REPO_ROOT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)",
  "includes_postgres": true,
  "includes_qdrant": $([ $INCLUDE_QDRANT == 1 ] && echo true || echo false),
  "includes_neo4j":   $([ $INCLUDE_NEO4J  == 1 ] && echo true || echo false),
  "includes_env":     $([ $INCLUDE_ENV    == 1 ] && echo true || echo false),
  "postgres_db":      "$PG_DB",
  "postgres_user":    "$PG_USER"
}
EOF

# ── 6. Wrap into one tarball ─────────────────────────────────────────
log "packing → $BUNDLE_FILE"
tar -C "$OUTPUT_DIR" -czf "$BUNDLE_FILE" "$(basename "$STAGE_DIR")"
rm -rf "$STAGE_DIR"

FINAL_SIZE=$(du -h "$BUNDLE_FILE" | cut -f1)
log "─────────────────────────────────────────────"
log "bundle ready: $BUNDLE_FILE ($FINAL_SIZE)"
log "transfer to target host and run:"
log "  ./scripts/setup/setup-new-system.sh --bundle $(basename "$BUNDLE_FILE")"
log "─────────────────────────────────────────────"
