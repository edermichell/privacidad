# Mudanza automatica de Remate Live entre dos PCs de tu red Tailscale.
# La ejecuta la actualizacion automatica cada 10 minutos; no hace nada si no existe mudanza.json.
#
# mudanza.json (en la carpeta marketplace):  { "origen": "server", "destino": "servidor" }
# (nombres de las PCs en Tailscale)
#
# En la PC ORIGEN (la vieja), cuando la PC destino esta en linea:
#   1. Detiene Remate Live, empaqueta .env y data (scripts\mudanza-exportar.ps1 -Auto).
#   2. Envia el .zip a la PC destino por Taildrop (cifrado, solo dentro de tu red Tailscale).
#   3. Si el envio salio bien, desactiva Remate Live y su actualizacion automatica en esta PC.
#      Si fallo, vuelve a encender Remate Live aqui y lo reintenta mas tarde (maximo 6 veces).
#   No toca Tailscale, el puerto 443 ni Mostrador.
#
# En la PC DESTINO (la nueva), cuando llega el .zip:
#   1. SOLO si su base de datos no tiene ninguna cuenta (nunca sobrescribe datos reales).
#   2. Restaura .env y data conservando la direccion, el puerto, la carpeta y el TURN de esta PC.
#   3. Reinicia la app; si no arranca, regresa todo como estaba.
#   4. Si la direccion cambio, mueve los webhooks de Stripe de Remate Live (npm run stripe:setup).
#   5. Borra el .zip (contiene claves) y avisa a los administradores en la app.

param([int]$Port = 3100)

$ErrorActionPreference = 'Continue'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
$cfgFile = Join-Path $AppDir 'mudanza.json'
if (-not (Test-Path $cfgFile)) { exit 0 }
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$utf8 = New-Object Text.UTF8Encoding($false)

$envFile = Join-Path $AppDir '.env'
function EnvValue($key) {
  if (-not (Test-Path $envFile)) { return $null }
  $l = Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -match "^\s*$key\s*=" } | Select-Object -First 1
  if ($l) { return ($l -replace "^\s*$key\s*=\s*", '').Trim() } else { return $null }
}
$dataDir = EnvValue 'DATA_DIR'
if (-not $dataDir) { $dataDir = Join-Path $AppDir 'data' }
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$LogFile = Join-Path $dataDir 'auto-update.log'
function Log($msg) { Add-Content -Path $LogFile -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  [mudanza] $msg" -Encoding UTF8 }
function Notify($msg) { try { & node --disable-warning=ExperimentalWarning (Join-Path $AppDir 'scripts\notify-admins.js') $msg 2>&1 | Out-Null } catch { } }
function Healthy {
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 3
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 5).ok) { return $true } } catch { }
  }
  return $false
}
function Stop-App {
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
}
function Start-App {
  Enable-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue | Out-Null
  Start-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
}

try { $cfg = Get-Content $cfgFile -Raw | ConvertFrom-Json } catch { Log "mudanza.json no se pudo leer: $($_.Exception.Message)"; exit 0 }
$origen = ([string]$cfg.origen).ToLower(); $destino = ([string]$cfg.destino).ToLower()
if (-not $origen -or -not $destino -or $origen -eq $destino) { exit 0 }

$ts = Get-Command tailscale -ErrorAction SilentlyContinue
$tsExe = if ($ts) { $ts.Source } elseif (Test-Path 'C:\Program Files\Tailscale\tailscale.exe') { 'C:\Program Files\Tailscale\tailscale.exe' } else { $null }
if (-not $tsExe) { exit 0 }
try { $st = (& $tsExe status --json 2>$null | Out-String) | ConvertFrom-Json } catch { exit 0 }
if (-not $st -or $st.BackendState -ne 'Running') { exit 0 }
$me = (([string]$st.Self.DNSName) -split '\.')[0].ToLower()

# ------------------------- PC origen (vieja) -------------------------
if ($me -eq $origen) {
  $mark = Join-Path $dataDir 'mudanza-enviada.txt'
  if (Test-Path $mark) { exit 0 }
  $tries = Join-Path $dataDir 'mudanza-intentos.txt'
  $n = 0; if (Test-Path $tries) { $n = [int](Get-Content $tries -Raw) }
  if ($n -ge 6) { exit 0 }
  # La PC destino debe estar en linea en tu red Tailscale.
  $peer = $null
  if ($st.Peer) { $peer = $st.Peer.PSObject.Properties.Value | Where-Object { (([string]$_.DNSName) -split '\.')[0].ToLower() -eq $destino } | Select-Object -First 1 }
  if (-not $peer) { Log "No encuentro la PC '$destino' en Tailscale."; exit 0 }
  if (-not $peer.Online) { exit 0 }
  $ip = @($peer.TailscaleIPs | Where-Object { $_ -match '^\d+\.\d+\.\d+\.\d+$' })[0]
  if (-not $ip) { $ip = $destino }

  Set-Content $tries ($n + 1)
  Log "La PC '$destino' esta en linea: enviando los datos (intento $($n + 1) de 6)."
  Notify "Mudanza: esta PC ($origen) envia sus datos a la PC nueva ($destino). La tienda seguira en la PC nueva."
  $out = Join-Path $dataDir 'mudanza-salida'
  $zip = $null
  try {
    $zip = @(& (Join-Path $PSScriptRoot 'mudanza-exportar.ps1') -Destino $out -Auto) | Where-Object { $_ -is [string] -and $_ -like '*.zip' } | Select-Object -Last 1
  } catch { Log "No se pudo empaquetar: $($_.Exception.Message)" }
  if (-not $zip -or -not (Test-Path $zip)) {
    Log 'El paquete no se creo: Remate Live vuelve a encenderse en esta PC.'
    Start-App; exit 0
  }
  & $tsExe file cp $zip "$($ip):" 2>&1 | ForEach-Object { Log "taildrop: $_" }
  $sent = ($LASTEXITCODE -eq 0)
  Remove-Item $out -Recurse -Force -ErrorAction SilentlyContinue  # el .zip lleva claves: no se deja copia
  if ($sent) {
    Set-Content $mark "$(Get-Date -Format 's') enviado a $destino"
    Disable-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue | Out-Null
    Disable-ScheduledTask -TaskName 'RemateLive-AutoUpdate' -ErrorAction SilentlyContinue | Out-Null
    Log "Datos enviados a '$destino'. Remate Live queda apagado en esta PC (Mostrador no se toca)."
  } else {
    Log 'El envio por Taildrop fallo: Remate Live vuelve a encenderse en esta PC y se reintenta en la siguiente revision.'
    Start-App
  }
  exit 0
}

# ------------------------- PC destino (nueva) -------------------------
if ($me -ne $destino) { exit 0 }
$mark = Join-Path $dataDir 'mudanza-recibida.txt'
if (Test-Path $mark) { exit 0 }

# Recibir lo que haya llegado por Taildrop (en Windows tambien puede quedar en Descargas).
$inbox = Join-Path $dataDir 'mudanza-entrada'
New-Item -ItemType Directory -Force -Path $inbox | Out-Null
& $tsExe file get --conflict=rename $inbox 2>&1 | Out-Null
$dirs = @($inbox, (Join-Path $HOME 'Downloads'), [Environment]::GetFolderPath('Desktop')) | Where-Object { $_ -and (Test-Path $_) }
$zips = @($dirs | ForEach-Object { Get-ChildItem -Path $_ -Filter 'remate-mudanza-*.zip' -File -ErrorAction SilentlyContinue } | Sort-Object LastWriteTime -Descending)
if (-not $zips.Count) { exit 0 }
$zipFile = $zips[0].FullName

# Seguridad: nunca se sobrescribe una base que ya tiene cuentas.
$count = (& node --disable-warning=ExperimentalWarning (Join-Path $AppDir 'scripts\db-usuarios.js') 2>$null | Out-String).Trim()
if ($count -notmatch '^\d+$') { Log "No se pudo leer la base de esta PC ($count): se reintenta mas tarde."; exit 0 }
if ($count -ne '0') {
  Set-Content $mark "$(Get-Date -Format 's') omitida: esta PC ya tiene datos ($count cuentas)"
  Log "Llego $zipFile pero esta PC ya tiene datos ($count cuentas): NO se importa. Si quieres usarlo, ejecuta scripts\pc-nueva.ps1 a mano."
  Notify 'Mudanza: llegaron los datos de la PC vieja, pero esta PC ya tiene datos y no se reemplazaron. Revisa con Claude.'
  exit 0
}

Log "Restaurando los datos de $zipFile"
$tmp = Join-Path $env:TEMP ('remate-mudanza-' + (Get-Date -Format 'yyyyMMddHHmmss'))
try { Expand-Archive -Path $zipFile -DestinationPath $tmp -Force } catch { Log "No se pudo abrir el .zip: $($_.Exception.Message)"; exit 0 }
if (-not (Test-Path (Join-Path $tmp '.env')) -or -not (Test-Path (Join-Path $tmp 'data\remate.db'))) {
  Log 'El .zip no es un respaldo de mudanza valido (falta .env o data\remate.db).'
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue; exit 0
}

# Lo propio de esta PC se conserva: direccion publica, puerto, carpeta de datos y TURN.
$keep = [ordered]@{}
# Si ya pusiste claves de Stripe en esta PC, tambien se conservan (sus webhooks ya apuntan aqui).
foreach ($k in 'PUBLIC_URL', 'PORT', 'DATA_DIR', 'TURN_URL', 'STRIPE_PUBLISHABLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_CONNECT_WEBHOOK_SECRET') { $v = EnvValue $k; if ($v) { $keep[$k] = $v } }
if (-not $keep['DATA_DIR']) { $keep['DATA_DIR'] = $dataDir }
$keepRe = '^\s*#?\s*(' + (($keep.Keys | ForEach-Object { [regex]::Escape($_) }) -join '|') + ')\s*='
$oldLines = Get-Content (Join-Path $tmp '.env') -Encoding UTF8
$oldUrlLine = $oldLines | Where-Object { $_ -match '^\s*PUBLIC_URL\s*=' } | Select-Object -First 1
$oldUrl = if ($oldUrlLine) { ($oldUrlLine -replace '^\s*PUBLIC_URL\s*=\s*', '').Trim() } else { '' }
$merged = @($oldLines | Where-Object { $_ -notmatch $keepRe -and $_ -notmatch '^\s*(DATA_DIR|PUBLIC_URL|PORT|TURN_URL)\s*=' -and $_ -notmatch 'Relevo de video \(TURN\) publicado' })
foreach ($k in $keep.Keys) { $merged += "$k=$($keep[$k])" }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupEnv = "$envFile.antes-$stamp"
$backupData = "$dataDir-antes-$stamp"
Stop-App
Copy-Item $envFile $backupEnv -ErrorAction SilentlyContinue
# La carpeta data actual (vacia) se guarda aparte; el registro sigue en la nueva.
try { Move-Item $dataDir $backupData -ErrorAction Stop }
catch {
  Log "Windows no dejo mover la carpeta data (algun archivo en uso): $($_.Exception.Message). Se reintenta mas tarde."
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  Start-App; exit 0
}
Move-Item (Join-Path $tmp 'data') $dataDir
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $backupData 'auto-update.log') $LogFile -ErrorAction SilentlyContinue
[IO.File]::WriteAllLines($envFile, [string[]]$merged, $utf8)
& icacls $envFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" /grant:r 'SYSTEM:(F)' | Out-Null
Start-App

if (-not (Healthy)) {
  Log 'La app no arranco con los datos restaurados: se regresa todo como estaba.'
  Stop-App
  Move-Item $dataDir "$dataDir-fallida-$stamp"
  Move-Item $backupData $dataDir
  if (Test-Path $backupEnv) { Copy-Item $backupEnv $envFile -Force }
  Start-App
  Set-Content $mark "$(Get-Date -Format 's') fallo: la app no arranco con los datos restaurados (quedaron en data-fallida-$stamp)"
  exit 0
}
$users = (& node --disable-warning=ExperimentalWarning (Join-Path $AppDir 'scripts\db-usuarios.js') 2>$null | Out-String).Trim()
Log "Datos restaurados: $users cuentas. La app responde."

# Stripe: si la direccion cambio, los webhooks de Remate Live se mueven a la nueva (el de Mostrador no se toca).
$hasStripe = [bool](EnvValue 'STRIPE_SECRET_KEY')
if ($hasStripe -and $oldUrl -and $oldUrl -ne $keep['PUBLIC_URL']) {
  $so = & npm run -s stripe:setup 2>&1 | Out-String
  Add-Content -Path $LogFile -Value $so -Encoding UTF8
  if ($LASTEXITCODE -eq 0) { Log 'Webhooks de Stripe de Remate Live movidos a la direccion nueva.' }
  else { Log 'stripe:setup fallo: revisa con Claude (los cobros funcionan, pero Stripe no avisara de pagos completados).' }
  Stop-App; Start-App
  if (-not (Healthy)) { Log 'La app tardo en responder tras configurar Stripe.' }
}

# El .zip lleva claves: se borran todas las copias.
foreach ($z in $zips) { Remove-Item $z.FullName -Force -ErrorAction SilentlyContinue }
Set-Content $mark "$(Get-Date -Format 's') ok desde $zipFile ($users cuentas)"
$msg = "Mudanza completada: la tienda ya funciona en esta PC con $users cuentas"
if ($oldUrl -and $oldUrl -ne $keep['PUBLIC_URL']) { $msg += ". Link nuevo: $($keep['PUBLIC_URL'])" }
Notify $msg
Log $msg
