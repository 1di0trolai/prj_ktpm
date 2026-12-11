# Chạy kiểm thử migration, ràng buộc và API trên cơ sở dữ liệu tạm riêng rồi thu dọn tài nguyên của lần chạy.
[CmdletBinding()]
param([string]$Server='localhost', [switch]$HttpSmoke, [switch]$DemoSeed, [ValidateRange(1024,65535)][int]$Port=18080)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
$config=@{}
foreach($line in Get-Content -LiteralPath (Join-Path $projectRoot '.env') -Encoding UTF8){
    if($line.Trim() -and -not $line.Trim().StartsWith('#')){$parts=$line -split '=',2; $config[$parts[0].Trim()]=$parts[1].Trim()}
}
$login=$config['DB_USERNAME']
if($login -notmatch '^[A-Za-z][A-Za-z0-9_]{0,60}$'){throw 'Test setup requires a simple SQL login name in DB_USERNAME.'}
$sqlcmd=(Get-Command sqlcmd -ErrorAction Stop).Source
$maven=Join-Path $projectRoot '.tools\apache-maven-3.9.11\bin\mvn.cmd'
if(-not(Test-Path -LiteralPath $maven)){$maven=(Get-Command mvn.cmd -ErrorAction Stop).Source}
$testDatabase='bluemoon_test_'+[guid]::NewGuid().ToString('N')
# Preserve the configured JDBC server and options; change only the database name.
$testUrl=[regex]::Replace($config['DB_URL'],'(?i)(databaseName=)[^;]+',('${1}'+$testDatabase))
if($testUrl -eq $config['DB_URL']){throw 'DB_URL must contain databaseName.'}
$previous=@{}
$names=@('TEST_DB_URL','TEST_DB_USERNAME','TEST_DB_PASSWORD','TEST_DB_DRIVER','TEST_DDL_AUTO','SPRING_PROFILES_ACTIVE','DB_URL','DB_USERNAME','DB_PASSWORD','REGISTRATION_CODE','SMOKE_ALLOW_WRITES','SMOKE_REGISTRATION_CODE')
foreach($name in $names){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$httpProcess=$null
$created=$false
function Invoke-TestSql([string]$Sql){
    $settings='SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON; SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF; '
    ($settings+$Sql) | & $sqlcmd -S $Server -E -C -b -l 30
    if($LASTEXITCODE -ne 0){throw 'SQL Server test database operation failed.'}
}
try {
    $created=$true
    # Simulate the previous 40-unit schema with a differently named unique key.
    # All writes remain in this invocation's disposable database.
    Invoke-TestSql "CREATE DATABASE [$testDatabase] COLLATE Latin1_General_100_CI_AS_SC;"
    Invoke-TestSql "USE [$testDatabase]; CREATE TABLE dbo.bm_users (id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY, username NVARCHAR(40) NOT NULL, password_hash NVARCHAR(100) NOT NULL, full_name NVARCHAR(120) NOT NULL, email NVARCHAR(160) NOT NULL, role NVARCHAR(20) NOT NULL, CONSTRAINT uq_test_legacy_username UNIQUE(username)); INSERT INTO dbo.bm_users (username,password_hash,full_name,email,role) VALUES (N'legacy-user',N'test-only',N'Legacy',N'legacy@example.com',N'MANAGER');"
    & (Join-Path $PSScriptRoot 'apply-database.ps1') -Server $Server -Database $testDatabase
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\resident-legacy-fixture.sql')
    if($LASTEXITCODE -ne 0){throw 'Resident legacy fixture setup failed.'}
    # Apply a second time to verify idempotence without Hibernate creating tables.
    & (Join-Path $PSScriptRoot 'apply-database.ps1') -Server $Server -Database $testDatabase
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\003-resident-lifecycle.sql')
    if($LASTEXITCODE -ne 0){throw 'Resident migration rerun failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\resident-migration-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Resident legacy migration checks failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\vehicle-legacy-fixture.sql')
    if($LASTEXITCODE -ne 0){throw 'Vehicle legacy fixture setup failed.'}
    foreach($attempt in 1..2){
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\004-vehicle-register.sql')
        if($LASTEXITCODE -ne 0){throw 'Vehicle migration failed.'}
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\005-vehicle-details.sql')
        if($LASTEXITCODE -ne 0){throw 'Vehicle details migration failed.'}
    }
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\vehicle-migration-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Vehicle legacy migration checks failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\utility-legacy-fixture.sql')
    if($LASTEXITCODE -ne 0){throw 'Utility legacy fixture setup failed.'}
    foreach($attempt in 1..2){
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\006-utility-billing.sql')
        if($LASTEXITCODE -ne 0){throw 'Utility billing migration rerun failed.'}
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\009-legacy-calculation-enum.sql')
        if($LASTEXITCODE -ne 0){throw 'Legacy calculation enum migration rerun failed.'}
    }
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\utility-migration-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Utility legacy migration checks failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\internet-legacy-fixture.sql')
    if($LASTEXITCODE -ne 0){throw 'Internet legacy fixture setup failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\007-internet-prepaid.sql')
    if($LASTEXITCODE -ne 0){throw 'Internet prepaid migration failed.'}
    Invoke-TestSql "USE [$testDatabase]; UPDATE dbo.internet_plans SET name=N'INTERNET-LEGACY-EDITED',provider=N'Edited Provider',term_months=12,monthly_price=333333 WHERE name=N'INTERNET-LEGACY';"
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\007-internet-prepaid.sql')
    if($LASTEXITCODE -ne 0){throw 'Internet prepaid migration rerun failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\internet-migration-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Internet prepaid legacy migration checks failed.'}
    foreach($attempt in 1..2){
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\010-internet-cycle-price.sql')
        if($LASTEXITCODE -ne 0){throw 'Internet cycle price migration rerun failed.'}
    }
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\donation-legacy-fixture.sql')
    if($LASTEXITCODE -ne 0){throw 'Donation legacy fixture setup failed.'}
    foreach($attempt in 1..2){
        & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\migrations\008-household-donations.sql')
        if($LASTEXITCODE -ne 0){throw 'Donation migration rerun failed.'}
    }
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\donation-migration-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Donation migration checks failed.'}
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\03-verify.sql')
    if($LASTEXITCODE -ne 0){throw 'Schema verification after Internet migration failed.'}
    Invoke-TestSql "USE [$testDatabase]; IF COL_LENGTH(N'dbo.bm_users',N'username')<>432 OR NOT EXISTS(SELECT 1 FROM dbo.bm_users WHERE id=1 AND username=N'legacy-user') OR NOT EXISTS(SELECT 1 FROM sys.key_constraints WHERE parent_object_id=OBJECT_ID(N'dbo.bm_users') AND name=N'uq_test_legacy_username') OR (SELECT collation_name FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.bm_users') AND name=N'username')<>N'Latin1_General_100_CI_AS_SC' THROW 51000,'Username migration did not preserve legacy data, collation or uniqueness.',1; DELETE FROM dbo.bm_users WHERE id=1;"
    & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $projectRoot 'database\tests\constraints.sql')
    if($LASTEXITCODE -ne 0){throw 'Database constraint checks failed.'}
    Invoke-TestSql "USE [$testDatabase]; CREATE USER [$login] FOR LOGIN [$login]; ALTER ROLE [bluemoon_runtime] ADD MEMBER [$login];"
    $env:TEST_DB_URL=$testUrl
    $env:TEST_DB_USERNAME=$login
    $env:TEST_DB_PASSWORD=$config['DB_PASSWORD']
    $env:TEST_DB_DRIVER='com.microsoft.sqlserver.jdbc.SQLServerDriver'
    $env:TEST_DDL_AUTO='validate'
    $env:SPRING_PROFILES_ACTIVE='test'
    $goal=if($HttpSmoke){'package'}else{'test'}
    # Maven/JVM diagnostics may use stderr even on a successful run. Windows
    # PowerShell otherwise turns them into terminating NativeCommandErrors.
    $nativePreference=$ErrorActionPreference
    $ErrorActionPreference='Continue'
    & $maven -B -q -f (Join-Path $projectRoot 'backend\pom.xml') $goal 2>&1 | ForEach-Object { Write-Host $_ }
    $mavenExit=$LASTEXITCODE
    $ErrorActionPreference=$nativePreference
    if($mavenExit -ne 0){throw 'MSSQL integration tests failed.'}
    if($HttpSmoke){
        # Reset only this invocation's disposable DB, then provision a fixed
        # apartment fixture because the application no longer creates apartments.
        Invoke-TestSql "USE [$testDatabase]; DELETE FROM utility_readings; DELETE FROM utility_batches; DELETE FROM utility_meters; DELETE FROM utility_tariffs; DELETE FROM internet_subscriptions; DELETE FROM internet_plans; DELETE FROM auth_tokens; DELETE FROM donations; DELETE FROM donation_campaigns; DELETE FROM payments; DELETE FROM invoices; DELETE FROM fees; DELETE FROM residency_events; DELETE FROM vehicles; DELETE FROM residents; DELETE FROM apartments; DELETE FROM bm_users;"
        Invoke-TestSql "USE [$testDatabase]; INSERT dbo.apartments(code,floor,area,owner_name,phone,status,apartment_type) VALUES(N'HTTP-601',6,80.50,N'HTTP test household',N'0901234567',N'OCCUPIED',N'STANDARD');"
        $jar=Join-Path $projectRoot 'backend\target\bluemoon-api-1.0.0.jar'
        if(-not(Test-Path -LiteralPath $jar)){throw 'Build the backend package before using -HttpSmoke.'}
        $tcp=[System.Net.Sockets.TcpClient]::new()
        try {if($tcp.ConnectAsync('127.0.0.1',$Port).Wait(200) -and $tcp.Connected){throw "Port $Port is already occupied."}} catch [System.AggregateException] {} finally {$tcp.Dispose()}
        $env:SPRING_PROFILES_ACTIVE='mssql'
        $env:DB_URL=$testUrl
        $env:DB_USERNAME=$login
        $env:DB_PASSWORD=$config['DB_PASSWORD']
        $env:REGISTRATION_CODE='TEST-'+[guid]::NewGuid().ToString('N')
        $env:SMOKE_ALLOW_WRITES='1'
        $env:SMOKE_REGISTRATION_CODE=$env:REGISTRATION_CODE
        $runDir=Join-Path $projectRoot '.run'
        New-Item -ItemType Directory -Path $runDir -Force | Out-Null
        $out=Join-Path $runDir 'mssql-test-http.out.log'
        $err=Join-Path $runDir 'mssql-test-http.err.log'
        $httpProcess=Start-Process -FilePath 'java' -ArgumentList @('-jar',"`"$jar`"",'--debug=false',"--server.port=$Port") -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
        $ready=$false
        for($i=0;$i -lt 180;$i++){
            $httpProcess.Refresh()
            if($httpProcess.HasExited){throw "HTTP test server stopped. See $out and $err."}
            try {Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/api/auth/me" -TimeoutSec 1 | Out-Null} catch {if($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401){$ready=$true;break}}
            Start-Sleep -Milliseconds 250
        }
        if(-not $ready){throw 'HTTP test server did not become ready.'}
        $nativePreference=$ErrorActionPreference
        $ErrorActionPreference='Continue'
        & python -X utf8 (Join-Path $projectRoot 'scripts\smoke_api.py') "http://127.0.0.1:$Port" 2>&1 | ForEach-Object { Write-Host $_ }
        $smokeExit=$LASTEXITCODE
        $ErrorActionPreference=$nativePreference
        if($smokeExit -ne 0){throw 'HTTP smoke checks failed.'}
    }
    if($DemoSeed){
        Invoke-TestSql "USE [$testDatabase]; DELETE FROM utility_readings; DELETE FROM utility_batches; DELETE FROM utility_meters; DELETE FROM utility_tariffs; DELETE FROM internet_subscriptions; DELETE FROM internet_plans; DELETE FROM donations; DELETE FROM donation_campaigns; DELETE FROM payments; DELETE FROM invoices; DELETE FROM fees; DELETE FROM residency_events; DELETE FROM vehicles; DELETE FROM residents; DELETE FROM apartments;"
        $seedOutput=Join-Path $projectRoot '.run\demo-seed-test'
        & python -X utf8 (Join-Path $projectRoot 'database\seeds\generate_demo.py') --as-of '2026-12-04' --output-dir $seedOutput
        if($LASTEXITCODE -ne 0){throw 'Demo generator checks failed.'}
        foreach($attempt in 1..2){
            & $sqlcmd -S $Server -E -C -b -l 30 -f 65001 -d $testDatabase -i (Join-Path $seedOutput 'demo.sql')
            if($LASTEXITCODE -ne 0){throw "Demo seed failed on attempt $attempt."}
        }
        Write-Host 'Demo seed and rerun passed in the disposable database.' -ForegroundColor Green
    }
    Write-Host 'MSSQL checks passed using a separate temporary database.' -ForegroundColor Green
} finally {
    if($httpProcess){$httpProcess.Refresh();if(-not $httpProcess.HasExited){Stop-Process -Id $httpProcess.Id -Force;$httpProcess.WaitForExit()}}
    # This unique name was generated and created by this invocation, never supplied by the caller.
    if($created -and $testDatabase -match '^bluemoon_test_[a-f0-9]{32}$'){
        Invoke-TestSql "USE [master]; IF DB_ID(N'$testDatabase') IS NOT NULL BEGIN ALTER DATABASE [$testDatabase] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$testDatabase]; END;"
    }
    foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
}
