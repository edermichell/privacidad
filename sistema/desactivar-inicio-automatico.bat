@echo off
chcp 65001 >nul
cd /d "%~dp0"
del "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Sistema Impulso.lnk" 2>nul
call "%~dp0detener.bat" nopause
echo Inicio automatico desactivado. Puede volver a usar iniciar-windows.bat cuando quiera.
pause
