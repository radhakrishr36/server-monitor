@echo off
echo === Mice Lab Monitor - First-time Setup ===
echo.

echo [1/3] Installing Python dependencies...
cd /d "%~dp0backend"
pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo ERROR: pip install failed. Make sure Python is installed.
    pause
    exit /b 1
)

echo.
echo [2/3] Installing Node.js dependencies...
cd /d "%~dp0frontend"
npm install
if %errorlevel% neq 0 (
    echo ERROR: npm install failed. Make sure Node.js is installed.
    pause
    exit /b 1
)

echo.
echo [3/3] Setup complete!
echo.
echo Run start.bat to launch the application.
pause
