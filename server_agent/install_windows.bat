@echo off
REM Mice Lab Monitor Agent — Windows Installer
REM Run as Administrator

echo === Mice Lab Monitor Agent - Windows Install ===

SET AGENT_DIR=C:\mice-lab-agent

REM 1. Check Python
python --version >nul 2>&1
IF ERRORLEVEL 1 (
    echo ERROR: Python not found. Install from https://python.org and add to PATH.
    pause
    EXIT /B 1
)

REM 2. Copy agent files
IF NOT EXIST "%AGENT_DIR%" mkdir "%AGENT_DIR%"
copy /Y "%~dp0monitor_agent.py" "%AGENT_DIR%\"
copy /Y "%~dp0requirements.txt" "%AGENT_DIR%\"

IF NOT EXIST "%AGENT_DIR%\config.json" (
    copy /Y "%~dp0config.example.json" "%AGENT_DIR%\config.json"
    echo.
    echo >>> ACTION REQUIRED: Edit %AGENT_DIR%\config.json with your server details <<<
    echo.
)

REM 3. Install Python dependencies
python -m pip install -r "%AGENT_DIR%\requirements.txt" --quiet

REM 4. Register as Windows Task Scheduler task (runs on system start)
schtasks /CREATE /F /SC ONSTART /DELAY 0001:00 /TN "MiceLabMonitorAgent" ^
    /TR "python \"%AGENT_DIR%\monitor_agent.py\" --config \"%AGENT_DIR%\config.json\"" ^
    /RU SYSTEM /RL HIGHEST

echo.
echo Installation complete!
echo.
echo Next steps:
echo   1. Edit %AGENT_DIR%\config.json with server_id, agent_token, and backend_url
echo   2. Start manually: python "%AGENT_DIR%\monitor_agent.py"
echo   3. Or reboot — the agent starts automatically on system startup
echo.
pause
