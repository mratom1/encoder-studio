@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js LTS first. & pause & exit /b 1)
if not exist node_modules\electron\dist\electron.exe goto repair
if not exist node_modules\electron\path.txt goto repair
goto launch
:repair
call npm install --ignore-scripts=false
if errorlevel 1 goto failed
if not exist node_modules\electron\dist\electron.exe node node_modules\electron\install.js
if errorlevel 1 goto failed
if not exist node_modules\electron\dist\electron.exe goto failed
if not exist node_modules\electron\path.txt goto failed
:launch
call npm start
pause
exit /b
:failed
echo Electron installation incomplete. Check internet access and npm error above.
pause
exit /b 1
