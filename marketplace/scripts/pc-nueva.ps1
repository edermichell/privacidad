# Mudanza de Remate Live, paso 2 (en la PC NUEVA): deja todo funcionando con un solo comando.
# Uso, desde la carpeta "marketplace" (ya descargada con git clone):
#   powershell -ExecutionPolicy Bypass -File scripts\pc-nueva.ps1
# Busca solo el remate-mudanza-*.zip mas reciente en Escritorio, Descargas o Documentos.
# Para indicar otro archivo: -Respaldo "D:\remate-mudanza-20261207-0100.zip"
# Si no hay ninguno, pregunta si quieres empezar sin datos.
#
# Que hace:
#   1. Revisa que Tailscale este abierto y con sesion iniciada, y arma la direccion publica
#      https://<esta-pc>.<tu-red>.ts.net:8443
#   2. Restaura el respaldo de la PC vieja (.env y data) y ajusta las rutas a esta PC.
#   3. Instala Node.js si falta, las dependencias y el arranque automatico (install-windows.ps1).
#   4. Publica la app con Tailscale Funnel en el puerto 8443. No toca el 443 (Mostrador):
#      si el 8443 ya lo usa otra cosa, se detiene sin cambiar nada.
#   5. Activa el relevo de video TURN (puerto 10000) y la actualizacion automatica.
#   6. Si la direccion cambio, mueve los webhooks de Stripe de Remate Live a la direccion nueva
#      (solo los de Remate Live; el de Mostrador no se toca).
#   7. Comprueba la app por internet.

param(
  [string]$Respaldo,
  [string]$PublicUrl,
  [ValidateSet(443, 8443)][int]$PuertoPublico = 8443,
  [int]$PuertoLocal = 3100,
  [switch]$SinTurn,
  [switch]$SinAutoUpdate
)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
if (-not (Test-Path (Join-Path $AppDir 'server.js'))) { throw "No encuentro server.js en $AppDir. Ejecuta el script desde la carpeta marketplace." }
$envFile = Join-Path $AppDir '.env'
$dataDir = Join-Path $AppDir 'data'
$utf8 = New-Object Text.UTF8Encoding($false)
# Windows PowerShell 5.1 usa TLS viejo por defecto: la comprobacion por https necesita TLS 1.2.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# La actualizacion automatica sigue la rama que tengas descargada.
$branch = ''
try { $branch = (& git rev-parse --abbrev-ref HEAD 2>$null | Out-String).Trim() } catch { }
if ($branch -and $branch -ne 'claude/zen-thompson-ry4t3m') {
  Write-Host "Aviso: estas en la rama '$branch'. La version de la app esta en 'claude/zen-thompson-ry4t3m':" -ForegroundColor Yellow
  Write-Host '  git checkout claude/zen-thompson-ry4t3m'
}

# 1. Tailscale
Step 'Revisando Tailscale'
$ts = Get-Command tailscale -ErrorAction SilentlyContinue
$tsExe = if ($ts) { $ts.Source } elseif (Test-Path 'C:\Program Files\Tailscale\tailscale.exe') { 'C:\Program Files\Tailscale\tailscale.exe' } else { $null }
if (-not $tsExe) { throw 'No encontre Tailscale. Instalalo (winget install -e --id Tailscale.Tailscale), abrelo, inicia sesion con la MISMA cuenta de siempre y vuelve a ejecutar este script.' }
$st = (& $tsExe status --json | Out-String) | ConvertFrom-Json
if ($st.BackendState -ne 'Running') { throw "Tailscale no esta conectado (estado: $($st.BackendState)). Abrelo, inicia sesion con la misma cuenta y vuelve a intentar." }
$dns = ([string]$st.Self.DNSName).TrimEnd('.')
if (-not $dns) { throw 'Tailscale no dio el nombre de esta PC. Activa MagicDNS y HTTPS en login.tailscale.com -> DNS.' }
if (-not $PublicUrl) { $PublicUrl = if ($PuertoPublico -eq 443) { "https://$dns" } else { "https://$($dns):$PuertoPublico" } }
if (-not $PublicUrl.StartsWith('https://')) { throw 'PublicUrl debe empezar con https://' }
Write-Host "Esta PC en Tailscale: $dns"
Write-Host "Direccion publica de la app: $PublicUrl" -ForegroundColor Green

# 2. Restaurar el respaldo
# Si no se indica (o la ruta no existe, p. ej. se copio el ejemplo con XXXX), se busca el .zip
# mas reciente en Escritorio, Descargas y Documentos.
if (-not $Respaldo -or -not (Test-Path $Respaldo)) {
  $dirs = @([Environment]::GetFolderPath('Desktop'), (Join-Path $HOME 'Desktop'), (Join-Path $HOME 'Downloads'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $HOME 'OneDrive\Desktop')) |
    Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique
  $found = @($dirs | ForEach-Object { Get-ChildItem -Path $_ -Filter 'remate-mudanza-*.zip' -File -ErrorAction SilentlyContinue } | Sort-Object LastWriteTime -Descending)
  if ($found.Count) {
    if ($Respaldo) { Write-Host "No existe $Respaldo" -ForegroundColor Yellow }
    $Respaldo = $found[0].FullName
    Write-Host "Respaldo encontrado: $Respaldo ($($found[0].LastWriteTime))" -ForegroundColor Green
  } elseif ($Respaldo) {
    throw "No encuentro $Respaldo ni ningun remate-mudanza-*.zip en Escritorio, Descargas o Documentos. Ejecuta scripts\mudanza-exportar.ps1 en la PC vieja y copia el .zip a esta PC (por ejemplo al Escritorio)."
  }
}
$oldUrl = $null
if ($Respaldo) {
  Step "Restaurando el respaldo $Respaldo"
  $tmp = Join-Path $env:TEMP ('remate-restaurar-' + (Get-Date -Format 'yyyyMMddHHmmss'))
  Expand-Archive -Path $Respaldo -DestinationPath $tmp -Force
  if (-not (Test-Path (Join-Path $tmp '.env')) -or -not (Test-Path (Join-Path $tmp 'data\remate.db'))) { throw 'El .zip no parece un respaldo de mudanza (falta .env o data\remate.db).' }
  # Nada se borra: si ya habia algo, se guarda aparte.
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  if (Get-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue }
  Get-NetTCPConnection -LocalPort $PuertoLocal -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  if (Test-Path $envFile) { Move-Item $envFile "$envFile.antes-$stamp"; Write-Host "Tu .env anterior quedo en .env.antes-$stamp" }
  if (Test-Path $dataDir) { Move-Item $dataDir "$dataDir-antes-$stamp"; Write-Host "Tu carpeta data anterior quedo en data-antes-$stamp" }
  Move-Item (Join-Path $tmp 'data') $dataDir
  Copy-Item (Join-Path $tmp '.env') $envFile
  Remove-Item $tmp -Recurse -Force

  # Ajustar el .env a esta PC: carpeta de datos, direccion publica y puerto. TURN se vuelve a publicar en el paso 5.
  $lines = Get-Content $envFile -Encoding UTF8
  $oldLine = $lines | Where-Object { $_ -match '^\s*PUBLIC_URL\s*=' } | Select-Object -First 1
  if ($oldLine) { $oldUrl = ($oldLine -replace '^\s*PUBLIC_URL\s*=\s*', '').Trim() }
  $lines = @($lines | Where-Object { $_ -notmatch '^\s*(DATA_DIR|PUBLIC_URL|PORT|TURN_URL)\s*=' -and $_ -notmatch 'Relevo de video \(TURN\) publicado' })
  # Si ya habias puesto claves de Stripe en esta PC, se conservan (sus webhooks ya apuntan aqui).
  $prevEnv = "$envFile.antes-$stamp"
  if (Test-Path $prevEnv) {
    $stripeLines = @(Get-Content $prevEnv -Encoding UTF8 | Where-Object { $_ -match '^\s*STRIPE_(PUBLISHABLE_KEY|SECRET_KEY|WEBHOOK_SECRET|CONNECT_WEBHOOK_SECRET)\s*=\s*\S' })
    if ($stripeLines.Count) {
      $names = $stripeLines | ForEach-Object { ($_ -split '=')[0].Trim() }
      $lines = @($lines | Where-Object { $l = $_; -not ($names | Where-Object { $l -match ('^\s*#?\s*' + [regex]::Escape($_) + '\s*=') }) }) + $stripeLines
      Write-Host 'Se conservan las claves de Stripe que ya tenia esta PC.'
    }
  }
  $lines += "PUBLIC_URL=$PublicUrl"
  $lines += "PORT=$PuertoLocal"
  $lines += "DATA_DIR=$dataDir"
  [IO.File]::WriteAllLines($envFile, $lines, $utf8)
  $fotos = @(Get-ChildItem (Join-Path $dataDir 'uploads') -File -ErrorAction SilentlyContinue).Count
  Write-Host "Respaldo restaurado: base de datos y $fotos fotos." -ForegroundColor Green
  if ($oldUrl) { Write-Host "Direccion anterior: $oldUrl" }
} else {
  Write-Host "`nNo indicaste -Respaldo: la app empieza SIN datos (sin cuentas, ventas ni fotos)." -ForegroundColor Yellow
  $r = Read-Host 'Escribe SI para continuar sin datos (o cualquier otra cosa para cancelar)'
  if ($r -ne 'SI') { throw 'Cancelado. Ejecuta primero scripts\mudanza-exportar.ps1 en la PC vieja.' }
}

# 3. Node, dependencias, .env y arranque automatico
Step 'Instalando la app (Node.js, dependencias y arranque automatico)'
& (Join-Path $PSScriptRoot 'install-windows.ps1') -PublicUrl $PublicUrl -Port $PuertoLocal
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw 'La instalacion fallo (revisa los mensajes de arriba).' }

# 4. Publicar con Funnel
Step "Publicando la app en $PublicUrl"
# En Windows PowerShell, un aviso de tailscale por stderr no debe detener el script.
$ErrorActionPreference = 'Continue'
$cfgJson = & $tsExe serve status --json 2>$null | Out-String
$ErrorActionPreference = 'Stop'
$already = $false
if ($cfgJson.Trim()) {
  $cfg = $cfgJson | ConvertFrom-Json
  if ($cfg.TCP -and ($cfg.TCP.PSObject.Properties.Name -contains "$PuertoPublico")) {
    $web = $null
    if ($cfg.Web) { $web = $cfg.Web.PSObject.Properties | Where-Object { $_.Name -eq "$($dns):$PuertoPublico" } | Select-Object -First 1 }
    $proxy = if ($web -and $web.Value.Handlers -and $web.Value.Handlers.'/') { [string]$web.Value.Handlers.'/'.Proxy } else { '' }
    if ($proxy -match "(127\.0\.0\.1|localhost):$PuertoLocal") { $already = $true; Write-Host "El puerto $PuertoPublico ya publica Remate Live." -ForegroundColor Green }
    else {
      Write-Host "El puerto $PuertoPublico ya lo usa otra cosa en esta PC:" -ForegroundColor Red
      & $tsExe funnel status
      throw "No se cambio nada en Tailscale. Libera el puerto $PuertoPublico o usa -PuertoPublico con otro (443 u 8443)."
    }
  }
}
if (-not $already) {
  & $tsExe funnel --bg "--https=$PuertoPublico" "http://127.0.0.1:$PuertoLocal"
  if ($LASTEXITCODE -ne 0) { throw 'tailscale funnel fallo. Revisa que Funnel este permitido en login.tailscale.com -> Access controls y que Tailscale este actualizado.' }
}
& $tsExe funnel status

# 5. TURN y actualizacion automatica
# Si alguno falla, la app sigue funcionando: se avisa y se continua.
if (-not $SinTurn) {
  Step 'Activando el relevo de video (TURN)'
  try { & (Join-Path $PSScriptRoot 'setup-turn.ps1') }
  catch { Write-Host "El relevo de video no se activo: $($_.Exception.Message)`nEl video directo funciona igual. Para reintentar: powershell -ExecutionPolicy Bypass -File scripts\setup-turn.ps1" -ForegroundColor Yellow }
}
if (-not $SinAutoUpdate) {
  Step 'Activando la actualizacion automatica'
  try { & (Join-Path $PSScriptRoot 'auto-update-windows.ps1') -Install -Port $PuertoLocal }
  catch { Write-Host "La actualizacion automatica no se activo: $($_.Exception.Message)`nPara reintentar: powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Install" -ForegroundColor Yellow }
}

# 6. Stripe
$envNow = Get-Content $envFile -Encoding UTF8
$hasStripe = [bool]($envNow | Where-Object { $_ -match '^\s*STRIPE_SECRET_KEY\s*=\s*\S' })
if ($hasStripe -and $oldUrl -ne $PublicUrl) {
  Step 'Moviendo los webhooks de Stripe de Remate Live a la direccion nueva'
  & npm run -s stripe:setup
  if ($LASTEXITCODE -ne 0) { Write-Host 'stripe:setup fallo: los pagos funcionan, pero Stripe no avisara de pagos completados hasta corregirlo. Vuelve a ejecutar: npm run stripe:setup' -ForegroundColor Red }
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort $PuertoLocal -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  Start-ScheduledTask -TaskName 'RemateLive'
} elseif (-not $hasStripe) {
  Write-Host "`nStripe no esta configurado en esta PC. Para cobrar: powershell -ExecutionPolicy Bypass -File scripts\set-stripe-keys.ps1" -ForegroundColor Yellow
}

# 7. Comprobacion por internet
Step 'Comprobando la app por su direccion publica'
$ok = $null
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
  Start-Sleep -Seconds 2
  try { $ok = Invoke-RestMethod "$PublicUrl/api/health" -TimeoutSec 10 } catch { }
}
if ($ok -and $ok.ok) {
  Write-Host "`nListo. Remate Live funciona en esta PC: $PublicUrl  (version $($ok.version))" -ForegroundColor Green
} else {
  Write-Host "`nLa app responde en la PC pero todavia no por internet. Espera 1-2 minutos (el certificado de Tailscale tarda la primera vez) y abre $PublicUrl" -ForegroundColor Yellow
}
if ($oldUrl -and $oldUrl -ne $PublicUrl) {
  Write-Host "`nLa direccion cambio: antes $oldUrl, ahora $PublicUrl" -ForegroundColor Yellow
  Write-Host '  - Comparte el link nuevo. Quien tenga la app instalada en el celular debe abrir el link nuevo e instalarla otra vez.'
  Write-Host '  - Cada quien inicia sesion de nuevo (las cuentas y datos son los mismos).'
}
Write-Host "`nEn la PC vieja (si sigue encendida) puedes quitar su publicacion, sin tocar Mostrador:"
Write-Host '  tailscale funnel --https=8443 off'
Write-Host '  tailscale funnel --tls-terminated-tcp=10000 off'
Write-Host "`nBorra el .zip de la mudanza cuando confirmes que todo esta bien: contiene tus claves." -ForegroundColor Yellow
