param(
    [int]$IntervalMinutes = 60,
    [string]$TaskName = "FundacionUnifranz_ProactiveAgents"
)

$ProjectBackend = Resolve-Path "$PSScriptRoot\..\..\.."
$PythonExe = Join-Path $ProjectBackend "venv\Scripts\python.exe"
$ManagePy = Join-Path $ProjectBackend "manage.py"

if (-not (Test-Path $PythonExe)) {
    Write-Error "No se encontró el intérprete Python en: $PythonExe"
    exit 1
}

$Action = New-ScheduledTaskAction `
    -Execute $PythonExe `
    -Argument "`"$ManagePy`" run_proactive_agents --notify" `
    -WorkingDirectory $ProjectBackend

$Trigger = New-ScheduledTaskTrigger `
    -Once `
    -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Description "Ejecuta periódicamente el escáner proactivo Nivel 5 del Sistema Multi-Agente de la Fundación Unifranz." `
    -Force

Write-Host "Tarea programada '$TaskName' registrada cada $IntervalMinutes minutos." -ForegroundColor Green
