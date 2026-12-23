@echo off
cd /d "%~dp0"
echo Starting Ezzy Free Wallpaper Organizer on http://localhost:7905 ...
start "" "http://localhost:7905"
node server.js
pause
