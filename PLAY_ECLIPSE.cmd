@echo off
setlocal
pushd "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Open APEX Fleet - Eclipse.html directly in Chrome or Edge.
  echo The optional local server requires Node.js 24.
  pause
) else (
  node.exe eclipse-local.mjs
  if errorlevel 1 pause
)
popd
endlocal
