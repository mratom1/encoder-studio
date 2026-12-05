@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js LTS from https://nodejs.org and reopen this script. & pause & exit /b 1)
where ffmpeg >nul 2>nul || winget install --id Gyan.FFmpeg --exact --accept-package-agreements --accept-source-agreements
call npm install
pause
