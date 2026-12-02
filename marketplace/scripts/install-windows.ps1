# Instalador de Remate Live para Windows (PC servidor publicada con Tailscale).
# Uso, desde la carpeta "marketplace" del repositorio:
#   powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -PublicUrl https://remate.tail12bbaa.ts.net
#
# Que hace:
#   1. Instala Node.js LTS con winget si falta o es anterior a 22.13.
#   2. Instala las dependencias (npm ci).
#   3. Crea .env para produccion si no existe (nunca lo sobrescribe) y lo deja legible solo para tu usuario.
#   4. Registra la tarea programada "RemateLive" que arranca la app al iniciar sesion y la reinicia si falla.
#   5. Evita que la PC se suspenda mientras esta conectada a la corriente.
#   6. Comprueba que la app responde en 127.0.0.1 y muestra como esta publicada hoy la PC en Tailscale.
# No toca Tailscale: el ultimo paso solo muestra el estado para elegir como publicar sin afectar Mostrador.

param(
  [Parameter(Mandatory = $true)][string]$PublicUrl,
  [int]$Port = 3100,
  [switch]$KeepSleep
)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

if (-not $PublicUrl.StartsWith('https://')) { throw 'PublicUrl debe empezar con https://' }
if (-not (Test-Path (Join-Path $AppDir 'server.js'))) { throw "No encuentro server.js en $AppDir. Ejecuta el script desde la carpeta marketplace." }

# 1. Node.js
Step 'Revisando Node.js'
function Get-NodeVersion {
  try { $v = (& node -v) 2>$null } catch { return $null }
  if ($v -match '^v(\d+)\.(\d+)') { return [version]"$($Matches[1]).$($Matches[2])" }
  return $null
}
$nodeVersion = Get-NodeVersion
if (-not $nodeVersion -or $nodeVersion -lt [version]'22.13') {
  Write-Host 'Instalando Node.js LTS con winget...'
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
  $nodeVersion = Get-NodeVersion
  if (-not $nodeVersion -or $nodeVersion -lt [version]'22.13') { throw 'Node.js 22.13 o superior no quedo disponible. Cierra y abre PowerShell y vuelve a ejecutar el script.' }
}
$nodeExe = (Get-Command node).Source
Write-Host "Node $(& node -v) en $nodeExe"

# 2. Dependencias
Step 'Instalando dependencias'
& npm ci --omit=dev
if ($LASTEXITCODE -ne 0) { throw 'npm ci fallo' }

# 3. .env
Step 'Configurando .env'
$envFile = Join-Path $AppDir '.env'
$dataDir = Join-Path $AppDir 'data'
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
if (Test-Path $envFile) {
  Write-Host '.env ya existe: no se modifica.'
} else {
  $lines = @(
    '# Remate Live - produccion en esta PC (publicada con Tailscale)',
    'NODE_ENV=production',
    "PUBLIC_URL=$PublicUrl",
    'HOST=127.0.0.1',
    "PORT=$Port",
    'TRUST_PROXY=1',
    "DATA_DIR=$dataDir",
    'COMMISSION_RATE=0.05',
    '# Pega aqui tus claves cuando actives los pagos (luego ejecuta: npm run stripe:setup)',
    '# STRIPE_SECRET_KEY=',
    '# STRIPE_PUBLISHABLE_KEY='
  )
  [IO.File]::WriteAllLines($envFile, $lines, (New-Object Text.UTF8Encoding($false)))
  Write-Host ".env creado con PUBLIC_URL=$PublicUrl y PORT=$Port"
}
# Solo tu usuario (y el sistema) pueden leer .env: ahi iran las claves de Stripe.
& icacls $envFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" /grant:r 'SYSTEM:(F)' | Out-Null

# 4. Tarea programada
Step 'Registrando el arranque automatico (tarea "RemateLive")'
$log = Join-Path $dataDir 'server.log'
# Sin ventana: un launcher de PowerShell oculto (nadie puede cerrarlo o darle Ctrl+C por accidente).
$runner = Join-Path $AppDir 'scripts\run-server.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$runner`"" -WorkingDirectory $AppDir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
  -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
if (Get-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName 'RemateLive' -Confirm:$false
}
# Detener la instancia anterior (solo el proceso que escucha en el puerto de Remate Live).
Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1
Register-ScheduledTask -TaskName 'RemateLive' -Action $action -Trigger $trigger -Settings $settings `
  -Description 'Servidor de Remate Live (marketplace en vivo)' | Out-Null
Start-ScheduledTask -TaskName 'RemateLive'

# 5. Suspension
if (-not $KeepSleep) {
  Step 'Desactivando la suspension con la PC conectada a la corriente'
  & powercfg /change standby-timeout-ac 0
  & powercfg /change hibernate-timeout-ac 0
}

# 6. Verificacion
Step 'Comprobando que la app responde'
$ok = $false
for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod "http://127.0.0.1:$Port/api/health").ok } catch { }
}
if ($ok) {
  Write-Host "Remate Live responde en http://127.0.0.1:$Port" -ForegroundColor Green
} else {
  Write-Host "La app no respondio. Revisa el registro: $log" -ForegroundColor Red
  if (Test-Path $log) { Get-Content $log -Tail 20 }
  exit 1
}

Step 'Estado actual de Tailscale (copia todo esto y enviaselo a Claude)'
$ts = Get-Command tailscale -ErrorAction SilentlyContinue
if (-not $ts -and (Test-Path 'C:\Program Files\Tailscale\tailscale.exe')) { $ts = Get-Item 'C:\Program Files\Tailscale\tailscale.exe' }
if ($ts) {
  $tsExe = if ($ts.Source) { $ts.Source } else { $ts.FullName }
  Write-Host '--- tailscale serve status ---'; & $tsExe serve status
  Write-Host '--- tailscale funnel status ---'; & $tsExe funnel status
} else {
  Write-Host 'No encontre tailscale.exe.'
}
Write-Host "`nListo. Falta publicar el puerto $Port con Tailscale (sin tocar Mostrador)." -ForegroundColor Green
