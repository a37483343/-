@echo off
cd /d "%~dp0"
call npm.cmd run dev:background
echo.
echo Open http://127.0.0.1:5175/
