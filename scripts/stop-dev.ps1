# Dừng cây tiến trình thuộc phiên BlueMoon đã ghi nhận, không dừng dịch vụ không liên quan.
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$stateFile=Join-Path $projectRoot '.run\dev-processes.json'
if (-not (Test-Path -LiteralPath $stateFile)) { Write-Host 'No recorded BlueMoon session.'; return }
$entries=Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
Remove-Item -LiteralPath $stateFile -Force
foreach ($entry in $entries) {
    $process=Get-CimInstance Win32_Process -Filter "ProcessId = $($entry.processId)" -ErrorAction SilentlyContinue
    if ($process -and $process.CommandLine -and $process.CommandLine.Contains([string]$entry.token) -and $process.CommandLine.Contains('dev-service.ps1')) {
        & taskkill.exe /PID $entry.processId /T /F
    }
}
Write-Host 'Recorded BlueMoon session stopped.'
