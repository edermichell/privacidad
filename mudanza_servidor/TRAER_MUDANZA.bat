@echo off
chcp 65001 >nul
title Ultimo Refugio - traer mudanza (PC NUEVO)
cd /d "%~dp0"
rem Se ejecuta en el PC NUEVO, dentro de la carpeta del servidor, con la carpeta MUDANZA_SERVIDOR al lado.
echo ================================================================
echo  TRAER MUDANZA (PC nuevo)
echo  Antes: copia la carpeta MUDANZA_SERVIDOR (la de la memoria USB)
echo  DENTRO de esta carpeta, junto a servidor.js.
echo  El servidor debe estar APAGADO.
echo ================================================================
pause
if not exist "servidor.js" ( echo Pon este archivo en la carpeta del servidor ^(donde esta servidor.js^). & pause & exit /b 1 )
if not exist "MUDANZA_SERVIDOR\config.json" ( echo No encuentro MUDANZA_SERVIDOR\config.json. Copia la carpeta MUDANZA_SERVIDOR aqui dentro y repite. & pause & exit /b 1 )
tasklist /fi "imagename eq node.exe" | find /i "node.exe" >nul
if not errorlevel 1 ( echo. & echo AVISO: el servidor parece estar encendido ^(node.exe^). Cierralo con Ctrl+C y vuelve a abrir este archivo. & pause & exit /b 1 )
rem guarda lo que hubiera antes en este PC, por si acaso
if exist "config.json" copy /Y "config.json" "config.antes_de_mudanza.json" >nul
if exist "datos" robocopy "datos" "datos_antes_de_mudanza" /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP >nul
copy /Y "MUDANZA_SERVIDOR\config.json" "config.json" >nul
if exist "MUDANZA_SERVIDOR\datos" robocopy "MUDANZA_SERVIDOR\datos" "datos" /E /R:1 /W:1 /NFL /NDL /NJH /NP
if errorlevel 8 ( echo. & echo ERROR al copiar la carpeta datos. Mira los mensajes de arriba. & pause & exit /b 1 )
echo.
echo ================================================================
echo  LISTO: config.json y datos ya estan en este PC.
echo  Sigue con el paso "Publicar" de MUDAR_A_OTRA_PC.md
echo  (PUBLICAR_FUNNEL.bat y despues INICIAR_SERVIDOR.bat).
echo ================================================================
pause
