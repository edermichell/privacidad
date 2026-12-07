# Actualizacion automatica de Remate Live en esta PC.
#
# Activar (una sola vez, desde la carpeta "marketplace"):
#   powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Install
# Ver estado y ultimas revisiones:
#   powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Status
# Desactivar:
#   powershell -ExecutionPolicy Bypass -File scripts\auto-update-windows.ps1 -Uninstall
#
# Cada 10 minutos revisa si hay cambios nuevos en la rama. Si los hay, ejecuta
# update-windows.ps1 (respaldo de la base, reinicio y regreso automatico a la
# version anterior si la nueva no arranca) y avisa a los administradores con una
# notificacion dentro de la app. Si la app esta caida, la vuelve a iniciar.

param(
  [switch]$Install,
  [switch]$Uninstall,
  [switch]$Status,
  [int]$Minutes = 10,
  [int]$Port = 3100
)

$ErrorActionPreference = 'Stop'
$TaskName = 'RemateLive-AutoUpdate'
$AppDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $AppDir

# Las tareas programadas no siempre heredan el PATH actualizado (git y node instalados con winget).
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')

$dataDir = Join-Path $AppDir 'data'
$envLine = Get-Content (Join-Path $AppDir '.env') -ErrorAction SilentlyContinue | Where-Object { $_ -match '^DATA_DIR=' } | Select-Object -First 1
if ($envLine) { $dataDir = $envLine.Substring(9).Trim() }
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$LogFile = Join-Path $dataDir 'auto-update.log'
$FailedFile = Join-Path $dataDir 'auto-update-failed.txt'

function Log($msg) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $msg"
  Add-Content -Path $LogFile -Value $line -Encoding UTF8
  Write-Host $line
}
function Notify($msg) {
  # Notificacion para los administradores dentro de la app (se ve en el celular).
  try { & node --disable-warning=ExperimentalWarning (Join-Path $AppDir 'scripts\notify-admins.js') $msg 2>&1 | Out-Null } catch { }
}
function Healthy {
  # Tres intentos: un solo tropiezo de red no cuenta como caida.
  for ($i = 0; $i -lt 3; $i++) {
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 8).ok) { return $true } } catch { }
    Start-Sleep -Seconds 3
  }
  return $false
}
function Restart-App {
  # Si quedo "colgada" (abierta pero sin contestar), se detiene a la fuerza antes de iniciarla.
  Stop-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'RemateLive'
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Seconds 2
    try { if ((Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 5).ok) { return $true } } catch { }
  }
  return $false
}
# Migracion: la tarea antigua abria una ventana negra (cmd.exe) que se podia cerrar o detener con Ctrl+C.
# Se cambia, una sola vez, por el launcher oculto scripts\run-server.ps1 con la misma configuracion.
function Ensure-HiddenServer {
  $t = Get-ScheduledTask -TaskName 'RemateLive' -ErrorAction SilentlyContinue
  if (-not $t) { return }
  $act = $t.Actions | Select-Object -First 1
  if ($act.Execute -notmatch 'cmd(\.exe)?$') { return }
  $runner = Join-Path $AppDir 'scripts\run-server.ps1'
  if (-not (Test-Path $runner)) { return }
  # Si Windows ya nego el permiso, no se reintenta (se haria un reinicio inutil cada 10 min).
  $denied = Join-Path $dataDir 'hide-server.denied'
  if (Test-Path $denied) { return }
  $new = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$runner`"" -WorkingDirectory $AppDir
  try {
    Set-ScheduledTask -TaskName 'RemateLive' -Action $new -ErrorAction Stop | Out-Null
  } catch {
    Set-Content $denied (Get-Date -Format 's')
    Log "No se pudo cambiar el servidor a modo oculto (la tarea se creo como administrador): $($_.Exception.Message)"
    Notify 'Para quitar la ventana negra del servidor, ejecuta UNA vez como administrador: scripts\hide-server-window.ps1'
    return
  }
  $check = (Get-ScheduledTask -TaskName 'RemateLive').Actions | Select-Object -First 1
  if ($check.Execute -notmatch 'powershell') { Log 'El cambio a modo oculto no se aplico.'; Set-Content $denied (Get-Date -Format 's'); return }
  Log 'Servidor cambiado a modo oculto (sin ventana negra que se pueda cerrar por accidente).'
  if (Restart-App) { Log 'Servidor reiniciado en modo oculto.'; Notify 'El servidor ahora corre en segundo plano, sin ventana.' }
  else { Log 'El servidor no arranco en modo oculto: se regresa a la tarea anterior.'; Set-ScheduledTask -TaskName 'RemateLive' -Action $act | Out-Null; Restart-App | Out-Null }
}

# ---------------- Activar ----------------
if ($Install) {
  $self = Join-Path $AppDir 'scripts\auto-update-windows.ps1'
  $psArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$self`" -Port $Port"
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $psArgs -WorkingDirectory $AppDir
  $every = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $Minutes)
  $atLogon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME  # tambien al iniciar sesion tras un reinicio
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($every, $atLogon) -Settings $settings `
    -Description "Revisa cada $Minutes min si hay version nueva de Remate Live y la aplica" | Out-Null
  Remove-Item $FailedFile -ErrorAction SilentlyContinue
  Log "Actualizacion automatica ACTIVADA (cada $Minutes min)."
  Write-Host ''
  Write-Host "Listo. Cada $Minutes minutos esta PC revisara si hay cambios y los aplicara sola." -ForegroundColor Green
  Write-Host 'Recibiras una notificacion en la app (como administrador) cada vez que se actualice.' -ForegroundColor Green
  Write-Host 'Deja la PC encendida, sin suspension y con tu sesion de Windows iniciada.' -ForegroundColor Yellow
  exit 0
}

# ---------------- Desactivar ----------------
if ($Uninstall) {
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Log 'Actualizacion automatica DESACTIVADA.'
  } else {
    Write-Host 'La actualizacion automatica no estaba activa.'
  }
  exit 0
}

# ---------------- Estado ----------------
if ($Status) {
  $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($t) {
    $i = Get-ScheduledTaskInfo -TaskName $TaskName
    Write-Host "Actualizacion automatica: ACTIVA ($($t.State))" -ForegroundColor Green
    Write-Host "Ultima revision: $($i.LastRunTime)   Siguiente: $($i.NextRunTime)"
  } else {
    Write-Host 'Actualizacion automatica: NO activa' -ForegroundColor Yellow
  }
  Write-Host "Version instalada: $((& git rev-parse --short HEAD).Trim())   App respondiendo: $(Healthy)"
  if (Test-Path $FailedFile) { Write-Host "Version que fallo (se omite): $(Get-Content $FailedFile)" -ForegroundColor Red }
  Write-Host "`n--- Ultimas lineas de $LogFile ---"
  Get-Content $LogFile -Tail 15 -ErrorAction SilentlyContinue
  exit 0
}

# ---------------- Revision periodica ----------------
# En Windows PowerShell 5.1, el texto que git escribe en stderr no debe detener la revision.
$ErrorActionPreference = 'Continue'
# El registro no crece sin limite.
if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 1MB)) {
  Get-Content $LogFile -Tail 500 | Set-Content "$LogFile.tmp" -Encoding UTF8
  Move-Item "$LogFile.tmp" $LogFile -Force
}

try {
  $branch = (& git rev-parse --abbrev-ref HEAD).Trim()
  & git fetch --quiet origin $branch 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { Log "No se pudo consultar GitHub (sin internet?). Se reintenta en la siguiente revision."; exit 0 }
  $local = (& git rev-parse HEAD).Trim()
  $remote = (& git rev-parse "origin/$branch").Trim()

  if ($local -eq $remote) {
    Ensure-HiddenServer
    # Sin cambios: solo se revisa que la app siga viva.
    if (-not (Healthy)) {
      Log 'La app no respondia: se reinicia.'
      if (Restart-App) { Log 'App iniciada de nuevo.'; Notify 'La app se habia detenido y se reinicio sola.' }
      else { Log 'La app sigue sin responder. Revisa data\server.log'; Notify 'La app no responde y no se pudo reiniciar sola. Revisa la PC.' }
    }
    # Mudanza entre PCs (solo si existe mudanza.json; ver scripts\mudanza-auto.ps1).
    if (Test-Path (Join-Path $AppDir 'mudanza.json')) {
      & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $AppDir 'scripts\mudanza-auto.ps1') -Port $Port 2>&1 | Out-Null
    }
    exit 0
  }

  if ((Test-Path $FailedFile) -and ((Get-Content $FailedFile -Raw).Trim() -eq $remote)) {
    exit 0  # Esa version ya fallo antes: se espera a que llegue una correccion.
  }

  & git merge-base --is-ancestor HEAD "origin/$branch"
  if ($LASTEXITCODE -ne 0) {
    Log 'Hay cambios locales en esta PC que no estan en GitHub: no se actualiza automaticamente.'
    Set-Content $FailedFile $remote
    Notify 'No se pudo actualizar sola: hay cambios locales en la PC. Avisa a Claude.'
    exit 0
  }

  $short = $remote.Substring(0, 7)
  $msg = (& git log -1 --format=%s "origin/$branch" | Out-String).Trim()
  # Solo texto simple: las comillas romperian el argumento que se pasa a node.
  $msg = ($msg -replace '[^\w\s\.,:;\-\(\)/]', '')
  if ($msg.Length -gt 90) { $msg = $msg.Substring(0, 90) + '...' }
  Log "Version nueva $short ($msg). Actualizando..."
  $out = & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $AppDir 'scripts\update-windows.ps1') -Port $Port 2>&1 | Out-String
  $code = $LASTEXITCODE
  Add-Content -Path $LogFile -Value $out -Encoding UTF8
  $now = (& git rev-parse HEAD).Trim()
  if ($code -eq 0 -and $now -eq $remote -and (Healthy)) {
    Remove-Item $FailedFile -ErrorAction SilentlyContinue
    Log "Actualizado a $short."
    Notify "Actualizacion aplicada ($short): $msg"
  } else {
    Set-Content $FailedFile $remote
    Log "La version $short fallo; se mantiene la anterior."
    Notify "La actualizacion $short fallo y se regreso a la version anterior. Avisa a Claude."
  }
} catch {
  Log "Error: $($_.Exception.Message)"
}
