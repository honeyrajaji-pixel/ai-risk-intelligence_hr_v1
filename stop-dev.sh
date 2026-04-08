#!/bin/bash
# ============================================================
# AI Risk Intelligence Platform — Local Dev Shutdown
# Stops all services started by start-dev.sh
# ============================================================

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

echo ""
echo -e "${CYAN}=======================================${NC}"
echo -e "${CYAN}  Stopping AI Risk Intelligence${NC}"
echo -e "${CYAN}=======================================${NC}"
echo ""

# ---- Stop application processes ----
SERVICES=("frontend" "celery-beat" "celery-worker" "backend")

for svc in "${SERVICES[@]}"; do
    PID_FILE="$PID_DIR/$svc.pid"
    if [ -f "$PID_FILE" ]; then
        PID=$(cat "$PID_FILE")
        if kill -0 "$PID" 2>/dev/null; then
            kill "$PID" 2>/dev/null
            # Wait up to 5 seconds for graceful shutdown
            for i in $(seq 1 5); do
                if ! kill -0 "$PID" 2>/dev/null; then
                    break
                fi
                sleep 1
            done
            # Force kill if still running
            if kill -0 "$PID" 2>/dev/null; then
                kill -9 "$PID" 2>/dev/null
            fi
            ok "Stopped $svc (PID $PID)"
        else
            ok "$svc already stopped"
        fi
        rm -f "$PID_FILE"
    else
        ok "$svc not running (no PID file)"
    fi
done

# ---- Kill any orphaned processes on our ports ----
for PORT in 8000 3000; do
    PIDS=$(netstat -ano 2>/dev/null | grep ":$PORT " | grep LISTENING | awk '{print $5}' | sort -u)
    for PID in $PIDS; do
        if [ -n "$PID" ] && [ "$PID" != "0" ]; then
            kill "$PID" 2>/dev/null || true
            warn "Killed orphaned process on port $PORT (PID $PID)"
        fi
    done
done

# ---- Stop Docker containers ----
info "Stopping Docker containers..."
cd "$ROOT_DIR"
docker compose stop 2>&1 | tail -5
ok "Docker containers stopped"

# ---- Cleanup ----
rm -rf "$PID_DIR"

echo ""
echo -e "${GREEN}All services stopped.${NC}"
echo ""
