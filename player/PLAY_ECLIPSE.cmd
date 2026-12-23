@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist "eclipse-local.mjs" if exist "player\eclipse-local.mjs" cd /d "player"
if not exist "eclipse-local.mjs" goto incomplete
if not exist "APEX Fleet - Eclipse.html" goto incomplete
if not exist "SHA256SUMS.txt" goto incomplete
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Open APEX Fleet - Eclipse.html directly in Chrome or Edge.
  echo The optional local server requires Node.js 24.
  pause
) else (
  node.exe eclipse-local.mjs
  if errorlevel 1 pause
)
goto finish
:incomplete
echo Eclipse player files are missing. Extract the entire ZIP before playing.
echo Download the latest ZIP from https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/feature/eclipse-cinematic.zip
pause
:finish
popd
endlocal
