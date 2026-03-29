@echo off
echo Starting Cloudflare Tunnel...
echo.
echo Watch for a line like: https://something.trycloudflare.com
echo Copy that URL - you need it for the frontend.
echo.
cloudflared tunnel --url http://localhost:3000
pause
