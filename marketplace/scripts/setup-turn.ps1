# Activa el relevo de video (TURN) de Remate Live en esta PC, publicado con Tailscale Funnel.
# Uso, desde la carpeta "marketplace":
#   powershell -ExecutionPolicy Bypass -File scripts\setup-turn.ps1
#
# Que hace:
#   1. Revisa que el puerto publico (10000 por defecto) de Funnel este libre. NO toca 443 (Mostrador)
#      ni 8443 (la app). Si el puerto ya lo usa otra cosa, se detiene sin cambiar nada.
#   2. Publica TURN con TLS: internet -> https 10000 (Tailscale) -> tcp://127.0.0.1:3478 (Remate Live).
#   3. Agrega TURN_URL al .env (no cambia nada mas del archivo).
#   4. Reinicia la tarea RemateLive y ejecuta el diagnostico (npm run turn:check).
# Para quitarlo: tailscale funnel --tls-terminated-tcp=10000 off  y borra la linea TURN_URL del .env.

param(
  [int]$PublicPort = 10000,
  [int]$LocalPort = 3478
)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

if (@(443, 8443, 10000) -notcontains $PublicPort) { throw 'Funnel solo publica los puertos 443, 8443 y 10000.' }
if ($PublicPort -ne 10000) { Write-Host "Aviso: vas a usar el puerto $PublicPort. Asegurate de que no sea el de Mostrador ni el de la app." -ForegroundColor Yellow }

# Tailscale
$ts = Get-Command tailscale -ErrorAction SilentlyContinue
$tsExe = if ($ts) { $ts.Source } elseif (Test-Path 'C:\Program Files\Tailscale\tailscale.exe') { 'C:\Program Files\Tailscale\tailscale.exe' } else { $null }
if (-not $tsExe) { throw 'No encontre tailscale.exe' }

# .env
$envFile = Join-Path $AppDir '.env'
if (-not (Test-Path $envFile)) { throw 'No existe .env: ejecuta primero scripts\install-windows.ps1' }
$envLines = Get-Content $envFile -Encoding UTF8
$publicUrl = ($envLines | Where-Object { $_ -match '^\s*PUBLIC_URL\s*=' } | Select-Object -First 1) -replace '^\s*PUBLIC_URL\s*=\s*', ''
if (-not $publicUrl) { throw 'Falta PUBLIC_URL en .env' }
$tsHost = ([Uri]$publicUrl.Trim()).Host
$appPort = ($envLines | Where-Object { $_ -match '^\s*PORT\s*=' } | Select-Object -First 1) -replace '^\s*PORT\s*=\s*', ''
if (-not $appPort) { $appPort = '3000' }
Write-Host "Equipo: $tsHost  |  app en 127.0.0.1:$appPort"

# 1. Puerto libre
Step "Revisando que el puerto $PublicPort de Funnel este libre"
# En Windows PowerShell, un aviso de tailscale por stderr no debe detener el script.
$ErrorActionPreference = 'Continue'
$statusJson = & $tsExe serve status --json 2>$null | Out-String
$ErrorActionPreference = 'Stop'
$target = "127.0.0.1:$LocalPort"
$already = $false
if ($statusJson.Trim()) {
  $cfg = $statusJson | ConvertFrom-Json
  if ($cfg.TCP -and ($cfg.TCP.PSObject.Properties.Name -contains "$PublicPort")) {
    $entry = $cfg.TCP."$PublicPort"
    if ($entry.TCPForward -eq $target -or $entry.TCPForward -eq "localhost:$LocalPort") {
      $already = $true
      Write-Host "El puerto $PublicPort ya reenvia a $target (TURN de Remate Live)." -ForegroundColor Green
    } else {
      Write-Host "El puerto $PublicPort ya esta en uso por otra cosa:" -ForegroundColor Red
      $entry | ConvertTo-Json -Depth 5 | Write-Host
      throw "No se cambio nada. Elige otro puerto con -PublicPort o libera el $PublicPort."
    }
  }
  Write-Host 'Publicaciones actuales (no se modifican):'
  & $tsExe funnel status
}

# 2. Funnel
if (-not $already) {
  Step "Publicando TURN: $($tsHost):$PublicPort (TLS) -> tcp://$target"
  # PROXY protocol v2 le pasa a la app la IP real de cada espectador (limites por IP). Si tu version
  # de Tailscale no lo soporta, se publica sin el (todo funciona igual).
  & $tsExe funnel --bg --proxy-protocol=2 --tls-terminated-tcp=$PublicPort "tcp://$target"
  if ($LASTEXITCODE -ne 0) {
    Write-Host 'Reintentando sin --proxy-protocol...' -ForegroundColor Yellow
    & $tsExe funnel --bg --tls-terminated-tcp=$PublicPort "tcp://$target"
    if ($LASTEXITCODE -ne 0) { throw 'tailscale funnel fallo. Actualiza Tailscale (1.52 o superior) y vuelve a intentar.' }
  }
}

# 3. .env
Step 'Guardando TURN_URL en .env'
$turnUrl = "turns:$($tsHost):$PublicPort`?transport=tcp"
$newLines = @($envLines | Where-Object { $_ -notmatch '^\s*TURN_URL\s*=' })
$newLines += '# Relevo de video (TURN) publicado con Tailscale Funnel (scripts\setup-turn.ps1)'
$newLines += "TURN_URL=$turnUrl"
[IO.File]::WriteAllLines($envFile, $newLines, (New-Object Text.UTF8Encoding($false)))
Write-Host "TURN_URL=$turnUrl"

# 4. Reinicio y diagnostico
Step 'Reiniciando Remate Live'
Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
Get-NetTCPConnection -LocalPort ([int]$appPort) -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1
Start-ScheduledTask -TaskName 'RemateLive'
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
  Start-Sleep -Seconds 1
  try { $ok = (Invoke-RestMethod "http://127.0.0.1:$appPort/api/health").ok } catch { }
}
if (-not $ok) { throw "La app no respondio en 127.0.0.1:$appPort. Revisa data\server.log" }
Write-Host 'La app responde.' -ForegroundColor Green

Step 'Diagnostico'
Start-Sleep -Seconds 2
& npm run -s turn:check
Write-Host "`nListo. Si todo salio en verde, el video ya tiene relevo para redes dificiles." -ForegroundColor Green
Write-Host 'Puedes ver el uso en Administracion -> Sistema.'
