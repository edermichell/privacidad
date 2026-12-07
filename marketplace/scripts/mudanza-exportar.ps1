# Mudanza de Remate Live, paso 1 (en la PC VIEJA): empaqueta todo lo que no esta en GitHub.
# Uso, desde la carpeta "marketplace" de la PC vieja:
#   powershell -ExecutionPolicy Bypass -File scripts\mudanza-exportar.ps1
#
# Que hace:
#   1. Detiene Remate Live y su actualizacion automatica en esta PC (para que la base no cambie
#      mientras se copia y para que no queden dos copias funcionando a la vez).
#   2. Crea en el Escritorio "remate-mudanza-<fecha>.zip" con:
#        .env           claves de Stripe, IA, notificaciones, etc.
#        data\          base de datos, fotos subidas, secreto del TURN y llaves de notificaciones
#      (sin registros ni respaldos viejos, que no hacen falta).
#   3. NO toca Tailscale ni Mostrador.
#
# Ese .zip contiene tus claves: pasalo a la PC nueva por USB, Taildrop o tu nube personal,
# nunca por chat ni correo, y borralo cuando termines.
# Para volver a encender Remate Live en esta PC:  Enable-ScheduledTask RemateLive; Start-ScheduledTask RemateLive

param(
  [string]$Destino = [Environment]::GetFolderPath('Desktop'),
  # Lo usa la mudanza automatica (scripts\mudanza-auto.ps1): no detiene la tarea de actualizacion
  # que la esta ejecutando; ella misma la desactiva cuando el envio termina bien.
  [switch]$Auto
)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

$envFile = Join-Path $AppDir '.env'
if (-not (Test-Path $envFile)) { throw "No encuentro .env en $AppDir. Ejecuta el script desde la carpeta marketplace de la PC vieja." }
$envLines = Get-Content $envFile -Encoding UTF8
function EnvValue($key) {
  $l = $envLines | Where-Object { $_ -match "^\s*$key\s*=" } | Select-Object -First 1
  if ($l) { return ($l -replace "^\s*$key\s*=\s*", '').Trim() } else { return $null }
}
$dataDir = EnvValue 'DATA_DIR'
if (-not $dataDir) { $dataDir = Join-Path $AppDir 'data' }
$port = EnvValue 'PORT'
if (-not $port) { $port = '3100' }
if (-not (Test-Path (Join-Path $dataDir 'remate.db'))) { throw "No encuentro la base de datos en $dataDir\remate.db" }

# 1. Detener la app (y que no se vuelva a iniciar sola)
Step 'Deteniendo Remate Live en esta PC'
$tasks = if ($Auto) { @('RemateLive') } else { @('RemateLive-AutoUpdate', 'RemateLive') }
foreach ($t in $tasks) {
  if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
    Disable-ScheduledTask -TaskName $t | Out-Null
    Write-Host "Tarea $t detenida y desactivada."
  }
}
Get-NetTCPConnection -LocalPort ([int]$port) -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2

# 2. Copiar a una carpeta temporal y comprimir
Step 'Empaquetando .env y data'
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$tmp = Join-Path $env:TEMP "remate-mudanza-$stamp"
New-Item -ItemType Directory -Force -Path (Join-Path $tmp 'data') | Out-Null
Copy-Item $envFile (Join-Path $tmp '.env')
$skip = @('backups', 'server.log', 'server.log.1', 'auto-update.log', 'auto-update-failed.txt', 'mudanza-salida', 'mudanza-entrada', 'mudanza-enviada.txt', 'mudanza-recibida.txt', 'mudanza-intentos.txt')
Get-ChildItem -Force $dataDir | Where-Object { $skip -notcontains $_.Name } | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $tmp 'data') -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Destino | Out-Null
$zip = Join-Path $Destino "remate-mudanza-$stamp.zip"
Compress-Archive -Path (Join-Path $tmp '*') -DestinationPath $zip -Force
Remove-Item $tmp -Recurse -Force

$db = Get-Item (Join-Path $dataDir 'remate.db')
$fotos = @(Get-ChildItem (Join-Path $dataDir 'uploads') -File -ErrorAction SilentlyContinue).Count
$size = [math]::Round((Get-Item $zip).Length / 1MB, 1)
if ($Auto) { Write-Output $zip; exit 0 }
Write-Host "`nListo: $zip ($size MB)" -ForegroundColor Green
Write-Host "  Base de datos: $([math]::Round($db.Length / 1MB, 1)) MB  |  Fotos: $fotos"
Write-Host "`nSiguiente paso: copia ese archivo a la PC nueva (USB, Taildrop o tu nube personal)." -ForegroundColor Yellow
Write-Host 'Contiene tus claves: no lo mandes por chat ni correo y borralo al terminar.'
Write-Host "`nCuando la PC nueva ya funcione, puedes quitar la publicacion de esta PC (no toca Mostrador ni el 443):"
Write-Host '  tailscale funnel --https=8443 off'
Write-Host '  tailscale funnel --tls-terminated-tcp=10000 off'
