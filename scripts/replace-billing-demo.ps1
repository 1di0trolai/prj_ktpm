# Sinh hoặc áp dụng giao dịch thay thế dữ liệu thu phí cũ có kiểm tra nhận diện và bảo toàn lịch sử liên quan.
[CmdletBinding()]
param(
    [string]$Server='localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,60}$')][string]$Database='bluemoon',
    [Parameter(Mandatory=$true)][ValidatePattern('^\d{4}-\d{2}-\d{2}$')][string]$AsOf,
    [int]$RandomSeed=1082026,
    [switch]$GenerateOnly
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$output=Join-Path $projectRoot '.run\demo-seed\replace-billing.sql'
$generator=Join-Path $projectRoot 'database\seeds\replace_billing_demo.py'
& python -X utf8 $generator --as-of $AsOf --random-seed $RandomSeed --output $output
if($LASTEXITCODE -ne 0){throw 'Replacement generation failed; the database was not changed.'}
if($GenerateOnly){
    Write-Host "Generated $output. No database was changed."
    return
}
# Run with the application stopped, after applying schema/migrations including
# 008-household-donations.sql. This command deliberately does not seed
# the building or initialize unrelated records before the guarded transaction.
& sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $Database -i $output
if($LASTEXITCODE -ne 0){throw 'Utility demo replacement failed; its transaction was rolled back.'}
Write-Host 'Utility demo replacement verified; other records and Internet plan IDs were preserved.' -ForegroundColor Green
