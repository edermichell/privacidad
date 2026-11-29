# Guarda las claves de Stripe en .env, crea los webhooks y reinicia Remate Live.
# Uso, desde la carpeta "marketplace":
#   powershell -ExecutionPolicy Bypass -File scripts\set-stripe-keys.ps1
#
# - La clave secreta se escribe sin mostrarse en pantalla y nunca sale de esta PC.
# - Antes de cambiar nada se respalda .env; si algo falla, se restaura y la app sigue como estaba.

param([int]$Port = 3100)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
$envFile = Join-Path $AppDir '.env'
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
if (-not (Test-Path $envFile)) { throw 'No existe .env. Ejecuta primero scripts\install-windows.ps1' }

function Read-Secret($prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function Set-EnvVars($pairs) {
  $lines = [IO.File]::ReadAllLines($envFile)
  $keys = $pairs.Keys
  # Quita la linea existente de cada variable (activa o comentada) y agrega la nueva al final.
  $kept = $lines | Where-Object { $l = $_; -not ($keys | Where-Object { $l -match ('^\s*#?\s*' + [regex]::Escape($_) + '=') }) }
  $new = @($kept) + @($keys | ForEach-Object { "$_=$($pairs[$_])" })
  [IO.File]::WriteAllLines($envFile, [string[]]$new, (New-Object Text.UTF8Encoding($false)))
}

function Restart-App {
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'RemateLive'
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    try { return (Invoke-RestMethod "http://127.0.0.1:$Port/api/config") } catch { }
  }
  return $null
}

Step 'Claves de Stripe (Panel de Stripe > Desarrolladores > Claves de API)'
$pk = (Read-Host -Prompt 'Clave publicable (pk_live_... o pk_test_...)').Trim()
$sk = Read-Secret 'Clave secreta o restringida (sk_... o rk_...; no se mostrara)'

if ($pk -notmatch '^pk_(live|test)_[A-Za-z0-9]+$') { throw 'La clave publicable debe empezar con pk_live_ o pk_test_' }
if ($sk -notmatch '^(sk|rk)_(live|test)_[A-Za-z0-9]+$') { throw 'La clave secreta debe empezar con sk_live_, sk_test_, rk_live_ o rk_test_' }
if (($pk -match '_live_') -ne ($sk -match '_live_')) { throw 'Las dos claves deben ser del mismo modo (ambas live o ambas test)' }
$mode = if ($pk -match '_live_') { 'REAL (cobros con dinero real)' } else { 'PRUEBA' }
Write-Host "Modo: $mode"

$backup = "$envFile.bak"
Copy-Item $envFile $backup -Force
Step 'Guardando claves en .env (respaldo en .env.bak)'
Set-EnvVars ([ordered]@{ STRIPE_PUBLISHABLE_KEY = $pk; STRIPE_SECRET_KEY = $sk })
$sk = $null

Step 'Configurando Stripe (webhooks) con npm run stripe:setup'
& npm run stripe:setup
$setupOk = ($LASTEXITCODE -eq 0) -and ((Get-Content $envFile) -match '^STRIPE_WEBHOOK_SECRET=whsec_')
if (-not $setupOk) {
  Copy-Item $backup $envFile -Force
  Write-Host "`nNo se pudo completar la configuracion de Stripe. Se restauro .env como estaba; la app sigue funcionando sin pagos." -ForegroundColor Red
  Write-Host 'Copia el mensaje de error de arriba y enviaselo a Claude.' -ForegroundColor Red
  exit 1
}

Step 'Reiniciando Remate Live'
$cfg = Restart-App
if ($cfg -and $cfg.payments -eq 'stripe') {
  Remove-Item $backup -Force
  Write-Host "`nPagos ACTIVOS con Stripe en modo $mode." -ForegroundColor Green
} else {
  Copy-Item $backup $envFile -Force
  Restart-App | Out-Null
  Write-Host "`nLa app no arranco con Stripe. Se restauro la configuracion anterior. Revisa data\server.log y enviaselo a Claude." -ForegroundColor Red
  exit 1
}
