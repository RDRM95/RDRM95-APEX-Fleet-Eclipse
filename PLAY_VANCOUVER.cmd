@echo off
setlocal
cd /d "%~dp0"
title APEX Fleet - Harbour Command
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Harbour Command requires Node.js 24 LTS or newer. See https://nodejs.org/
  pause
  exit /b 1
)
if /i "%~1"=="--check" goto check
if /i "%~1"=="--3d" goto live
node scripts\harbour\server.mjs
goto done
:live
node scripts\harbour\server.mjs --3d
goto done
:check
node scripts\harbour\check.mjs
exit /b %errorlevel%
:done
if errorlevel 1 (
  pause
  exit /b 1
)
