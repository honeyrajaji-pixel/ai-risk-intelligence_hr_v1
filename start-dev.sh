#!/bin/bash
# ============================================================
# AI Risk Intelligence Platform — Local Dev Startup
# Starts: Docker infra → Backend → Celery Worker → Celery Beat → Frontend
# ============================================================

set -e

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
PID_DIR="$ROOT_DIR/.dev-pids"
LOG_DIR="$ROOT_DIR/.dev-logs"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
NC='\033[0m'

info()  { echo -e "${CYAN}[INFO]${NC}  $1"; }
ok()    { echo -e "${GREEN}[OK]${NC}    $1"; }
warn()  { echo -e "${YELLOW}[WARN]${NC}  $1"; }
fail()  { echo -e "${RED}[FAIL]${NC}  $1"; }

# ---- Cleanup from previous run ----
cleanup_stale() {
    if [ -f "$PID_DIR/backend.pid" ]; then
        warn "Found stale PID files — cleaning up previous session..."
        bash "$ROOT_DIR/stop-dev.sh" 2>/dev/null || true
        sleep 2
    fi
}

# ---- Setup directories ----
mkdir -p "$PID_DIR" "$LOG_DIR"

echo ""
echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  AI Risk Intelligence Platform${NC}"
echo -e "${CYAN}  Local Development Startup${NC}"
echo -e "${CYAN}=======================================${NC}"
echo ""

cleanup_stale

# ---- Step 1: Docker infrastructure ----
info "Starting Docker containers (Postgres, Redis, Neo4j, Qdrant)..."
cd "$ROOT_DIR"
docker compose up -d 2>&1 | tail -5

# Wait for containers to be healthy
info "Waiting for containers to be healthy..."
MAX_WAIT=60
WAITED=0
while [ $WAITED -lt $MAX_WAIT ]; do
    HEALTHY=$(docker compose ps --format json 2>/dev/null | grep -c '"healthy"' || echo "0")
    TOTAL=$(docker compose ps -q 2>/dev/null | wc -l | tr -d ' ')

    if [ "$HEALTHY" -ge "$TOTAL" ] 2>/dev/null; then
        break
    fi

    sleep 2
    WAITED=$((WAITED + 2))
done

# Verify each container
ALL_OK=true
for svc in postgres redis neo4j qdrant; do
    CONTAINER="arip_$svc"
    if docker ps --filter "name=$CONTAINER" --filter "health=healthy" -q 2>/dev/null | grep -q .; then
        ok "$svc is healthy"
    elif docker ps --filter "name=$CONTAINER" -q 2>/dev/null | grep -q .; then
        warn "$svc is running (health check pending)"
    else
        fail "$svc is not running!"
        ALL_OK=false
    fi
done

if [ "$ALL_OK" = false ]; then
    fail "Some containers failed to start. Run 'docker compose logs' to investigate."
    exit 1
fi

echo ""

# ---- Step 2: Backend (uvicorn) ----
info "Starting Backend (uvicorn on port 8000)..."
cd "$ROOT_DIR/backend"
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 \
    > "$LOG_DIR/backend.log" 2>&1 &
echo $! > "$PID_DIR/backend.pid"

# Wait for backend to be ready
for i in $(seq 1 15); do
    if curl -sf http://localhost:8000/docs > /dev/null 2>&1; then
        ok "Backend is running → http://localhost:8000"
        break
    fi
    sleep 1
    if [ "$i" -eq 15 ]; then
        warn "Backend may still be starting — check $LOG_DIR/backend.log"
    fi
done

# ---- Step 3: Celery Worker ----
info "Starting Celery Worker..."
cd "$ROOT_DIR/backend"
python -m celery -A app.workers.celery_app worker --loglevel=info --pool=solo \
    > "$LOG_DIR/celery-worker.log" 2>&1 &
echo $! > "$PID_DIR/celery-worker.pid"

# Wait for worker to connect
for i in $(seq 1 10); do
    if grep -q "celery@.*ready" "$LOG_DIR/celery-worker.log" 2>/dev/null; then
        ok "Celery Worker is ready"
        break
    fi
    sleep 1
    if [ "$i" -eq 10 ]; then
        warn "Celery Worker may still be starting — check $LOG_DIR/celery-worker.log"
    fi
done

# ---- Step 4: Celery Beat (scheduler) ----
info "Starting Celery Beat (scheduler)..."
cd "$ROOT_DIR/backend"
python -m celery -A app.workers.celery_app beat --loglevel=info \
    > "$LOG_DIR/celery-beat.log" 2>&1 &
echo $! > "$PID_DIR/celery-beat.pid"
ok "Celery Beat started"

# ---- Step 5: Frontend (Next.js) ----
info "Starting Frontend (Next.js on port 3000)..."
cd "$ROOT_DIR/frontend"
npx next dev --port 3000 \
    > "$LOG_DIR/frontend.log" 2>&1 &
echo $! > "$PID_DIR/frontend.pid"

# Wait for frontend to be ready
for i in $(seq 1 20); do
    if curl -sf http://localhost:3000 > /dev/null 2>&1; then
        ok "Frontend is running → http://localhost:3000"
        break
    fi
    sleep 1
    if [ "$i" -eq 20 ]; then
        warn "Frontend may still be starting — check $LOG_DIR/frontend.log"
    fi
done

# ---- Summary ----
echo ""
echo -e "${GREEN}=======================================${NC}"
echo -e "${GREEN}  All services started!${NC}"
echo -e "${GREEN}=======================================${NC}"
echo ""
echo -e "  ${CYAN}Frontend:${NC}       http://localhost:3000"
echo -e "  ${CYAN}Backend API:${NC}    http://localhost:8000"
echo -e "  ${CYAN}API Docs:${NC}       http://localhost:8000/docs"
echo -e "  ${CYAN}Neo4j Browser:${NC}  http://localhost:7474"
echo -e "  ${CYAN}Qdrant UI:${NC}      http://localhost:6333/dashboard"
echo ""
echo -e "  ${YELLOW}Logs:${NC}           $LOG_DIR/"
echo -e "  ${YELLOW}Stop:${NC}           bash stop-dev.sh"
echo ""
