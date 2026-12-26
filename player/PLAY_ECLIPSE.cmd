@echo off
setlocal EnableExtensions DisableDelayedExpansion
title APEX Fleet - Eclipse Preview
pushd "%~dp0" || exit /b 1
if not exist "eclipse-local.mjs" if exist "player\eclipse-local.mjs" cd /d "player"
if not exist "eclipse-local.mjs" goto incomplete
where.exe node.exe >nul 2>&1 || goto nodeError
node.exe eclipse-local.mjs --bundled %*
if errorlevel 1 goto error
popd
exit /b 0
:nodeError
if not exist "APEX Fleet - Eclipse.html" goto incomplete
echo Node.js was not found. Opening the offline player in your browser.
echo This mode uses separate saves. Install Node.js 24 LTS for local server mode.
start "" "%CD%\APEX Fleet - Eclipse.html"
if not errorlevel 1 goto opened
echo Open APEX Fleet - Eclipse.html in Edge or Chrome.
goto error
:incomplete
echo Extract the full Eclipse ZIP into its own folder.
echo https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-04.zip
:error
popd
pause
exit /b 1

:opened
popd
exit /b 0
