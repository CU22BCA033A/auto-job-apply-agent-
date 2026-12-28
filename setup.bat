@echo off
rem Double-click this file once. It installs the agent and starts it.
cd /d "%~dp0"
set PY=
py -3 --version >nul 2>&1 && set PY=py -3
if not defined PY python -c "import sys" >nul 2>&1 && set PY=python
if not defined PY (
  echo Installing Python...
  winget install -e --id Python.Python.3.13 --accept-package-agreements --accept-source-agreements
  echo.
  echo Python is installed. Please close this window and double-click setup.bat again.
  pause
  exit /b
)
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
.venv\Scripts\python.exe -m pip install --quiet --upgrade -r requirements.txt
if errorlevel 1 (
  echo The installation failed. Check your internet connection and try again.
  pause
  exit /b 1
)
.venv\Scripts\python.exe -m jobagent autostart
start "" .venv\Scripts\pythonw.exe -m jobagent
echo.
echo Done. Your dashboard opens at http://127.0.0.1:8765
pause
