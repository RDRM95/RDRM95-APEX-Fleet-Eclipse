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
echo Install Node.js 24 LTS or open APEX Fleet - Eclipse.html for offline play.
goto error
:incomplete
echo Extract the full Eclipse ZIP into its own folder.
echo https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/feature/eclipse-showcase.zip
:error
popd
pause
exit /b 1
