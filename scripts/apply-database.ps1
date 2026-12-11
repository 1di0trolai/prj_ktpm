# Tạo cơ sở dữ liệu nếu thiếu, áp dụng schema và các migration theo thứ tự, rồi kiểm tra cấu trúc.
[CmdletBinding()]
param(
    [string]$Server='localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,60}$')][string]$Database='bluemoon'
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$sqlcmd=(Get-Command sqlcmd -ErrorAction Stop).Source
$previousEncoding=$OutputEncoding
try {
    $OutputEncoding=New-Object System.Text.UTF8Encoding
    # The reviewed create script has one default database name; substitute only
    # that identifier for a caller-specified, validated database name.
    $create=Get-Content -LiteralPath (Join-Path $projectRoot 'database\01-create-database.sql') -Raw -Encoding UTF8
    $create=[regex]::Replace($create,'\bbluemoon\b',$Database)
    $create | & $sqlcmd -S $Server -E -C -b -l 30
    if($LASTEXITCODE -ne 0){throw 'Database creation failed.'}
    $databaseRoot=Join-Path $projectRoot 'database'
    $files=@(Join-Path $databaseRoot '02-schema.sql')
    $files+=@(Get-ChildItem -LiteralPath (Join-Path $databaseRoot 'migrations') -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty FullName)
    $files+=Join-Path $databaseRoot '03-verify.sql'
    foreach($path in $files){
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $Database -i $path
        if($LASTEXITCODE -ne 0){throw "Database script failed: $path"}
    }
} finally {$OutputEncoding=$previousEncoding}
