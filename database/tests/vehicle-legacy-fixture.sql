-- Tạo cấu trúc phương tiện cũ cùng hóa đơn liên quan trong cơ sở dữ liệu kiểm thử.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51130,'Vehicle fixture requires the runner test database.',1;
ALTER TABLE dbo.vehicles ADD active BIT NOT NULL CONSTRAINT df_test_legacy_vehicle_active DEFAULT(1) WITH VALUES;
ALTER TABLE dbo.vehicles DROP CONSTRAINT df_vehicles_owner_name,df_vehicles_brand;
ALTER TABLE dbo.vehicles DROP COLUMN owner_name,brand;
GO
INSERT dbo.apartments(code,floor,area,owner_name,phone,status,apartment_type)
VALUES(N'TEST-VEHICLE',6,55,N'Vehicle migration',N'0901234567',N'OCCUPIED',N'STANDARD');
DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
INSERT dbo.vehicles(apartment_id,type,plate,active) VALUES
(@Apartment,N'CAR',N'LEGACY-KEEP',1),(@Apartment,N'MOTORBIKE',N'LEGACY-DELETE',0);
INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
VALUES(N'Vehicle snapshot',N'PARKING',N'VEHICLE',0,N'2026-11','2026-11-25',1,N'',1,N'TEST-VEHICLE-SNAPSHOT');
INSERT dbo.invoices(fee_id,apartment_id,amount,paid_amount,status,version)
VALUES(SCOPE_IDENTITY(),@Apartment,1270000,70000,N'PARTIAL',3);
INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
VALUES(SCOPE_IDENTITY(),70000,N'CASH',N'Owner','2026-11-20T10:00:00+07:00',N'Kept unchanged',N'TEST-VEHICLE-RECEIPT',N'Collector');
