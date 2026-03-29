#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# Cloudflare Quick Tunnel — gives you a public HTTPS URL for
# your local backend that anyone on the internet can reach.
#
# IMPORTANT: trycloudflare.com URLs are TEMPORARY.
# Every time you restart, you get a NEW URL.
# You MUST update VITE_API_URL in your frontend .env.local
# ═══════════════════════════════════════════════════════════════

# Download cloudflared if not present
if ! command -v cloudflared &> /dev/null; then
  echo "Downloading cloudflared..."
  curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o cloudflared
  chmod +x cloudflared
  CLOUDFLARED="./cloudflared"
else
  CLOUDFLARED="cloudflared"
fi

echo ""
echo "Starting Cloudflare tunnel to localhost:3000..."
echo "Watch for a line like:  https://something.trycloudflare.com"
echo "Copy that URL and set it as VITE_API_URL in your frontend."
echo ""

$CLOUDFLARED tunnel --url http://localhost:3000
