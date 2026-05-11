#!/bin/bash
# AI Risk Intelligence Platform — Stop all dev services
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_DIR="$PROJECT_DIR/.dev-logs"

echo "Stopping AI Risk Intelligence Platform..."
if [ -f "$LOG_DIR/.pids" ]; then
    PIDS=$(cat "$LOG_DIR/.pids")
    echo "  Killing PIDs: $PIDS"
    kill $PIDS 2>/dev/null
    rm "$LOG_DIR/.pids"
fi
pkill -f "uvicorn app.main:app" 2>/dev/null
pkill -f "celery -A app.workers.celery_app" 2>/dev/null
pkill -f "next dev" 2>/dev/null
echo "  Stopping Docker containers..."
cd "$PROJECT_DIR" && docker compose stop 2>&1
echo "All services stopped."
