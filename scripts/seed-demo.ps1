# Sinh và nạp dữ liệu khởi tạo tòa nhà từ bộ sinh có ngày chốt và hạt giống xác định.
[CmdletBinding()]
param(
    [string]$Server='localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,60}$')][string]$Database='bluemoon',
    [ValidatePattern('^\d{4}-\d{2}-\d{2}$')][string]$AsOf=(Get-Date -Format 'yyyy-MM-dd'),
    [int]$RandomSeed=1082026
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
& (Join-Path $PSScriptRoot 'apply-database.ps1') -Server $Server -Database $Database
$output=Join-Path $projectRoot '.run\demo-seed'
$generator=Join-Path $projectRoot 'database\seeds\generate_demo.py'
& python -X utf8 $generator --as-of $AsOf --random-seed $RandomSeed --output-dir $output
if($LASTEXITCODE -ne 0){throw 'Demo generation failed.'}
& sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $Database -i (Join-Path $output 'demo.sql')
if($LASTEXITCODE -ne 0){throw 'Demo seed failed; the SQL transaction was rolled back.'}
Write-Host 'Demo data is ready. Refresh BlueMoon to view the financial report.' -ForegroundColor Green
