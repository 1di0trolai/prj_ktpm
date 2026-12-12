-- Xác nhận migration cư dân bảo toàn thông tin, trạng thái và lịch sử chuyển đến, chuyển đi.
SET NOCOUNT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51120,'Resident migration checks require the runner test database.',1;
IF (SELECT COUNT(*) FROM dbo.residents WHERE active=1)<>2
 OR NOT EXISTS(SELECT 1 FROM dbo.residents WHERE identity_number=N'LEGACY-2' AND active=0 AND status=N'TEMPORARY' AND is_householder=0)
 OR NOT EXISTS(SELECT 1 FROM dbo.residents WHERE identity_number=N'LEGACY-1' AND hometown=N'Thôn cũ, xã cũ')
 OR (SELECT COUNT(*) FROM dbo.residency_events)<>4
 OR EXISTS(SELECT 1 FROM dbo.residency_events WHERE apartment_code<>N'TEST-LEGACY' OR resident_name=N'' OR reason LIKE N'Dữ liệu demo:%')
 OR COL_LENGTH(N'dbo.residency_events',N'end_date') IS NOT NULL
 OR COL_LENGTH(N'dbo.residency_events',N'start_date') IS NOT NULL
    THROW 51121,'Resident migration did not preserve the expected legacy history and profiles.',1;
PRINT 'PASS: resident legacy migration, archive, snapshots, hometown preservation and removed notices.';
DELETE FROM dbo.residency_events;
DELETE FROM dbo.residents;
DELETE FROM dbo.apartments WHERE code=N'TEST-LEGACY';
