@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Activar inicio automatico - Impulso Capital Ciudadano
where node >nul 2>nul || (echo Instale Node.js desde https://nodejs.org y vuelva a intentarlo. & pause & exit /b 1)
echo Creando acceso directo en la carpeta de Inicio de Windows...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Startup')+'\Sistema Impulso.lnk'); $s.TargetPath='wscript.exe'; $s.Arguments='\"%~dp0iniciar-oculto.vbs\"'; $s.WorkingDirectory='%~dp0'; $s.Description='Sistema de gestion Impulso Capital Ciudadano'; $s.Save()"
if errorlevel 1 (echo No se pudo crear el acceso directo. & pause & exit /b 1)
echo Encendiendo el sistema...
wscript.exe "%~dp0iniciar-oculto.vbs"
timeout /t 3 >nul
if exist "data\CODIGO-INSTALACION.txt" (echo. & type "data\CODIGO-INSTALACION.txt")
start "" http://localhost:3000
echo.
echo Listo. El sistema se encendera solo cada vez que inicie Windows, sin ventana.
echo Para usarlo abra http://localhost:3000 (puede guardarlo en favoritos).
echo Para apagarlo: detener.bat. Para quitar el inicio automatico: desactivar-inicio-automatico.bat
pause
