-- Bổ sung hợp đồng internet trả trước theo chu kỳ và chốt thông tin gói đã đăng ký.
/* Third-party Internet packages: fixed 30-day months and prepaid whole terms.
   Existing invoice/receipt amounts and billing_details remain unchanged.
   Existing subscriptions receive a one-time snapshot of their existing plan;
   subsequent migration runs never replace snapshots after a plan is edited.
   No provider prices, demo records or financial obligations are created here. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.internet_plans',N'provider') IS NULL
        ALTER TABLE dbo.internet_plans ADD provider NVARCHAR(80) NOT NULL
            CONSTRAINT df_internet_plans_provider DEFAULT(N'Chưa xác định') WITH VALUES;
    IF COL_LENGTH(N'dbo.internet_plans',N'term_months') IS NULL
        ALTER TABLE dbo.internet_plans ADD term_months INT NOT NULL
            CONSTRAINT df_internet_plans_term DEFAULT(1) WITH VALUES;

    -- Dynamic batches allow newly added columns to be used on a v6 database.
    IF COL_LENGTH(N'dbo.internet_subscriptions',N'provider') IS NULL
    BEGIN
        ALTER TABLE dbo.internet_subscriptions ADD provider NVARCHAR(80) NULL;
        EXEC(N'UPDATE s SET provider=p.provider FROM dbo.internet_subscriptions s
            JOIN dbo.internet_plans p ON p.id=s.plan_id;
            ALTER TABLE dbo.internet_subscriptions ALTER COLUMN provider NVARCHAR(80) NOT NULL;');
    END;
    IF COL_LENGTH(N'dbo.internet_subscriptions',N'plan_name') IS NULL
    BEGIN
        ALTER TABLE dbo.internet_subscriptions ADD plan_name NVARCHAR(120) NULL;
        EXEC(N'UPDATE s SET plan_name=p.name FROM dbo.internet_subscriptions s
            JOIN dbo.internet_plans p ON p.id=s.plan_id;
            ALTER TABLE dbo.internet_subscriptions ALTER COLUMN plan_name NVARCHAR(120) NOT NULL;');
    END;
    IF COL_LENGTH(N'dbo.internet_subscriptions',N'term_months') IS NULL
    BEGIN
        ALTER TABLE dbo.internet_subscriptions ADD term_months INT NULL;
        EXEC(N'UPDATE s SET term_months=p.term_months FROM dbo.internet_subscriptions s
            JOIN dbo.internet_plans p ON p.id=s.plan_id;
            ALTER TABLE dbo.internet_subscriptions ALTER COLUMN term_months INT NOT NULL;');
    END;
    IF COL_LENGTH(N'dbo.internet_subscriptions',N'monthly_price') IS NULL
    BEGIN
        ALTER TABLE dbo.internet_subscriptions ADD monthly_price DECIMAL(19,0) NULL;
        EXEC(N'UPDATE s SET monthly_price=p.monthly_price FROM dbo.internet_subscriptions s
            JOIN dbo.internet_plans p ON p.id=s.plan_id;
            ALTER TABLE dbo.internet_subscriptions ALTER COLUMN monthly_price DECIMAL(19,0) NOT NULL;');
    END;
    IF OBJECT_ID(N'dbo.ck_internet_plans_term',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_term
            CHECK(term_months IN(1,3,6,12));');
    IF OBJECT_ID(N'dbo.ck_internet_plans_cycle_amount',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.internet_plans WITH CHECK ADD CONSTRAINT ck_internet_plans_cycle_amount
            CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999);');
    IF OBJECT_ID(N'dbo.ck_internet_subscriptions_term',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_term
            CHECK(term_months IN(1,3,6,12));');
    IF OBJECT_ID(N'dbo.ck_internet_subscriptions_price',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_price
            CHECK(monthly_price BETWEEN 1 AND 999999999999);');
    IF OBJECT_ID(N'dbo.ck_internet_subscriptions_cycle_amount',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.internet_subscriptions WITH CHECK ADD CONSTRAINT ck_internet_subscriptions_cycle_amount
            CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999);');
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
