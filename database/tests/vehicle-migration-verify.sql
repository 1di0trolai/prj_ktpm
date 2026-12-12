-- Xác nhận chuyển đổi phương tiện giữ đăng ký hiện hành và không thay lịch sử tiền đã thu.
SET NOCOUNT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51131,'Vehicle migration checks require the runner test database.',1;
IF COL_LENGTH(N'dbo.vehicles',N'active') IS NOT NULL
 OR COL_LENGTH(N'dbo.vehicles',N'owner_name')<>240 OR COL_LENGTH(N'dbo.vehicles',N'brand')<>160
 OR (SELECT COUNT(*) FROM dbo.vehicles)<>1
 OR NOT EXISTS(SELECT 1 FROM dbo.vehicles v JOIN dbo.apartments a ON a.id=v.apartment_id
               WHERE a.code=N'TEST-VEHICLE' AND v.plate=N'LEGACY-KEEP' AND v.type=N'CAR' AND v.owner_name=N'' AND v.brand=N'')
 OR NOT EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id
               WHERE f.business_key=N'TEST-VEHICLE-SNAPSHOT' AND i.amount=1270000 AND i.paid_amount=70000 AND i.status=N'PARTIAL' AND i.version=3)
 OR NOT EXISTS(SELECT 1 FROM dbo.payments WHERE receipt_number=N'TEST-VEHICLE-RECEIPT' AND amount=70000
               AND payer_name=N'Owner' AND collector_name=N'Collector' AND note=N'Kept unchanged')
    THROW 51132,'Vehicle migration did not preserve current vehicles and financial snapshots.',1;
PRINT 'PASS: inactive vehicles removed, status column removed, rerun safe, financial snapshots preserved.';
DELETE FROM dbo.payments WHERE receipt_number=N'TEST-VEHICLE-RECEIPT';
DELETE FROM dbo.invoices WHERE fee_id=(SELECT id FROM dbo.fees WHERE business_key=N'TEST-VEHICLE-SNAPSHOT');
DELETE FROM dbo.fees WHERE business_key=N'TEST-VEHICLE-SNAPSHOT';
DELETE FROM dbo.vehicles WHERE plate=N'LEGACY-KEEP';
DELETE FROM dbo.apartments WHERE code=N'TEST-VEHICLE';
