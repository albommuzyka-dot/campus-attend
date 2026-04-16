@echo off
setlocal

REM Always run from project folder (where this .bat is)
cd /d "%~dp0"

echo =====================================
echo Campus Attend - Server Launcher
echo =====================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found.
  echo Install Node.js from: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo.
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

echo Starting server...
call npm start

echo.
echo Server stopped.
pause
