# Publica Remate Live en tu propio dominio con un tunel de Cloudflare (gratis, sin abrir puertos).
# Se ejecuta en PowerShell COMO ADMINISTRADOR, desde cualquier carpeta:
#   powershell -ExecutionPolicy Bypass -File C:\ruta\marketplace\scripts\set-domain.ps1 -Domain remate.tudominio.org
#
# Que hace:
#  1. Instala cloudflared (el programa del tunel) si no esta.
#  2. Te pide el token del tunel (lo pegas aqui, NO se muestra en pantalla y nunca sale de esta PC)
#     y lo instala como servicio de Windows (arranca solo con la PC).
#  3. Cambia PUBLIC_URL en .env al nuevo dominio y deja el link anterior funcionando (EXTRA_ORIGINS).
#  4. Reinicia la app y comprueba que responda. Si algo falla, regresa .env a como estaba.
# Opciones: -NewToken reinstala el tunel con otro token.

param(
  [Parameter(Mandatory = $true)][string]$Domain,
  [int]$Port = 3100,
  [switch]$NewToken
)

$ErrorActionPreference = 'Stop'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
$envFile = Join-Path $AppDir '.env'
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host 'Abre PowerShell como administrador (clic derecho > Ejecutar como administrador) y vuelve a correr este script.' -ForegroundColor Red; exit 1 }
if (-not (Test-Path $envFile)) { throw 'No existe .env. Ejecuta primero scripts\install-windows.ps1' }

$Domain = $Domain.Trim().ToLower() -replace '^https?://', '' -replace '/.*$', ''
if ($Domain -notmatch '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$') {
  throw "El dominio '$Domain' no es valido. Ejemplo: remate.impulsocapitalciudadano.org (sin espacios ni acentos)"
}
$newUrl = "https://$Domain"

function Read-Secret($prompt) {
  $secure = Read-Host -Prompt $prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
function Find-Cloudflared {
  $c = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($c) { return $c.Source }
  $paths = @(
    (Join-Path ${env:ProgramFiles(x86)} 'cloudflared\cloudflared.exe'),
    (Join-Path $env:ProgramFiles 'cloudflared\cloudflared.exe'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\cloudflared.exe')
  )
  foreach ($p in $paths) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}
function Get-EnvValue($name) {
  $line = Get-Content $envFile | Where-Object { $_ -match ('^' + [regex]::Escape($name) + '=') } | Select-Object -First 1
  if ($line) { return $line.Substring($name.Length + 1).Trim() }
  return ''
}
function Set-EnvVars($pairs) {
  $lines = [IO.File]::ReadAllLines($envFile)
  $keys = $pairs.Keys
  $kept = $lines | Where-Object { $l = $_; -not ($keys | Where-Object { $l -match ('^\s*#?\s*' + [regex]::Escape($_) + '=') }) }
  $new = @($kept) + @($keys | ForEach-Object { "$_=$($pairs[$_])" })
  [IO.File]::WriteAllLines($envFile, [string[]]$new, (New-Object Text.UTF8Encoding($false)))
}
function Restart-App {
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'RemateLive'
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 2
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 5).ok) { return $true } } catch { }
  }
  return $false
}

# 1. cloudflared
Step 'Programa del tunel (cloudflared)'
$exe = Find-Cloudflared
if (-not $exe) {
  Write-Host 'Instalando cloudflared con winget...'
  winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
  $exe = Find-Cloudflared
  if (-not $exe) { throw 'No se pudo instalar cloudflared. Descargalo de https://github.com/cloudflare/cloudflared/releases (cloudflared-windows-amd64.msi), instalalo y vuelve a correr este script.' }
}
Write-Host "cloudflared: $exe"

# 2. Servicio del tunel
Step 'Servicio del tunel'
$svc = Get-Service -Name cloudflared -ErrorAction SilentlyContinue
if ($svc -and $NewToken) {
  Write-Host 'Quitando el tunel anterior...'
  & $exe service uninstall | Out-Null
  Start-Sleep -Seconds 3
  $svc = $null
}
if (-not $svc) {
  Write-Host 'En Cloudflare (Zero Trust > Redes > Tuneles > tu tunel > Windows) copia el comando que empieza con'
  Write-Host '"cloudflared.exe service install eyJ..." y pegalo aqui completo (no se mostrara en pantalla).'
  $raw = Read-Secret 'Comando o token del tunel'
  $m = [regex]::Match($raw, 'eyJ[A-Za-z0-9+/=_\-\.]+')
  $raw = $null
  if (-not $m.Success) { throw 'Eso no parece un token de tunel de Cloudflare (empieza con eyJ...). Vuelve a copiarlo.' }
  & $exe service install $m.Value
  if ($LASTEXITCODE -ne 0) { throw 'cloudflared no pudo instalar el servicio. Copia el error de arriba y enviaselo a Claude (sin el token).' }
  Start-Sleep -Seconds 3
  $svc = Get-Service -Name cloudflared -ErrorAction SilentlyContinue
}
if (-not $svc) { throw 'El servicio cloudflared no quedo instalado.' }
if ($svc.Status -ne 'Running') { Start-Service cloudflared; Start-Sleep -Seconds 3 }
Set-Service cloudflared -StartupType Automatic
Write-Host 'Tunel instalado y corriendo (arranca solo con Windows).' -ForegroundColor Green

# 3. .env
Step "Configurando la app para $newUrl"
$oldUrl = (Get-EnvValue 'PUBLIC_URL').TrimEnd('/')
$extras = @((Get-EnvValue 'EXTRA_ORIGINS') -split ',' | ForEach-Object { $_.Trim().TrimEnd('/') } | Where-Object { $_ })
if ($oldUrl -and $oldUrl -ne $newUrl) {
  try { $u = [Uri]$oldUrl; $extras += "$($u.Scheme)://$($u.Authority)" } catch { }
}
$extras = @($extras | Where-Object { $_ -and $_ -ne $newUrl } | Select-Object -Unique)
$backup = "$envFile.bak"
Copy-Item $envFile $backup -Force
$pairs = [ordered]@{ PUBLIC_URL = $newUrl }
if ($extras.Count) { $pairs['EXTRA_ORIGINS'] = ($extras -join ',') }
Set-EnvVars $pairs
Write-Host "PUBLIC_URL=$newUrl"
if ($extras.Count) { Write-Host "Siguen funcionando tambien: $($extras -join ', ')" }

# 4. Reinicio y verificacion
Step 'Reiniciando Remate Live'
if (-not (Restart-App)) {
  Copy-Item $backup $envFile -Force
  Restart-App | Out-Null
  Write-Host 'La app no arranco con el nuevo dominio. Se restauro .env como estaba. Envia a Claude las ultimas lineas de data\server.log' -ForegroundColor Red
  exit 1
}
Remove-Item $backup -Force
Write-Host 'La app responde en esta PC.' -ForegroundColor Green

Step "Probando $newUrl desde internet"
$ok = $false
for ($i = 0; $i -lt 12; $i++) {
  try { if ((Invoke-RestMethod "$newUrl/api/health" -TimeoutSec 10).ok) { $ok = $true; break } } catch { Start-Sleep -Seconds 5 }
}
if ($ok) {
  Write-Host "`nListo: Remate Live ya esta en $newUrl" -ForegroundColor Green
} else {
  Write-Host "`nLa app ya esta configurada, pero $newUrl todavia no responde." -ForegroundColor Yellow
  Write-Host 'Revisa en Cloudflare: 1) que el dominio diga "Activo" (cambio de nameservers, puede tardar unas horas)'
  Write-Host "y 2) que el tunel tenga la ruta publica $Domain -> http://localhost:$Port"
  Write-Host 'No hace falta volver a correr este script: en cuanto Cloudflare quede listo, el dominio funciona solo.'
}
