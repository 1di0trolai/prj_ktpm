# Khởi động giao diện và API cục bộ, chuẩn bị công cụ và lưu trạng thái phiên để dừng đúng tiến trình.
[CmdletBinding()]
param([switch]$Check, [ValidateRange(1024,65535)][int]$FrontendPort = 5180)
$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$started = @()
$runToken = [guid]::NewGuid().ToString('N')
$stateFile = Join-Path $projectRoot '.run\dev-processes.json'

function Import-LocalEnvironment {
    $path = Join-Path $projectRoot '.env'
    if (-not (Test-Path -LiteralPath $path)) { return }
    foreach ($line in Get-Content -LiteralPath $path -Encoding UTF8) {
        $entry = $line.Trim()
        if (-not $entry -or $entry.StartsWith('#')) { continue }
        $parts = $entry -split '=', 2
        if ($parts.Count -ne 2 -or $parts[0].Trim() -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') { throw 'Invalid .env entry.' }
        $value = $parts[1].Trim()
        if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'")))) {
            $value = $value.Substring(1,$value.Length - 2)
        }
        Set-Item -Path ('Env:' + $parts[0].Trim()) -Value $value
    }
}
function Get-MavenExecutable {
    $toolsDir = Join-Path $projectRoot '.tools'
    $localMaven = Join-Path $toolsDir 'apache-maven-3.9.11\bin\mvn.cmd'
    if (Test-Path -LiteralPath $localMaven) { return $localMaven }
    $command = Get-Command mvn.cmd -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    New-Item -ItemType Directory -Path $toolsDir -Force | Out-Null
    $archive = Join-Path $toolsDir ('maven-' + [guid]::NewGuid().ToString('N') + '.zip')
    $url = 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip'
    Write-Host 'Downloading Maven 3.9.11...'
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
        $checksum = (Invoke-WebRequest -UseBasicParsing -Uri ($url + '.sha512')).Content
        $expected = [regex]::Match([string]$checksum,'(?i)\b[a-f0-9]{128}\b').Value
        if (-not $expected -or (Get-FileHash -LiteralPath $archive -Algorithm SHA512).Hash -ne $expected) { throw 'Maven SHA512 mismatch.' }
        Expand-Archive -LiteralPath $archive -DestinationPath $toolsDir -Force
        if (-not (Test-Path -LiteralPath $localMaven)) { throw 'Maven extraction failed.' }
        return $localMaven
    } finally { Remove-Item -LiteralPath $archive -Force -ErrorAction SilentlyContinue }
}
function Test-ListeningPort([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try { $pending = $client.ConnectAsync('127.0.0.1',$Port); return ($pending.Wait(300) -and $client.Connected) }
    catch { return $false } finally { $client.Dispose() }
}
function Stop-OwnedProcess($Entry) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($Entry.processId)" -ErrorAction SilentlyContinue
    if ($process -and $process.CommandLine -and $process.CommandLine.Contains([string]$Entry.token) -and $process.CommandLine.Contains('dev-service.ps1')) {
        & taskkill.exe /PID $Entry.processId /T /F 2>&1 | Out-Null
    }
}
function Show-NewLogs($Logs) {
    foreach ($log in $Logs) {
        if (-not (Test-Path -LiteralPath $log.path)) { continue }
        $lines = @(Get-Content -LiteralPath $log.path -Encoding UTF8 -ErrorAction SilentlyContinue)
        for ($index = $log.seen; $index -lt $lines.Count; $index++) { Write-Host "[$($log.label)] $($lines[$index])" }
        $log.seen = $lines.Count
    }
}
Import-LocalEnvironment
if(-not $Check -and -not (Test-Path -LiteralPath (Join-Path $projectRoot '.env')) -and -not $env:DB_URL){
    & (Join-Path $projectRoot 'scripts\setup-sqlserver.ps1')
    Import-LocalEnvironment
}
if ($FrontendPort -eq 8080) { throw 'Frontend port must differ from backend port 8080.' }
foreach ($folder in @('backend','frontend')) { if (-not (Test-Path (Join-Path $projectRoot $folder))) { throw "Missing $folder." } }
foreach ($command in @('java','node','npm.cmd')) { if (-not (Get-Command $command -ErrorAction SilentlyContinue)) { throw "Missing $command. Install Java 21 and Node.js 24 LTS." } }
$javaVersion = (& java --version 2>&1 | Out-String)
if ($LASTEXITCODE -ne 0 -or $javaVersion -notmatch '(?i)(?:openjdk|java)\s+(?<major>\d+)') { throw 'Cannot read Java version.' }
if ([int]$Matches['major'] -lt 21) { throw 'Java 21 or later is required.' }
$nodeVersion = [version]((& node --version).Trim().TrimStart('v'))
if ($nodeVersion -lt [version]'22.12.0') { throw 'Node.js 22.12+ or 24 LTS required.' }
$maven = Get-MavenExecutable
Write-Host "Environment OK. Maven: $maven" -ForegroundColor Green
if ($Check) { return }
foreach ($port in @(8080,$FrontendPort)) { if (Test-ListeningPort $port) { throw "Port $port is in use. Select another port or stop that service yourself." } }
Push-Location (Join-Path $projectRoot 'frontend')
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
} finally { Pop-Location }
$runtimeDir = Join-Path $projectRoot '.run'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
$runner = Join-Path $projectRoot 'scripts\dev-service.ps1'
$logs = @()
try {
    foreach ($service in @('backend','frontend')) {
        $stdout = Join-Path $runtimeDir "$runToken-$service.out.log"
        $stderr = Join-Path $runtimeDir "$runToken-$service.err.log"
        $arguments = @('-NoProfile','-ExecutionPolicy','Bypass','-File',"`"$runner`"",'-Service',$service,'-RunToken',$runToken,'-FrontendPort',$FrontendPort,'-MavenExecutable',"`"$maven`"")
        $process = Start-Process -FilePath 'powershell.exe' -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
        $started += [PSCustomObject]@{ service=$service; processId=$process.Id; token=$runToken; process=$process }
        $logs += [PSCustomObject]@{path=$stdout;label=$service;seen=0}
        $logs += [PSCustomObject]@{path=$stderr;label="$service error";seen=0}
    }
    $started | Select-Object service,processId,token | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $stateFile -Encoding UTF8
    Write-Host "Frontend: http://localhost:$FrontendPort | API: http://localhost:8080/api"
    Write-Host 'Press Ctrl+C to stop. Maven may need a few minutes on first launch.'
    while ($true) {
        Show-NewLogs $logs
        foreach ($entry in $started) {
            $entry.process.Refresh()
            if ($entry.process.HasExited) {
                Show-NewLogs $logs
                if (-not (Test-Path -LiteralPath $stateFile)) { return }
                throw "$($entry.service) stopped. Review the logs above."
            }
        }
        Start-Sleep -Milliseconds 500
    }
} finally {
    foreach ($entry in $started) { try { Stop-OwnedProcess $entry } catch { Write-Warning $_ } }
    if (Test-Path -LiteralPath $stateFile) {
        $saved = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
        if ($saved.Count -gt 0 -and $saved[0].token -eq $runToken) { Remove-Item -LiteralPath $stateFile -Force }
    }
    Write-Host 'BlueMoon session stopped.'
}
