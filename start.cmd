@echo off
rem LOA Editor: starts the local server and opens it in your browser.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is needed: https://nodejs.org & pause & exit /b 1)
start "" http://localhost:4317
node server.js
pause
