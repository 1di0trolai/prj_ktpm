# Chạy riêng dịch vụ giao diện hoặc API trong phiên phát triển được nhận diện bằng token.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][ValidateSet('backend','frontend')][string]$Service,
    [Parameter(Mandatory=$true)][string]$RunToken,
    [int]$FrontendPort=5180,
    [string]$MavenExecutable
)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding
$projectRoot=Split-Path -Parent $PSScriptRoot
$exitCode=0
try {
    if ($Service -eq 'backend') {
        Push-Location (Join-Path $projectRoot 'backend')
        if (-not $MavenExecutable) { throw 'Missing Maven executable.' }
        if (-not $env:SERVER_ADDRESS) { $env:SERVER_ADDRESS='127.0.0.1' }
        & $MavenExecutable spring-boot:run '-Dspring-boot.run.arguments=--debug=false'
    } else {
        Push-Location (Join-Path $projectRoot 'frontend')
        & npm.cmd run dev -- --host 127.0.0.1 --port $FrontendPort --strictPort
    }
    $exitCode=$LASTEXITCODE
} catch { Write-Output $_; $exitCode=1 } finally { Pop-Location -ErrorAction SilentlyContinue }
exit $exitCode
