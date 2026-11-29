@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "data\servidor.pid" (echo El sistema no esta encendido en segundo plano. & if not "%1"=="nopause" pause & exit /b 0)
set /p PID=<"data\servidor.pid"
taskkill /PID %PID% >nul 2>nul
if errorlevel 1 (taskkill /F /PID %PID% >nul 2>nul)
del "data\servidor.pid" 2>nul
echo Sistema detenido.
if not "%1"=="nopause" pause
