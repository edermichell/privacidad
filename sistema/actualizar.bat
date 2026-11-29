@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Actualizar sistema - Impulso Capital Ciudadano
if "%~1"=="" (
  echo Arrastre el archivo ZIP de la nueva version encima de este archivo ^(actualizar.bat^).
  echo O escriba la ruta del ZIP:
  set /p ZIP=
) else (
  set "ZIP=%~1"
)
node --no-warnings scripts\actualizar.js "%ZIP%"
pause
