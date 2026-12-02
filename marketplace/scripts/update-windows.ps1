# Actualiza Remate Live en esta PC a la ultima version de la rama y la reinicia.
# Uso, desde la carpeta "marketplace":
#   powershell -ExecutionPolicy Bypass -File scripts\update-windows.ps1
# Si algo falla, la app sigue corriendo con la version anterior.

param([int]$Port = 3100)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

$before = (& git rev-parse --short HEAD).Trim()

Step 'Descargando la version nueva'
& git pull --ff-only
if ($LASTEXITCODE -ne 0) { throw 'git pull fallo (hay cambios locales?). La app sigue con la version anterior.' }
$after = (& git rev-parse --short HEAD).Trim()
if ($before -eq $after) { Write-Host 'Ya tienes la ultima version.' -ForegroundColor Green }

Step 'Actualizando dependencias'
& npm ci --omit=dev
if ($LASTEXITCODE -ne 0) {
  & git reset --hard $before | Out-Null
  throw 'npm ci fallo; se regreso a la version anterior.'
}

Step 'Deteniendo Remate Live y respaldando la base de datos'
Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2
# La carpeta de datos sale de DATA_DIR en .env (por defecto, .\data).
$dataDir = Join-Path $AppDir 'data'
$envLine = Get-Content (Join-Path $AppDir '.env') -ErrorAction SilentlyContinue | Where-Object { $_ -match '^DATA_DIR=' } | Select-Object -First 1
if ($envLine) { $dataDir = $envLine.Substring(9).Trim() }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$bk = Join-Path $dataDir "backups\antes-de-actualizar-$stamp"
New-Item -ItemType Directory -Force -Path $bk | Out-Null
# Con la app detenida se copian la base y sus archivos WAL juntos, para que la copia sea consistente.
Get-ChildItem -Path $dataDir -Filter 'remate.db*' -File | Copy-Item -Destination $bk
Write-Host "Respaldo en $bk"

Step 'Iniciando la version nueva'
Start-ScheduledTask -TaskName 'RemateLive'

$ok = $false
for ($i = 0; $i -lt 25 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod "http://127.0.0.1:$Port/api/health").ok } catch { }
}
if ($ok) {
  Write-Host "`nRemate Live actualizado ($before -> $after) y funcionando." -ForegroundColor Green
} else {
  Write-Host "`nLa version nueva no arranco. Regresando a $before..." -ForegroundColor Red
  & git reset --hard $before | Out-Null
  & npm ci --omit=dev | Out-Null
  Start-ScheduledTask -TaskName 'RemateLive'
  Write-Host 'Listo: se restauro la version anterior. Envia a Claude el final de data\server.log:' -ForegroundColor Red
  Get-Content (Join-Path $AppDir 'data\server.log') -Tail 25 -ErrorAction SilentlyContinue
  exit 1
}
