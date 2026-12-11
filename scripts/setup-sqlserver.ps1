# Thiết lập SQL Server lần đầu, tạo quyền kết nối và cấu hình bí mật trong .env cục bộ.
[CmdletBinding()]
param(
    [string]$Server='localhost',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,60}$')][string]$Database='bluemoon',
    [ValidatePattern('^[A-Za-z][A-Za-z0-9_]{0,60}$')][string]$Login='bluemoon_app',
    [string]$JdbcServer='127.0.0.1:1433'
)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$envFile=Join-Path $projectRoot '.env'
if(Test-Path -LiteralPath $envFile){Write-Host '.env already exists; configuration was kept.';return}
$sqlcmd=Get-Command sqlcmd -ErrorAction SilentlyContinue
if(-not $sqlcmd){throw 'sqlcmd is required for local setup. Use .env.example with your SQL Server credentials instead.'}
$rng=[System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $bytes=New-Object byte[] 32
    $rng.GetBytes($bytes)
    $dbPassword='Bm_9!'+[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
    $codeBytes=New-Object byte[] 12
    $rng.GetBytes($codeBytes)
    $registrationCode='BM-'+([BitConverter]::ToString($codeBytes)).Replace('-','')
} finally {$rng.Dispose()}
# Refuse to overwrite an existing installation. Database DDL comes from database/.
$check=@"
SET NOCOUNT ON;
IF DB_ID(N'$Database') IS NOT NULL OR SUSER_ID(N'$Login') IS NOT NULL
    THROW 51000, 'Database or login already exists. Configure .env explicitly; setup will not overwrite it.', 1;
"@
$previousEncoding=$OutputEncoding
try {
    $OutputEncoding=New-Object System.Text.UTF8Encoding
    $check | & $sqlcmd.Source -S $Server -E -C -b -l 10
    if($LASTEXITCODE -ne 0){throw 'Database/login already exists or SQL Server is unavailable.'}
    & (Join-Path $PSScriptRoot 'apply-database.ps1') -Server $Server -Database $Database
    # Names are validated; generated secrets contain no SQL quote characters.
    # Send secrets through stdin, never command arguments or logs.
    $sql=@"
CREATE LOGIN [$Login] WITH PASSWORD=N'$dbPassword', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF, DEFAULT_DATABASE=[$Database];
GO
USE [$Database];
CREATE USER [$Login] FOR LOGIN [$Login] WITH DEFAULT_SCHEMA=[dbo];
ALTER ROLE [bluemoon_runtime] ADD MEMBER [$Login];
GO
"@
    $sql | & $sqlcmd.Source -S $Server -E -C -b -l 10
    if($LASTEXITCODE -ne 0){throw 'SQL Server setup failed. No configuration file was written.'}
} finally {$OutputEncoding=$previousEncoding}
$content=@"
# Local SQL Server configuration. Generated for this project; do not commit.
SPRING_PROFILES_ACTIVE=mssql
DB_URL=jdbc:sqlserver://$JdbcServer;databaseName=$Database;encrypt=true;trustServerCertificate=true
DB_USERNAME=$Login
DB_PASSWORD=$dbPassword
REGISTRATION_CODE=$registrationCode
APP_PORT=3000
"@
[IO.File]::WriteAllText($envFile,$content+[Environment]::NewLine,(New-Object System.Text.UTF8Encoding($false)))
Write-Host "SQL Server database '$Database' and tables configured from database/ SQL source. No business data or application accounts were created." -ForegroundColor Green
Write-Host 'Open .env to retrieve REGISTRATION_CODE when creating your first management account.'
