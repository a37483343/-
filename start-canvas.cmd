@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE=%~dp0runtime\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"
"%NODE_EXE%" scripts\launch-canvas.cjs
if errorlevel 1 (
  echo.
  echo Canvas failed to start. Make sure Node.js and Codex are installed on this computer.
  pause
)
