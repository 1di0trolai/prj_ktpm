-- Khai báo bảng, chỉ mục, ràng buộc và vai trò truy cập của cơ sở dữ liệu BlueMoon.
/* BlueMoon schema v1 / Microsoft SQL Server 2019+
   SSMS: select bluemoon in the database selector, then execute this file (F5).
   CLI:  sqlcmd -S localhost -E -C -b -d bluemoon -i database/02-schema.sql

   This is the database source used by the application and MSSQL integration tests.
   Contains no seed data, application accounts, passwords or DROP statements.
   Re-runnable: existing tables/rows are retained. Missing named checks are added
   WITH CHECK; incompatible existing data causes rollback, never silent deletion.
   Future column changes must be delivered as explicit versioned migrations.
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

IF DB_NAME() IN (N'master', N'model', N'msdb', N'tempdb')
    THROW 51000, 'Select the bluemoon database before running 02-schema.sql.', 1;

BEGIN TRY
    BEGIN TRANSACTION;

    -- Staff accounts; residents are separate business records, not login accounts.
    IF OBJECT_ID(N'dbo.bm_users', N'U') IS NULL
    CREATE TABLE dbo.bm_users (
        id            BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_bm_users PRIMARY KEY,
        username      NVARCHAR(216) NOT NULL,
        password_hash NVARCHAR(100) NOT NULL,
        full_name     NVARCHAR(120) NOT NULL,
        email         NVARCHAR(160) NOT NULL,
        role          NVARCHAR(20) NOT NULL,
        CONSTRAINT uq_bm_users_username UNIQUE (username)
    );

    -- Only SHA-256 token hashes are stored; timestamps are UTC instants.
    IF OBJECT_ID(N'dbo.auth_tokens', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.auth_tokens (
            hash       NVARCHAR(64) NOT NULL CONSTRAINT pk_auth_tokens PRIMARY KEY,
            user_id    BIGINT NOT NULL,
            expires_at DATETIMEOFFSET(6) NOT NULL,
            CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES dbo.bm_users(id)
        );
        CREATE INDEX idx_token_user ON dbo.auth_tokens(user_id);
    END;

    IF OBJECT_ID(N'dbo.apartments', N'U') IS NULL
    CREATE TABLE dbo.apartments (
        id         BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_apartments PRIMARY KEY,
        code       NVARCHAR(30) NOT NULL,
        floor      INT NOT NULL,
        area       DECIMAL(12,2) NOT NULL,
        owner_name NVARCHAR(120) NOT NULL,
        phone      NVARCHAR(30) NOT NULL,
        status     NVARCHAR(20) NOT NULL,
        CONSTRAINT uq_apartments_code UNIQUE (code)
    );

    IF OBJECT_ID(N'dbo.residents', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.residents (
            id              BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_residents PRIMARY KEY,
            apartment_id    BIGINT NOT NULL,
            full_name       NVARCHAR(120) NOT NULL,
            date_of_birth   DATE NOT NULL,
            gender          NVARCHAR(10) NOT NULL,
            identity_number NVARCHAR(30) NULL,
            phone           NVARCHAR(30) NOT NULL,
            relationship    NVARCHAR(60) NOT NULL,
            status          NVARCHAR(20) NOT NULL,
            hometown        NVARCHAR(500) NOT NULL CONSTRAINT df_residents_hometown DEFAULT(N''),
            hometown_country_code NVARCHAR(2) NOT NULL CONSTRAINT df_residents_country DEFAULT(N''),
            hometown_province NVARCHAR(120) NOT NULL CONSTRAINT df_residents_province DEFAULT(N''),
            hometown_ward NVARCHAR(120) NOT NULL CONSTRAINT df_residents_ward DEFAULT(N''),
            hometown_detail NVARCHAR(200) NOT NULL CONSTRAINT df_residents_detail DEFAULT(N''),
            is_householder BIT NOT NULL CONSTRAINT df_residents_householder DEFAULT(0),
            active BIT NOT NULL CONSTRAINT df_residents_active DEFAULT(1),
            CONSTRAINT fk_residents_apartment FOREIGN KEY (apartment_id) REFERENCES dbo.apartments(id)
        );
        CREATE INDEX idx_resident_apartment ON dbo.residents(apartment_id);
    END;

    -- A plain UNIQUE constraint in SQL Server allows only one NULL. Use a
    -- filtered index so several residents can have no identity document yet.
    -- Accept the equivalent index created by older Hibernate-based installs.
    IF NOT EXISTS (
        SELECT 1 FROM sys.indexes i
        JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
        JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
        WHERE i.object_id=OBJECT_ID(N'dbo.residents') AND i.is_unique=1
          AND i.has_filter=1 AND i.is_disabled=0 AND c.name=N'identity_number'
          AND ic.key_ordinal=1
          AND (SELECT COUNT(*) FROM sys.index_columns k
               WHERE k.object_id=i.object_id AND k.index_id=i.index_id AND k.key_ordinal>0)=1
    )
        CREATE UNIQUE INDEX uq_residents_identity_number
            ON dbo.residents(identity_number) WHERE identity_number IS NOT NULL;

    IF OBJECT_ID(N'dbo.residency_events', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.residency_events (
            id          BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_residency_events PRIMARY KEY,
            resident_id BIGINT NOT NULL,
            type        NVARCHAR(30) NOT NULL,
            occurred_on DATE NOT NULL,
            resident_name NVARCHAR(120) NOT NULL,
            apartment_id BIGINT NOT NULL,
            apartment_code NVARCHAR(30) NOT NULL,
            reason      NVARCHAR(500) NOT NULL,
            CONSTRAINT fk_residency_events_resident FOREIGN KEY (resident_id) REFERENCES dbo.residents(id),
            CONSTRAINT fk_residency_events_apartment FOREIGN KEY (apartment_id) REFERENCES dbo.apartments(id)
        );
        CREATE INDEX idx_event_resident ON dbo.residency_events(resident_id);
    END;

    IF OBJECT_ID(N'dbo.vehicles', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.vehicles (
            id           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_vehicles PRIMARY KEY,
            apartment_id BIGINT NOT NULL,
            type         NVARCHAR(20) NOT NULL,
            plate        NVARCHAR(30) NOT NULL,
            owner_name   NVARCHAR(120) NOT NULL CONSTRAINT df_vehicles_owner_name DEFAULT (N''),
            brand        NVARCHAR(80) NOT NULL CONSTRAINT df_vehicles_brand DEFAULT (N''),
            CONSTRAINT uq_vehicles_plate UNIQUE (plate),
            CONSTRAINT fk_vehicles_apartment FOREIGN KEY (apartment_id) REFERENCES dbo.apartments(id)
        );
        CREATE INDEX idx_vehicle_apartment ON dbo.vehicles(apartment_id);
    END;

    IF OBJECT_ID(N'dbo.fees', N'U') IS NULL
    CREATE TABLE dbo.fees (
        id           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_fees PRIMARY KEY,
        name         NVARCHAR(120) NOT NULL,
        type         NVARCHAR(25) NOT NULL,
        calculation  NVARCHAR(15) NOT NULL,
        unit_price   DECIMAL(19,0) NOT NULL,
        period       NVARCHAR(7) NOT NULL,
        due_date     DATE NOT NULL,
        mandatory    BIT NOT NULL,
        description  NVARCHAR(1000) NOT NULL,
        active       BIT NOT NULL CONSTRAINT df_fees_active DEFAULT (1),
        business_key NVARCHAR(200) NOT NULL,
        CONSTRAINT uq_fees_business_key UNIQUE (business_key)
    );

    IF OBJECT_ID(N'dbo.invoices', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.invoices (
            id           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_invoices PRIMARY KEY,
            fee_id       BIGINT NOT NULL,
            apartment_id BIGINT NOT NULL,
            amount       DECIMAL(19,0) NOT NULL CONSTRAINT df_invoices_amount DEFAULT (0),
            paid_amount  DECIMAL(19,0) NOT NULL CONSTRAINT df_invoices_paid_amount DEFAULT (0),
            status       NVARCHAR(15) NOT NULL CONSTRAINT df_invoices_status DEFAULT (N'UNPAID'),
            version      BIGINT NULL CONSTRAINT df_invoices_version DEFAULT (0),
            billing_details NVARCHAR(4000) NOT NULL CONSTRAINT df_invoices_billing_details DEFAULT(N''),
            CONSTRAINT uk_invoice_fee_apartment UNIQUE (fee_id, apartment_id),
            CONSTRAINT fk_invoices_fee FOREIGN KEY (fee_id) REFERENCES dbo.fees(id),
            CONSTRAINT fk_invoices_apartment FOREIGN KEY (apartment_id) REFERENCES dbo.apartments(id)
        );
        CREATE INDEX idx_invoice_apartment ON dbo.invoices(apartment_id);
    END;

    IF OBJECT_ID(N'dbo.payments', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.payments (
            id             BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_payments PRIMARY KEY,
            invoice_id     BIGINT NOT NULL,
            amount         DECIMAL(19,0) NOT NULL,
            method         NVARCHAR(20) NOT NULL,
            payer_name     NVARCHAR(120) NOT NULL,
            paid_at        DATETIMEOFFSET(6) NOT NULL,
            note           NVARCHAR(500) NOT NULL,
            receipt_number NVARCHAR(45) NOT NULL,
            collector_name NVARCHAR(120) NOT NULL,
            collection_id NVARCHAR(36) NOT NULL CONSTRAINT df_payments_collection_id DEFAULT(N''),
            CONSTRAINT uq_payments_receipt_number UNIQUE (receipt_number),
            CONSTRAINT fk_payments_invoice FOREIGN KEY (invoice_id) REFERENCES dbo.invoices(id)
        );
        CREATE INDEX idx_payment_invoice ON dbo.payments(invoice_id);
    END;

    IF OBJECT_ID(N'dbo.donation_campaigns',N'U') IS NULL
    CREATE TABLE dbo.donation_campaigns (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_donation_campaigns PRIMARY KEY,
        name NVARCHAR(120) NOT NULL,
        description NVARCHAR(1000) NOT NULL,
        active BIT NOT NULL CONSTRAINT df_donation_campaigns_active DEFAULT(1),
        created_at DATETIMEOFFSET(6) NOT NULL,
        legacy_fee_id BIGINT NULL,
        CONSTRAINT ck_donation_campaigns_name CHECK(LEN(LTRIM(RTRIM(name)))>0)
    );
    IF OBJECT_ID(N'dbo.donations',N'U') IS NULL
    CREATE TABLE dbo.donations (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_donations PRIMARY KEY,
        campaign_id BIGINT NOT NULL,
        apartment_id BIGINT NOT NULL,
        amount DECIMAL(19,0) NOT NULL,
        method NVARCHAR(20) NOT NULL,
        payer_name NVARCHAR(120) NOT NULL,
        paid_at DATETIMEOFFSET(6) NOT NULL,
        note NVARCHAR(500) NOT NULL,
        receipt_number NVARCHAR(45) NOT NULL,
        collector_name NVARCHAR(120) NOT NULL,
        legacy_payment_id BIGINT NULL,
        CONSTRAINT uq_donations_receipt_number UNIQUE(receipt_number),
        CONSTRAINT fk_donations_campaign FOREIGN KEY(campaign_id) REFERENCES dbo.donation_campaigns(id),
        CONSTRAINT fk_donations_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id),
        CONSTRAINT ck_donations_amount CHECK(amount BETWEEN 1 AND 999999999999),
        CONSTRAINT ck_donations_method CHECK(method IN(N'CASH',N'BANK_TRANSFER'))
    );
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.donation_campaigns') AND name=N'uq_campaign_legacy_fee')
        CREATE UNIQUE INDEX uq_campaign_legacy_fee ON dbo.donation_campaigns(legacy_fee_id) WHERE legacy_fee_id IS NOT NULL;
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.donations') AND name=N'uq_donation_legacy_payment')
        CREATE UNIQUE INDEX uq_donation_legacy_payment ON dbo.donations(legacy_payment_id) WHERE legacy_payment_id IS NOT NULL;
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.donations') AND name=N'idx_donation_campaign')
        CREATE INDEX idx_donation_campaign ON dbo.donations(campaign_id);
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.donations') AND name=N'idx_donation_apartment')
        CREATE INDEX idx_donation_apartment ON dbo.donations(apartment_id);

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
        provider NVARCHAR(80) NOT NULL CONSTRAINT df_internet_plans_provider DEFAULT(N'Chưa xác định'),
        term_months INT NOT NULL CONSTRAINT df_internet_plans_term DEFAULT(1),
        monthly_price DECIMAL(19,0) NULL,
        cycle_price DECIMAL(19,0) NULL,
        description NVARCHAR(500) NOT NULL,
        active BIT NOT NULL CONSTRAINT df_internet_plans_active DEFAULT(1),
        CONSTRAINT ck_internet_plans_price CHECK(monthly_price BETWEEN 1 AND 999999999999),
        CONSTRAINT ck_internet_plans_cycle_price CHECK(cycle_price BETWEEN 1 AND 999999999999),
        CONSTRAINT ck_internet_plans_price_source CHECK(cycle_price IS NOT NULL OR monthly_price IS NOT NULL),
        CONSTRAINT ck_internet_plans_term CHECK(term_months IN(1,3,6,12)),
        CONSTRAINT ck_internet_plans_cycle_amount CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999)
    );
    IF OBJECT_ID(N'dbo.internet_subscriptions',N'U') IS NULL
    CREATE TABLE dbo.internet_subscriptions (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_internet_subscriptions PRIMARY KEY,
        apartment_id BIGINT NOT NULL,
        plan_id BIGINT NOT NULL,
        provider NVARCHAR(80) NOT NULL,
        plan_name NVARCHAR(120) NOT NULL,
        term_months INT NOT NULL,
        monthly_price DECIMAL(19,0) NULL,
        cycle_price DECIMAL(19,0) NULL,
        start_date DATE NOT NULL,
        end_date DATE NULL,
        CONSTRAINT fk_internet_subscriptions_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id),
        CONSTRAINT fk_internet_subscriptions_plan FOREIGN KEY(plan_id) REFERENCES dbo.internet_plans(id),
        CONSTRAINT ck_internet_subscriptions_dates CHECK(end_date IS NULL OR end_date>start_date),
        CONSTRAINT ck_internet_subscriptions_term CHECK(term_months IN(1,3,6,12)),
        CONSTRAINT ck_internet_subscriptions_price CHECK(monthly_price BETWEEN 1 AND 999999999999),
        CONSTRAINT ck_internet_subscriptions_cycle_price CHECK(cycle_price BETWEEN 1 AND 999999999999),
        CONSTRAINT ck_internet_subscriptions_price_source CHECK(cycle_price IS NOT NULL OR monthly_price IS NOT NULL),
        CONSTRAINT ck_internet_subscriptions_cycle_amount CHECK(monthly_price*CONVERT(DECIMAL(19,0),term_months)<=999999999999)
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

    -- Named, trusted checks also bring older Hibernate-created tables up to this baseline.
    IF OBJECT_ID(N'dbo.ck_bm_users_role', N'C') IS NULL
        ALTER TABLE dbo.bm_users WITH CHECK ADD CONSTRAINT ck_bm_users_role
            CHECK (role IN (N'ADMIN', N'MANAGER'));
    IF OBJECT_ID(N'dbo.ck_apartments_area', N'C') IS NULL
        ALTER TABLE dbo.apartments WITH CHECK ADD CONSTRAINT ck_apartments_area
            CHECK (area > 0 AND area <= 10000);
    IF OBJECT_ID(N'dbo.ck_apartments_floor', N'C') IS NULL
        ALTER TABLE dbo.apartments WITH CHECK ADD CONSTRAINT ck_apartments_floor CHECK (floor BETWEEN -5 AND 200);
    IF OBJECT_ID(N'dbo.ck_apartments_status', N'C') IS NULL
        ALTER TABLE dbo.apartments WITH CHECK ADD CONSTRAINT ck_apartments_status
            CHECK (status IN (N'OCCUPIED', N'VACANT'));
    IF OBJECT_ID(N'dbo.ck_residents_gender', N'C') IS NULL
        ALTER TABLE dbo.residents WITH CHECK ADD CONSTRAINT ck_residents_gender
            CHECK (gender IN (N'MALE', N'FEMALE', N'OTHER'));
    IF OBJECT_ID(N'dbo.ck_residents_status', N'C') IS NULL
        ALTER TABLE dbo.residents WITH CHECK ADD CONSTRAINT ck_residents_status
            CHECK (status IN (N'PERMANENT', N'TEMPORARY'));
    IF OBJECT_ID(N'dbo.ck_residency_events_type', N'C') IS NULL
        ALTER TABLE dbo.residency_events WITH CHECK ADD CONSTRAINT ck_residency_events_type
            CHECK (type IN (N'MOVE_IN', N'MOVE_OUT'));
    IF OBJECT_ID(N'dbo.ck_vehicles_type', N'C') IS NULL
        ALTER TABLE dbo.vehicles WITH CHECK ADD CONSTRAINT ck_vehicles_type CHECK (type IN (N'MOTORBIKE', N'CAR'));
    IF OBJECT_ID(N'dbo.ck_fees_type_calculation', N'C') IS NULL
        ALTER TABLE dbo.fees WITH CHECK ADD CONSTRAINT ck_fees_type_calculation CHECK (
            (type IN (N'SERVICE', N'MANAGEMENT') AND calculation=N'AREA' AND mandatory=1) OR
            (type=N'PARKING' AND calculation=N'VEHICLE' AND mandatory=1) OR
            (type IN (N'ELECTRICITY', N'WATER', N'INTERNET') AND calculation=N'MANUAL' AND mandatory=1) OR
            (type IN(N'ELECTRICITY',N'WATER') AND calculation=N'METERED' AND mandatory=1) OR
            (type=N'INTERNET' AND calculation=N'SUBSCRIPTION' AND mandatory=1) OR
            (type=N'CONTRIBUTION' AND calculation=N'FIXED' AND mandatory=0)
        );
    IF OBJECT_ID(N'dbo.ck_fees_unit_price', N'C') IS NULL
        ALTER TABLE dbo.fees WITH CHECK ADD CONSTRAINT ck_fees_unit_price CHECK (
            unit_price BETWEEN 0 AND 999999999999
            AND (type<>N'SERVICE' OR unit_price BETWEEN 2500 AND 16500)
            AND (type<>N'MANAGEMENT' OR unit_price>=7000)
        );
    IF OBJECT_ID(N'dbo.ck_fees_period', N'C') IS NULL
        ALTER TABLE dbo.fees WITH CHECK ADD CONSTRAINT ck_fees_period CHECK (
            LEN(period)=7 AND period LIKE N'[12][0-9][0-9][0-9]-[01][0-9]'
            AND LEFT(period,4) BETWEEN N'2000' AND N'2200'
            AND RIGHT(period,2) BETWEEN N'01' AND N'12'
        );
    IF OBJECT_ID(N'dbo.ck_invoices_amounts', N'C') IS NULL
        ALTER TABLE dbo.invoices WITH CHECK ADD CONSTRAINT ck_invoices_amounts CHECK (
            amount BETWEEN 0 AND 999999999999 AND paid_amount BETWEEN 0 AND 999999999999
        );
    IF OBJECT_ID(N'dbo.ck_invoices_status', N'C') IS NULL
        ALTER TABLE dbo.invoices WITH CHECK ADD CONSTRAINT ck_invoices_status CHECK (status IN (N'UNPAID', N'PARTIAL', N'PAID'));
    IF OBJECT_ID(N'dbo.ck_payments_amount', N'C') IS NULL
        ALTER TABLE dbo.payments WITH CHECK ADD CONSTRAINT ck_payments_amount CHECK (amount BETWEEN 1 AND 999999999999);
    IF OBJECT_ID(N'dbo.ck_payments_method', N'C') IS NULL
        ALTER TABLE dbo.payments WITH CHECK ADD CONSTRAINT ck_payments_method CHECK (method IN (N'CASH', N'BANK_TRANSFER'));

    -- Runtime access does not need CREATE/ALTER/DROP permissions with ddl-auto=validate.
    IF DATABASE_PRINCIPAL_ID(N'bluemoon_runtime') IS NULL
        EXEC(N'CREATE ROLE [bluemoon_runtime] AUTHORIZATION [dbo];');
    GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::dbo TO bluemoon_runtime;

    COMMIT TRANSACTION;
    PRINT N'BlueMoon schema v1 is ready. No business data or application accounts were created.';
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
