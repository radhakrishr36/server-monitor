@echo off
echo === Mice Lab Monitor ===
echo.

echo [1/2] Starting Flask backend on http://localhost:5000 ...
cd /d "%~dp0backend"
start cmd /k "python app.py"

echo [2/2] Starting React frontend on http://localhost:3000 ...
cd /d "%~dp0frontend"
start cmd /k "npm run dev"

echo.
echo Both servers are starting. Open http://localhost:3000 in your browser.
pause
