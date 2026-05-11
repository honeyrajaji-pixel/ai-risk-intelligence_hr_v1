#!/bin/bash
# AI Risk Intelligence Platform — Development Startup Script
# Usage: bash start-dev.sh

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_DIR="$PROJECT_DIR/.dev-logs"
BACKEND_DIR="$PROJECT_DIR/backend"
FRONTEND_DIR="$PROJECT_DIR/frontend"

mkdir -p "$LOG_DIR"

echo "============================================"
echo "  AI Risk Intelligence Platform — Dev Start"
echo "============================================"
echo ""

# 1. Docker containers
echo "[1/6] Starting Docker containers..."
cd "$PROJECT_DIR"
docker compose up -d 2>&1
echo "  Done"
echo ""

# 2. Wait for DB
echo "[2/6] Waiting for PostgreSQL..."
for i in {1..10}; do
    if docker exec arip_postgres pg_isready -U arip_user -d ai_risk_intelligence > /dev/null 2>&1; then
        echo "  PostgreSQL ready"
        break
    fi
    sleep 1
done
echo ""

# 3. Migrations
echo "[3/6] Running database migrations..."
cd "$BACKEND_DIR"
python -m alembic upgrade head 2>&1
echo "  Migrations complete"
echo ""

# 4. Backend
echo "[4/6] Starting FastAPI backend (port 8000)..."
cd "$BACKEND_DIR"
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$LOG_DIR/backend.log" 2>&1 &
BACKEND_PID=$!
echo "  Backend PID: $BACKEND_PID"
echo ""

# 5. Celery
echo "[5/6] Starting Celery worker + beat..."
cd "$BACKEND_DIR"
python -m celery -A app.workers.celery_app worker --loglevel=info --pool=solo > "$LOG_DIR/celery-worker.log" 2>&1 &
WORKER_PID=$!
echo "  Worker PID: $WORKER_PID"
python -m celery -A app.workers.celery_app beat --loglevel=info > "$LOG_DIR/celery-beat.log" 2>&1 &
BEAT_PID=$!
echo "  Beat PID: $BEAT_PID"
echo ""

# 6. Frontend
echo "[6/6] Starting Next.js frontend (port 3000)..."
cd "$FRONTEND_DIR"
npm run dev > "$LOG_DIR/frontend.log" 2>&1 &
FRONTEND_PID=$!
echo "  Frontend PID: $FRONTEND_PID"
echo ""

echo "============================================"
echo "  All services started!"
echo "============================================"
echo ""
echo "  Frontend:   http://localhost:3000"
echo "  Backend:    http://localhost:8000"
echo "  API Docs:   http://localhost:8000/docs"
echo "  Neo4j:      http://localhost:7474"
echo "  Qdrant:     http://localhost:6333/dashboard"
echo ""
echo "  Logs: $LOG_DIR/"
echo "  Press Ctrl+C to stop all services..."
echo ""

echo "$BACKEND_PID $WORKER_PID $BEAT_PID $FRONTEND_PID" > "$LOG_DIR/.pids"

cleanup() {
    echo ""
    echo "Stopping services..."
    kill $BACKEND_PID $WORKER_PID $BEAT_PID $FRONTEND_PID 2>/dev/null
    cd "$PROJECT_DIR" && docker compose stop
    echo "Done."
    exit 0
}
trap cleanup SIGINT SIGTERM
wait
