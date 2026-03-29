@echo off
echo Starting ProMailer Backend...
echo.

:: Check Redis is running
redis-cli ping >nul 2>&1
if %errorlevel% neq 0 (
    echo WARNING: Redis is not running. Starting Redis...
    start /B redis-server
    timeout /t 2 /nobreak >nul
)

:: Start API server in background
echo Starting API server on port 3000...
start "ProMailer API" cmd /k "node server.js"
timeout /t 2 /nobreak >nul

:: Start worker
echo Starting campaign worker...
start "ProMailer Worker" cmd /k "node worker.js"

echo.
echo Both processes started. Check the windows above.
pause
