@echo off
chcp 65001 >nul
title Ultimo Refugio - preparar mudanza (PC VIEJO)
cd /d "%~dp0"
rem Se ejecuta en el PC VIEJO, dentro de la carpeta del servidor.
rem Copia config.json y la carpeta datos (mundos, licencias, nombres, duenos de salas) a MUDANZA_SERVIDOR.
echo ================================================================
echo  PREPARAR MUDANZA (PC viejo)
echo  1. Cierra ANTES la ventana del servidor: pulsa Ctrl+C en ella
echo     y espera a que se cierre (asi guarda los mundos).
echo  2. Despues pulsa una tecla aqui.
echo ================================================================
pause
if not exist "config.json" ( echo No encuentro config.json: pon este archivo en la carpeta del servidor. & pause & exit /b 1 )
if not exist "datos" ( echo No encuentro la carpeta datos: pon este archivo en la carpeta del servidor. & pause & exit /b 1 )
tasklist /fi "imagename eq node.exe" | find /i "node.exe" >nul
if not errorlevel 1 ( echo. & echo AVISO: el servidor parece seguir encendido ^(node.exe^). Cierralo con Ctrl+C y vuelve a abrir este archivo. & pause & exit /b 1 )
if not exist "MUDANZA_SERVIDOR" mkdir "MUDANZA_SERVIDOR"
copy /Y "config.json" "MUDANZA_SERVIDOR\config.json" >nul
robocopy "datos" "MUDANZA_SERVIDOR\datos" /E /R:1 /W:1 /NFL /NDL /NJH /NP
if errorlevel 8 ( echo. & echo ERROR al copiar la carpeta datos. Mira los mensajes de arriba. & pause & exit /b 1 )
echo.
echo ================================================================
echo  LISTO. Se creo la carpeta MUDANZA_SERVIDOR aqui mismo:
echo  %CD%\MUDANZA_SERVIDOR
echo  Copiala entera a una memoria USB (o a Google Drive / OneDrive)
echo  y llevala al PC NUEVO.
echo ================================================================
explorer "%CD%\MUDANZA_SERVIDOR"
pause
