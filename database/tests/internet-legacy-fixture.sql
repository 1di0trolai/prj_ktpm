-- Tạo cấu trúc và đăng ký internet cũ trong cơ sở dữ liệu kiểm thử để kiểm tra migration.
/* Disposable test database only. Recreate migration 006 Internet tables with
   an open and closed legacy registration, issued invoice and partial receipt. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51130,'Internet migration fixtures require a disposable test database.',1;
IF EXISTS(SELECT 1 FROM dbo.internet_subscriptions) OR EXISTS(SELECT 1 FROM dbo.internet_plans)
    THROW 51130,'Internet fixture requires empty Internet registration tables.',1;
DROP TABLE dbo.internet_subscriptions;
DROP TABLE dbo.internet_plans;
CREATE TABLE dbo.internet_plans (
    id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_internet_plans PRIMARY KEY,
    name NVARCHAR(120) NOT NULL,
    monthly_price DECIMAL(19,0) NOT NULL,
    description NVARCHAR(500) NOT NULL,
    active BIT NOT NULL CONSTRAINT df_internet_plans_active DEFAULT(1),
    CONSTRAINT ck_internet_plans_price CHECK(monthly_price BETWEEN 1 AND 999999999999)
);
CREATE TABLE dbo.internet_subscriptions (
    id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_internet_subscriptions PRIMARY KEY,
    apartment_id BIGINT NOT NULL,
    plan_id BIGINT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NULL,
    CONSTRAINT fk_internet_subscriptions_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id),
    CONSTRAINT fk_internet_subscriptions_plan FOREIGN KEY(plan_id) REFERENCES dbo.internet_plans(id),
    CONSTRAINT ck_internet_subscriptions_dates CHECK(end_date IS NULL OR end_date>start_date)
);
CREATE INDEX idx_subscription_apartment ON dbo.internet_subscriptions(apartment_id);
CREATE INDEX idx_subscription_plan ON dbo.internet_subscriptions(plan_id);
INSERT dbo.apartments(code,floor,area,owner_name,phone,status,apartment_type)
    VALUES(N'INTERNET-LEGACY',6,55,N'Chủ hộ kiểm thử Internet',N'',N'OCCUPIED',N'STANDARD');
DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
INSERT dbo.internet_plans(name,monthly_price,description,active)
    VALUES(N'INTERNET-LEGACY',123456,N'Điều khoản đã đăng ký',1);
DECLARE @Plan BIGINT=SCOPE_IDENTITY();
INSERT dbo.internet_subscriptions(apartment_id,plan_id,start_date,end_date)
    VALUES(@Apartment,@Plan,'20261101','20261120'),(@Apartment,@Plan,'20261201',NULL);
INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
    VALUES(N'Internet kỳ cũ',N'INTERNET',N'SUBSCRIPTION',0,N'2026-12','20261225',1,N'Giữ hóa đơn cũ',1,N'INTERNET-LEGACY|2026-12');
DECLARE @Fee BIGINT=SCOPE_IDENTITY();
INSERT dbo.invoices(fee_id,apartment_id,amount,paid_amount,status,version,billing_details)
    VALUES(@Fee,@Apartment,123456,12345,N'PARTIAL',9,N'{"kind":"SUBSCRIPTION","period":"2026-12","segments":[{"note":"Giữ nguyên"}]}');
DECLARE @Invoice BIGINT=SCOPE_IDENTITY();
INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
    VALUES(@Invoice,12345,N'BANK_TRANSFER',N'Người nộp Internet','2026-12-03T10:20:30.123456+07:00',N'Không thay đổi',N'INTERNET-LEGACY-RECEIPT',N'Quản lý kiểm thử');
GO
