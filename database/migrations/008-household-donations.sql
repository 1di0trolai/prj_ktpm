-- Tách quyên góp sang sổ thu riêng và giữ nguyên tiền, phiếu thu, quan hệ dữ liệu khi chuyển đổi.
/* Household bill line items stay in invoices. Donations have their own ledger.
   Run with the application stopped. Re-runnable; no receipt or money is discarded. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN (N'master',N'model',N'msdb',N'tempdb')
    THROW 51000, 'Select the application database first.', 1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.payments',N'collection_id') IS NULL
        ALTER TABLE dbo.payments ADD collection_id NVARCHAR(36) NOT NULL
            CONSTRAINT df_payments_collection_id DEFAULT(N'') WITH VALUES;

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
    -- Dynamic SQL avoids binding newly added columns before ALTER TABLE executes.
    EXEC sys.sp_executesql N'
        IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N''dbo.payments'') AND name=N''idx_payment_collection'')
            CREATE INDEX idx_payment_collection ON dbo.payments(collection_id);

        IF EXISTS(SELECT 1 FROM dbo.invoices i WITH(UPDLOCK,HOLDLOCK)
                  JOIN dbo.fees f WITH(UPDLOCK,HOLDLOCK) ON f.id=i.fee_id
                  OUTER APPLY(SELECT SUM(p.amount) total FROM dbo.payments p WHERE p.invoice_id=i.id) p
                  WHERE f.type=N''CONTRIBUTION'' AND i.paid_amount<>COALESCE(p.total,0))
            THROW 51000, ''Donation conversion stopped: invoice and receipt balances differ.'', 1;

        INSERT dbo.donation_campaigns(name,description,active,created_at,legacy_fee_id)
        SELECT f.name,f.description,f.active,
               COALESCE((SELECT MIN(p.paid_at) FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id WHERE i.fee_id=f.id),
                        TODATETIMEOFFSET(CAST(f.due_date AS DATETIME2(6)),N''+07:00'')),f.id
        FROM dbo.fees f WHERE f.type=N''CONTRIBUTION''
          AND NOT EXISTS(SELECT 1 FROM dbo.donation_campaigns c WHERE c.legacy_fee_id=f.id);

        INSERT dbo.donations(campaign_id,apartment_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name,legacy_payment_id)
        SELECT c.id,i.apartment_id,p.amount,p.method,p.payer_name,p.paid_at,p.note,p.receipt_number,p.collector_name,p.id
        FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id
        JOIN dbo.fees f ON f.id=i.fee_id AND f.type=N''CONTRIBUTION''
        JOIN dbo.donation_campaigns c ON c.legacy_fee_id=f.id
        WHERE NOT EXISTS(SELECT 1 FROM dbo.donations d WHERE d.legacy_payment_id=p.id);

        IF EXISTS(SELECT 1 FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id
                  JOIN dbo.fees f ON f.id=i.fee_id AND f.type=N''CONTRIBUTION''
                  LEFT JOIN dbo.donations d ON d.legacy_payment_id=p.id
                  WHERE d.id IS NULL OR d.amount<>p.amount OR d.apartment_id<>i.apartment_id
                     OR d.receipt_number<>p.receipt_number OR d.paid_at<>p.paid_at)
            THROW 51000, ''Donation conversion could not preserve every receipt.'', 1;

        DELETE p FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id
            JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type=N''CONTRIBUTION'';
        DELETE i FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type=N''CONTRIBUTION'';
        DELETE FROM dbo.fees WHERE type=N''CONTRIBUTION'';
    ';
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;
