#!/bin/bash
# deploy.sh — Run this on your VPS to deploy latest code
# Usage: bash deploy.sh

set -e  # Stop on any error

echo "🚀 Deploying ProMailer API..."

# Pull latest code
echo "📥 Pulling latest code..."
git pull origin main

# Install any new dependencies
echo "📦 Installing dependencies..."
npm install --production

# Restart processes
echo "🔄 Restarting processes..."
pm2 restart promailer-api
pm2 restart promailer-worker

# Show status
echo "✅ Deploy complete!"
pm2 status
