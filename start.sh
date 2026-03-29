#!/bin/bash
# ProMailer backend startup script (Linux/Mac/WSL)
set -e

echo "🚀 Starting ProMailer Backend..."

# Check Redis
if ! redis-cli ping > /dev/null 2>&1; then
  echo "⚠️  Redis not running — starting it..."
  redis-server --daemonize yes
  sleep 1
fi

echo "✅ Redis is running"

# Start API
node server.js &
API_PID=$!
echo "✅ API server started (PID $API_PID)"

# Start worker
node worker.js &
WORKER_PID=$!
echo "✅ Campaign worker started (PID $WORKER_PID)"

echo ""
echo "ProMailer is running!"
echo "  API:    http://localhost:3000"
echo "  Health: http://localhost:3000/health"
echo ""
echo "Press Ctrl+C to stop everything"

# Wait for both
wait $API_PID $WORKER_PID
