@echo off
setlocal
rem Starts Research Desk, or just opens it when it is already running.
cd /d "%~dp0"

curl.exe -s -o NUL -m 2 http://127.0.0.1:5317/api/folders
if %errorlevel%==0 (
  start "" http://127.0.0.1:5317
  exit /b 0
)

node -e "const [maj,min]=process.versions.node.split('.').map(Number); process.exit(maj>24||(maj===24&&min>=15)?0:1)" >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo  Research Desk needs Node.js 24.15 or newer.
  echo  Download the LTS "Windows Installer (.msi)" from https://nodejs.org,
  echo  install it, then double-click start.cmd again.
  echo.
  pause
  exit /b 1
)

set "NEED_INSTALL=0"
if not exist "node_modules" set "NEED_INSTALL=1"
if not exist "node_modules\.research-desk-lock" set "NEED_INSTALL=1"
if "%NEED_INSTALL%"=="0" (
  fc /b "package-lock.json" "node_modules\.research-desk-lock" >nul 2>nul
  if errorlevel 1 set "NEED_INSTALL=1"
)
if "%NEED_INSTALL%"=="0" goto :start_app

echo.
echo  Installing the parts (first run or after an update, about a minute)...
echo.
call npm install --no-audit --no-fund
if %errorlevel% neq 0 (
  echo.
  echo  Setup failed. Check your internet connection and try again.
  echo.
  pause
  exit /b 1
)
copy /y "package-lock.json" "node_modules\.research-desk-lock" >nul

:start_app
title Research Desk
echo.
echo  Research Desk is starting...
echo  Keep this window open while you use it.
echo  Closing it stops the app and the daily shop checks.
echo.
call npm start
if %errorlevel% neq 0 (
  echo.
  echo  Research Desk stopped with an error.
  echo.
  pause
  exit /b 1
)
