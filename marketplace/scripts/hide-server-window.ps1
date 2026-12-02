# Cambia el servidor de Remate Live a modo oculto (sin ventana negra que se pueda cerrar por accidente).
# Se ejecuta UNA sola vez, en PowerShell abierto COMO ADMINISTRADOR, desde la carpeta "marketplace":
#   powershell -ExecutionPolicy Bypass -File scripts\hide-server-window.ps1
# Si el servidor no arranca en modo oculto, se regresa solo a como estaba.

param([int]$Port = 3100)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  Write-Host 'Abre PowerShell como administrador (clic derecho > Ejecutar como administrador) y vuelve a correr este script.' -ForegroundColor Red
  exit 1
}

function Healthy {
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 5).ok) { return $true } } catch { }
  }
  return $false
}
function Restart-App {
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'RemateLive'
  return (Healthy)
}

$t = Get-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
if (-not $t) { throw 'No existe la tarea "RemateLive". Ejecuta primero scripts\install-windows.ps1' }
$old = $t.Actions | Select-Object -First 1
if ($old.Execute -match 'powershell') {
  Write-Host 'El servidor ya corre en modo oculto. No hay nada que cambiar.' -ForegroundColor Green
  exit 0
}

$runner = Join-Path $AppDir 'scripts\run-server.ps1'
if (-not (Test-Path $runner)) { throw 'Falta scripts\run-server.ps1: actualiza primero con scripts\update-windows.ps1' }
$new = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$runner`"" -WorkingDirectory $AppDir
Set-ScheduledTask -TaskName 'RemateLive' -Action $new | Out-Null
Write-Host 'Tarea cambiada a modo oculto. Reiniciando el servidor...' -ForegroundColor Cyan

if (Restart-App) {
  # Se borra la marca para que la actualizacion automatica no vuelva a avisar.
  $dataDir = Join-Path $AppDir 'data'
  $envLine = Get-Content (Join-Path $AppDir '.env') -ErrorAction SilentlyContinue | Where-Object { $_ -match '^DATA_DIR=' } | Select-Object -First 1
  if ($envLine) { $dataDir = $envLine.Substring(9).Trim() }
  Remove-Item (Join-Path $dataDir 'hide-server.denied') -ErrorAction SilentlyContinue
  Write-Host "`nListo: el servidor corre en segundo plano, sin ventana. Ya no se puede cerrar por accidente." -ForegroundColor Green
} else {
  Write-Host "`nEl servidor no arranco en modo oculto. Regresando a como estaba..." -ForegroundColor Red
  Set-ScheduledTask -TaskName 'RemateLive' -Action $old | Out-Null
  if (Restart-App) { Write-Host 'Restaurado: el servidor funciona como antes (con ventana).' -ForegroundColor Yellow }
  else { Write-Host 'El servidor no responde. Envia a Claude las ultimas lineas de data\server.log' -ForegroundColor Red }
  exit 1
}
