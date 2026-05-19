@echo off
cd /d "%~dp0"
call npm.cmd run dev:autostart:remove
pause
