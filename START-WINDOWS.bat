@echo off
title ACHOTA DRIVES server
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get it from https://nodejs.org then run this again. & pause & exit /b)
if not exist node_modules\socket.io call npm install
start "" http://localhost:3000
node server.js
pause
