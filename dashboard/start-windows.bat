@echo off
title Multi-Stream Dashboard
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing... this takes a minute.
  call npm install --omit=dev
)
node server.js
pause
