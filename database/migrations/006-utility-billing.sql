-- Bổ sung biểu giá, công tơ, kỳ ghi số và đăng ký internet, giữ nguyên hóa đơn đã phát hành.
/* Bulk meter billing and building Internet subscriptions.
   Existing fees, invoices, receipts and financial amounts are never rewritten.
   Legacy MANUAL utility invoices remain readable. No tariff or demo price is
   installed here: management must configure the applicable tariff explicitly. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.invoices',N'billing_details') IS NULL
        ALTER TABLE dbo.invoices ADD billing_details NVARCHAR(4000) NOT NULL
            CONSTRAINT df_invoices_billing_details DEFAULT(N'') WITH VALUES;

    IF OBJECT_ID(N'dbo.utility_tariffs',N'U') IS NULL
    CREATE TABLE dbo.utility_tariffs (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_utility_tariffs PRIMARY KEY,
        type NVARCHAR(25) NOT NULL,
        name NVARCHAR(120) NOT NULL,
        effective_from DATE NOT NULL,
        tiers_json NVARCHAR(4000) NOT NULL,
        vat_percent DECIMAL(5,2) NOT NULL,
        other_fee_percent DECIMAL(5,2) NOT NULL,
        CONSTRAINT ck_utility_tariffs_type CHECK(type IN(N'ELECTRICITY',N'WATER')),
        CONSTRAINT ck_utility_tariffs_percent CHECK(vat_percent BETWEEN 0 AND 100 AND other_fee_percent BETWEEN 0 AND 100),
        CONSTRAINT ck_utility_tariffs_json CHECK(ISJSON(tiers_json)=1)
    );
    IF OBJECT_ID(N'dbo.utility_meters',N'U') IS NULL
    CREATE TABLE dbo.utility_meters (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_utility_meters PRIMARY KEY,
        apartment_id BIGINT NOT NULL,
        type NVARCHAR(25) NOT NULL,
        serial NVARCHAR(60) NOT NULL,
        initial_reading DECIMAL(18,3) NOT NULL,
        installed_on DATE NOT NULL,
        retired_on DATE NULL,
        CONSTRAINT uq_utility_meters_serial UNIQUE(serial),
        CONSTRAINT fk_utility_meters_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id),
        CONSTRAINT ck_utility_meters_type CHECK(type IN(N'ELECTRICITY',N'WATER')),
        CONSTRAINT ck_utility_meters_reading CHECK(initial_reading>=0),
        CONSTRAINT ck_utility_meters_dates CHECK(retired_on IS NULL OR retired_on>installed_on)
    );
    IF OBJECT_ID(N'dbo.utility_batches',N'U') IS NULL
    CREATE TABLE dbo.utility_batches (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_utility_batches PRIMARY KEY,
        type NVARCHAR(25) NOT NULL,
        period NVARCHAR(7) NOT NULL,
        tariff_id BIGINT NOT NULL,
        due_date DATE NOT NULL,
        status NVARCHAR(15) NOT NULL,
        fee_id BIGINT NULL,
        created_by BIGINT NOT NULL,
        created_at DATETIMEOFFSET(6) NOT NULL,
        published_at DATETIMEOFFSET(6) NULL,
        version BIGINT NULL CONSTRAINT df_utility_batches_version DEFAULT(0),
        CONSTRAINT uq_utility_batches_type_period UNIQUE(type,period),
        CONSTRAINT fk_utility_batches_tariff FOREIGN KEY(tariff_id) REFERENCES dbo.utility_tariffs(id),
        CONSTRAINT fk_utility_batches_fee FOREIGN KEY(fee_id) REFERENCES dbo.fees(id),
        CONSTRAINT fk_utility_batches_creator FOREIGN KEY(created_by) REFERENCES dbo.bm_users(id),
        CONSTRAINT ck_utility_batches_type CHECK(type IN(N'ELECTRICITY',N'WATER')),
        CONSTRAINT ck_utility_batches_status CHECK(status IN(N'DRAFT',N'PUBLISHED')),
        CONSTRAINT ck_utility_batches_period CHECK(LEN(period)=7 AND period LIKE N'[12][0-9][0-9][0-9]-[01][0-9]' AND LEFT(period,4) BETWEEN N'2000' AND N'2200' AND RIGHT(period,2) BETWEEN N'01' AND N'12')
    );
    IF OBJECT_ID(N'dbo.utility_readings',N'U') IS NULL
    CREATE TABLE dbo.utility_readings (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_utility_readings PRIMARY KEY,
        batch_id BIGINT NOT NULL,
        meter_id BIGINT NOT NULL,
        previous_value DECIMAL(18,3) NOT NULL,
        current_value DECIMAL(18,3) NULL,
        CONSTRAINT uq_utility_readings_batch_meter UNIQUE(batch_id,meter_id),
        CONSTRAINT fk_utility_readings_batch FOREIGN KEY(batch_id) REFERENCES dbo.utility_batches(id),
        CONSTRAINT fk_utility_readings_meter FOREIGN KEY(meter_id) REFERENCES dbo.utility_meters(id),
        CONSTRAINT ck_utility_readings_values CHECK(previous_value>=0 AND (current_value IS NULL OR current_value>=previous_value))
    );
    IF OBJECT_ID(N'dbo.internet_plans',N'U') IS NULL
    CREATE TABLE dbo.internet_plans (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_internet_plans PRIMARY KEY,
        name NVARCHAR(120) NOT NULL,
        monthly_price DECIMAL(19,0) NOT NULL,
        description NVARCHAR(500) NOT NULL,
        active BIT NOT NULL CONSTRAINT df_internet_plans_active DEFAULT(1),
        CONSTRAINT ck_internet_plans_price CHECK(monthly_price BETWEEN 1 AND 999999999999)
    );
    IF OBJECT_ID(N'dbo.internet_subscriptions',N'U') IS NULL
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
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.utility_tariffs') AND name=N'idx_tariff_type_effective')
        CREATE INDEX idx_tariff_type_effective ON dbo.utility_tariffs(type,effective_from);
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.utility_meters') AND name=N'idx_meter_apartment')
        CREATE INDEX idx_meter_apartment ON dbo.utility_meters(apartment_id,type);
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.utility_readings') AND name=N'idx_reading_meter')
        CREATE INDEX idx_reading_meter ON dbo.utility_readings(meter_id);
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.internet_subscriptions') AND name=N'idx_subscription_apartment')
        CREATE INDEX idx_subscription_apartment ON dbo.internet_subscriptions(apartment_id);
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.internet_subscriptions') AND name=N'idx_subscription_plan')
        CREATE INDEX idx_subscription_plan ON dbo.internet_subscriptions(plan_id);

    -- Replace only this named domain constraint; all old MANUAL rows stay valid.
    IF OBJECT_ID(N'dbo.ck_fees_type_calculation',N'C') IS NOT NULL
        ALTER TABLE dbo.fees DROP CONSTRAINT ck_fees_type_calculation;
    ALTER TABLE dbo.fees WITH CHECK ADD CONSTRAINT ck_fees_type_calculation CHECK(
        (type IN(N'SERVICE',N'MANAGEMENT') AND calculation=N'AREA' AND mandatory=1) OR
        (type=N'PARKING' AND calculation=N'VEHICLE' AND mandatory=1) OR
        (type IN(N'ELECTRICITY',N'WATER',N'INTERNET') AND calculation=N'MANUAL' AND mandatory=1) OR
        (type IN(N'ELECTRICITY',N'WATER') AND calculation=N'METERED' AND mandatory=1) OR
        (type=N'INTERNET' AND calculation=N'SUBSCRIPTION' AND mandatory=1) OR
        (type=N'CONTRIBUTION' AND calculation=N'FIXED' AND mandatory=0)
    );
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
