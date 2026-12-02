# Inicia el servidor de Remate Live sin ventana (lo usa la tarea programada "RemateLive").
# Asi nadie puede cerrarlo o detenerlo por accidente con Ctrl+C en una ventana negra.
# La salida va a DATA_DIR\server.log.
$ErrorActionPreference = 'Continue'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

$dataDir = Join-Path $AppDir 'data'
$envLine = Get-Content (Join-Path $AppDir '.env') -ErrorAction SilentlyContinue | Where-Object { $_ -match '^DATA_DIR=' } | Select-Object -First 1
if ($envLine) { $dataDir = $envLine.Substring(9).Trim() }
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$log = Join-Path $dataDir 'server.log'

# El registro no crece sin limite: si pasa de 20 MB se guarda una copia y se empieza otro.
if ((Test-Path $log) -and ((Get-Item $log).Length -gt 20MB)) {
  Move-Item $log "$log.1" -Force
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
& cmd.exe /c "`"$node`" --disable-warning=ExperimentalWarning server.js >> `"$log`" 2>&1"
exit $LASTEXITCODE
