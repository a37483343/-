@echo off
setlocal
cd /d "%~dp0"

call :resolve_node
if not defined NODE_EXE (
  echo Node.js was not found. Install Node.js or put node.exe in runtime\.
  pause
  exit /b 1
)

"%NODE_EXE%" scripts\start-dev-server.cjs
if errorlevel 1 (
  echo.
  echo Failed to start the local canvas dev server.
  pause
  exit /b 1
)

echo.
echo Open http://127.0.0.1:5175/
exit /b 0

:resolve_node
set "NODE_EXE="
call :use_if_works "%~dp0runtime\node.exe" && exit /b 0
call :use_if_works "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" && exit /b 0
call :use_if_works "%ProgramFiles%\nodejs\node.exe" && exit /b 0
call :use_if_works "%ProgramFiles(x86)%\nodejs\node.exe" && exit /b 0
for /f "delims=" %%N in ('where node.exe 2^>nul') do (
  call :use_if_works "%%N" && exit /b 0
)
exit /b 0

:use_if_works
if not exist "%~1" exit /b 1
"%~1" -v >nul 2>nul
if errorlevel 1 exit /b 1
set "NODE_EXE=%~1"
exit /b 0
