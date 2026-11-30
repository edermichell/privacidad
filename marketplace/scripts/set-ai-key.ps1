# Activa el asistente de soporte con Claude: guarda la clave de la API de Anthropic en .env y reinicia.
# Uso, desde la carpeta "marketplace":
#   powershell -ExecutionPolicy Bypass -File scripts\set-ai-key.ps1
# Para apagar el asistente (todo lo atiende el equipo):
#   powershell -ExecutionPolicy Bypass -File scripts\set-ai-key.ps1 -Off
#
# - La clave se escribe sin mostrarse en pantalla y nunca sale de esta PC.
# - Antes de cambiar nada se respalda .env; si la app no arranca, se restaura.

param([int]$Port = 3100, [switch]$Off)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
$envFile = Join-Path $AppDir '.env'
if (-not (Test-Path $envFile)) { throw 'No existe .env. Ejecuta primero scripts\install-windows.ps1' }

function Read-Secret($prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function Set-EnvVar($name, $value) {
  $lines = [IO.File]::ReadAllLines($envFile) | Where-Object { $_ -notmatch ('^\s*#?\s*' + [regex]::Escape($name) + '=') }
  if ($null -ne $value) { $lines = @($lines) + "$name=$value" }
  [IO.File]::WriteAllLines($envFile, [string[]]$lines, (New-Object Text.UTF8Encoding($false)))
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

$backup = "$envFile.bak"
Copy-Item $envFile $backup -Force

if ($Off) {
  Set-EnvVar 'ANTHROPIC_API_KEY' $null
  $cfg = Restart-App
  Remove-Item $backup -Force -ErrorAction SilentlyContinue
  Write-Host 'Asistente IA apagado: todas las solicitudes las atiende el equipo.' -ForegroundColor Yellow
  exit 0
}

Write-Host 'Clave de la API de Anthropic (console.anthropic.com > API Keys).' -ForegroundColor Cyan
Write-Host 'Recomendado: crea una clave solo para Remate Live y ponle un limite de gasto mensual en la consola.' -ForegroundColor Cyan
$key = Read-Secret 'Clave (sk-ant-...; no se mostrara)'
if ($key -notmatch '^sk-ant-[A-Za-z0-9_\-]{20,}$') { Remove-Item $backup -Force; throw 'La clave debe empezar con sk-ant-' }

# Comprobacion rapida (sin costo): lista los modelos disponibles con esa clave.
try {
  Invoke-RestMethod -Uri 'https://api.anthropic.com/v1/models?limit=1' -Headers @{ 'x-api-key' = $key; 'anthropic-version' = '2023-06-01' } | Out-Null
} catch {
  Remove-Item $backup -Force
  throw "La clave no funciono con la API de Anthropic: $($_.Exception.Message)"
}

Set-EnvVar 'ANTHROPIC_API_KEY' $key
$key = $null
$cfg = Restart-App
if ($cfg -and $cfg.aiSupport) {
  Remove-Item $backup -Force
  Write-Host "`nAsistente de soporte ACTIVO. Las dudas generales las responde la IA; los temas de dinero, el equipo." -ForegroundColor Green
} else {
  Copy-Item $backup $envFile -Force
  Restart-App | Out-Null
  Write-Host "`nLa app no arranco con el asistente. Se restauro la configuracion anterior. Revisa data\server.log y enviaselo a Claude." -ForegroundColor Red
  exit 1
}
