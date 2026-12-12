-- Tạo dữ liệu hóa đơn điện, nước cũ trong cơ sở dữ liệu kiểm thử để kiểm tra migration thu phí.
/* Disposable test database only. Recreate the v5 utility billing shape so the
   migration is tested against an actual legacy invoice and receipt. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51120,'Utility migration fixtures require a disposable test database.',1;
IF EXISTS(SELECT 1 FROM dbo.utility_readings) OR EXISTS(SELECT 1 FROM dbo.utility_batches)
 OR EXISTS(SELECT 1 FROM dbo.utility_meters) OR EXISTS(SELECT 1 FROM dbo.utility_tariffs)
 OR EXISTS(SELECT 1 FROM dbo.internet_subscriptions) OR EXISTS(SELECT 1 FROM dbo.internet_plans)
    THROW 51120,'Utility fixture requires empty operational billing tables.',1;
DROP TABLE dbo.utility_readings;
DROP TABLE dbo.utility_batches;
DROP TABLE dbo.utility_meters;
DROP TABLE dbo.utility_tariffs;
DROP TABLE dbo.internet_subscriptions;
DROP TABLE dbo.internet_plans;
DECLARE @Default SYSNAME=(SELECT d.name FROM sys.default_constraints d JOIN sys.columns c
 ON c.object_id=d.parent_object_id AND c.column_id=d.parent_column_id
 WHERE d.parent_object_id=OBJECT_ID(N'dbo.invoices') AND c.name=N'billing_details');
IF @Default IS NOT NULL
BEGIN
    DECLARE @DropDefault NVARCHAR(300)=N'ALTER TABLE dbo.invoices DROP CONSTRAINT '+QUOTENAME(@Default);
    EXEC sys.sp_executesql @DropDefault;
END;
ALTER TABLE dbo.invoices DROP COLUMN billing_details;
ALTER TABLE dbo.fees DROP CONSTRAINT ck_fees_type_calculation;
ALTER TABLE dbo.fees WITH CHECK ADD CONSTRAINT ck_fees_type_calculation CHECK(
 (type IN(N'SERVICE',N'MANAGEMENT') AND calculation=N'AREA' AND mandatory=1) OR
 (type=N'PARKING' AND calculation=N'VEHICLE' AND mandatory=1) OR
 (type IN(N'ELECTRICITY',N'WATER',N'INTERNET') AND calculation=N'MANUAL' AND mandatory=1) OR
 (type=N'CONTRIBUTION' AND calculation=N'FIXED' AND mandatory=0));
-- Hibernate also generated this additional enum-only CHECK in older installs.
ALTER TABLE dbo.fees ADD CHECK(calculation='MANUAL' OR calculation='VEHICLE' OR calculation='FIXED' OR calculation='AREA');
INSERT dbo.apartments(code,floor,area,owner_name,phone,status,apartment_type)
 VALUES(N'UTILITY-LEGACY',6,55,N'Chủ hộ kiểm thử',N'',N'OCCUPIED',N'STANDARD');
DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
 VALUES(N'Điện kỳ cũ',N'ELECTRICITY',N'MANUAL',0,N'2026-12','20261225',1,N'Thông tin cũ cần giữ',1,N'UTILITY-LEGACY|2026-12');
DECLARE @Fee BIGINT=SCOPE_IDENTITY();
INSERT dbo.invoices(fee_id,apartment_id,amount,paid_amount,status,version)
 VALUES(@Fee,@Apartment,987654,123456,N'PARTIAL',4);
DECLARE @Invoice BIGINT=SCOPE_IDENTITY();
INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
 VALUES(@Invoice,123456,N'BANK_TRANSFER',N'Người nộp kiểm thử','2026-12-03T10:20:30.123456+07:00',N'Ghi chú cũ',N'UTILITY-LEGACY-RECEIPT',N'Quản lý kiểm thử');
GO
