@echo off
setlocal EnableExtensions

cd /d "%~dp0"
title Deploy Canvas to Rainyun

set "DEPLOY_SCRIPT=%~dp0scripts\deploy-rainyun.ps1"
set "POWERSHELL_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

echo.
echo ========================================
echo   Canvas - One-click Rainyun deployment
echo ========================================
echo.
echo Site: https://anzanz.top
echo Project: %CD%
echo.
echo All current workspace changes will be published.
echo.

if not exist "%DEPLOY_SCRIPT%" goto missing_script
if not exist "%POWERSHELL_EXE%" goto missing_powershell

choice /C YN /N /M "Start deployment? Press Y to continue or N to cancel: "
if errorlevel 2 goto cancelled

echo.
echo Starting deployment. Keep this window open...
echo.

"%POWERSHELL_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%DEPLOY_SCRIPT%"
set "DEPLOY_EXIT_CODE=%ERRORLEVEL%"

echo.
if "%DEPLOY_EXIT_CODE%"=="0" (
  echo Deployment completed successfully.
  echo Open https://anzanz.top to verify the site.
) else (
  echo Deployment failed. Exit code: %DEPLOY_EXIT_CODE%
  echo Read the error above, then send a screenshot to Codex.
)
goto finish

:missing_script
echo ERROR: Deployment script was not found:
echo %DEPLOY_SCRIPT%
set "DEPLOY_EXIT_CODE=2"
goto finish

:missing_powershell
echo ERROR: Windows PowerShell was not found:
echo %POWERSHELL_EXE%
set "DEPLOY_EXIT_CODE=3"
goto finish

:cancelled
echo.
echo Deployment cancelled. The server was not changed.
set "DEPLOY_EXIT_CODE=0"

:finish
echo.
echo Press any key to close this window...
pause >nul
exit /b %DEPLOY_EXIT_CODE%
