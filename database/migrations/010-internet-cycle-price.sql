-- Lưu giá trọn chu kỳ internet và bảo toàn giá cùng thông tin hóa đơn đã phát hành.
/* Exact whole-package Internet prices. Legacy monthly prices and every issued
   invoice snapshot/receipt are retained. No derived monthly average is stored.
   Stop the application before applying; safe to re-run. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.internet_plans',N'cycle_price') IS NULL
        ALTER TABLE dbo.internet_plans ADD cycle_price DECIMAL(19,0) NULL;
    IF COL_LENGTH(N'dbo.internet_subscriptions',N'cycle_price') IS NULL
        ALTER TABLE dbo.internet_subscriptions ADD cycle_price DECIMAL(19,0) NULL;
    EXEC sys.sp_executesql N'
        IF EXISTS(SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N''dbo.internet_plans'') AND name=N''monthly_price'' AND is_nullable=0)
        BEGIN
            IF OBJECT_ID(N''dbo.ck_internet_plans_price'',N''C'') IS NOT NULL
                ALTER TABLE dbo.internet_plans DROP CONSTRAINT ck_internet_plans_price;
            IF OBJECT_ID(N''dbo.ck_internet_plans_cycle_amount'',N''C'') IS NOT NULL
                ALTER TABLE dbo.internet_plans DROP CONSTRAINT ck_internet_plans_cycle_amount;
            ALTER TABLE dbo.internet_plans ALTER COLUMN monthly_price DECIMAL(19,0) NULL;
        END;
        IF EXISTS(SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N''dbo.internet_subscriptions'') AND name=N''monthly_price'' AND is_nullable=0)
        BEGIN
            IF OBJECT_ID(N''dbo.ck_internet_subscriptions_price'',N''C'') IS NOT NULL
                ALTER TABLE dbo.internet_subscriptions DROP CONSTRAINT ck_internet_subscriptions_price;
            IF OBJECT_ID(N''dbo.ck_internet_subscriptions_cycle_amount'',N''C'') IS NOT NULL
                ALTER TABLE dbo.internet_subscriptions DROP CONSTRAINT ck_internet_subscriptions_cycle_amount;
            ALTER TABLE dbo.internet_subscriptions ALTER COLUMN monthly_price DECIMAL(19,0) NULL;
        END;
        IF OBJECT_ID(N''dbo.ck_internet_plans_price'',N''C'') IS NULL
            ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_price CHECK(monthly_price BETWEEN 1 AND 999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_plans_cycle_amount'',N''C'') IS NULL
            ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_cycle_amount CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_subscriptions_price'',N''C'') IS NULL
            ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_price CHECK(monthly_price BETWEEN 1 AND 999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_subscriptions_cycle_amount'',N''C'') IS NULL
            ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_cycle_amount CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_plans_cycle_price'',N''C'') IS NULL
            ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_cycle_price CHECK(cycle_price BETWEEN 1 AND 999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_plans_price_source'',N''C'') IS NULL
            ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_price_source CHECK(cycle_price IS NOT NULL OR monthly_price IS NOT NULL);
        IF OBJECT_ID(N''dbo.ck_internet_subscriptions_cycle_price'',N''C'') IS NULL
            ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_cycle_price CHECK(cycle_price BETWEEN 1 AND 999999999999);
        IF OBJECT_ID(N''dbo.ck_internet_subscriptions_price_source'',N''C'') IS NULL
            ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_price_source CHECK(cycle_price IS NOT NULL OR monthly_price IS NOT NULL);
    ';
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
