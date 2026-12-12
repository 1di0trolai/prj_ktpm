-- Kiểm tra chỉ đọc tính đầy đủ của schema, kiểu dữ liệu và ràng buộc nghiệp vụ.
/* Read-only verification of BlueMoon schema v1.
   SSMS: select bluemoon, then run (F5).
   CLI: sqlcmd -S localhost -E -C -b -d bluemoon -i database/03-verify.sql
   INSERT statements below affect table variables/temp tables only, never application data.
*/
SET NOCOUNT ON;
IF COL_LENGTH(N'dbo.vehicles',N'active') IS NOT NULL
    THROW 51008, 'Schema verification failed: obsolete vehicle status column.', 1;
IF DB_NAME() IN (N'master', N'model', N'msdb', N'tempdb')
    THROW 51000, 'Select the bluemoon database before running verification.', 1;

DECLARE @Columns TABLE (
    table_name SYSNAME, column_name SYSNAME, type_name SYSNAME, max_length SMALLINT,
    numeric_precision TINYINT, numeric_scale TINYINT, nullable BIT, identity_column BIT
);
INSERT INTO @Columns VALUES
(N'bm_users',N'id',N'bigint',8,19,0,0,1),
(N'bm_users',N'username',N'nvarchar',432,0,0,0,0),
(N'bm_users',N'password_hash',N'nvarchar',200,0,0,0,0),
(N'bm_users',N'full_name',N'nvarchar',240,0,0,0,0),
(N'bm_users',N'email',N'nvarchar',320,0,0,0,0),
(N'bm_users',N'role',N'nvarchar',40,0,0,0,0),
(N'auth_tokens',N'hash',N'nvarchar',128,0,0,0,0),
(N'auth_tokens',N'user_id',N'bigint',8,19,0,0,0),
(N'auth_tokens',N'expires_at',N'datetimeoffset',10,33,6,0,0),
(N'apartments',N'id',N'bigint',8,19,0,0,1),
(N'apartments',N'code',N'nvarchar',60,0,0,0,0),
(N'apartments',N'floor',N'int',4,10,0,0,0),
(N'apartments',N'apartment_type',N'nvarchar',40,0,0,0,0),
(N'apartments',N'area',N'decimal',9,12,2,0,0),
(N'apartments',N'owner_name',N'nvarchar',240,0,0,0,0),
(N'apartments',N'phone',N'nvarchar',60,0,0,0,0),
(N'apartments',N'status',N'nvarchar',40,0,0,0,0),
(N'residents',N'id',N'bigint',8,19,0,0,1),
(N'residents',N'apartment_id',N'bigint',8,19,0,0,0),
(N'residents',N'full_name',N'nvarchar',240,0,0,0,0),
(N'residents',N'date_of_birth',N'date',3,10,0,0,0),
(N'residents',N'gender',N'nvarchar',20,0,0,0,0),
(N'residents',N'identity_number',N'nvarchar',60,0,0,1,0),
(N'residents',N'phone',N'nvarchar',60,0,0,0,0),
(N'residents',N'relationship',N'nvarchar',120,0,0,0,0),
(N'residents',N'hometown',N'nvarchar',1000,0,0,0,0),
(N'residents',N'hometown_country_code',N'nvarchar',4,0,0,0,0),
(N'residents',N'hometown_province',N'nvarchar',240,0,0,0,0),
(N'residents',N'hometown_ward',N'nvarchar',240,0,0,0,0),
(N'residents',N'hometown_detail',N'nvarchar',400,0,0,0,0),
(N'residents',N'active',N'bit',1,1,0,0,0),
(N'residents',N'is_householder',N'bit',1,1,0,0,0),
(N'residents',N'status',N'nvarchar',40,0,0,0,0),
(N'residency_events',N'id',N'bigint',8,19,0,0,1),
(N'residency_events',N'resident_id',N'bigint',8,19,0,0,0),
(N'residency_events',N'type',N'nvarchar',60,0,0,0,0),
(N'residency_events',N'occurred_on',N'date',3,10,0,0,0),
(N'residency_events',N'resident_name',N'nvarchar',240,0,0,0,0),
(N'residency_events',N'apartment_id',N'bigint',8,19,0,0,0),
(N'residency_events',N'apartment_code',N'nvarchar',60,0,0,0,0),
(N'residency_events',N'reason',N'nvarchar',1000,0,0,0,0),
(N'vehicles',N'id',N'bigint',8,19,0,0,1),
(N'vehicles',N'apartment_id',N'bigint',8,19,0,0,0),
(N'vehicles',N'type',N'nvarchar',40,0,0,0,0),
(N'vehicles',N'plate',N'nvarchar',60,0,0,0,0),
(N'vehicles',N'owner_name',N'nvarchar',240,0,0,0,0),
(N'vehicles',N'brand',N'nvarchar',160,0,0,0,0),
(N'fees',N'id',N'bigint',8,19,0,0,1),
(N'fees',N'name',N'nvarchar',240,0,0,0,0),
(N'fees',N'type',N'nvarchar',50,0,0,0,0),
(N'fees',N'calculation',N'nvarchar',30,0,0,0,0),
(N'fees',N'unit_price',N'decimal',9,19,0,0,0),
(N'fees',N'period',N'nvarchar',14,0,0,0,0),
(N'fees',N'due_date',N'date',3,10,0,0,0),
(N'fees',N'mandatory',N'bit',1,1,0,0,0),
(N'fees',N'description',N'nvarchar',2000,0,0,0,0),
(N'fees',N'active',N'bit',1,1,0,0,0),
(N'fees',N'business_key',N'nvarchar',400,0,0,0,0),
(N'invoices',N'id',N'bigint',8,19,0,0,1),
(N'invoices',N'fee_id',N'bigint',8,19,0,0,0),
(N'invoices',N'apartment_id',N'bigint',8,19,0,0,0),
(N'invoices',N'amount',N'decimal',9,19,0,0,0),
(N'invoices',N'paid_amount',N'decimal',9,19,0,0,0),
(N'invoices',N'status',N'nvarchar',30,0,0,0,0),
(N'invoices',N'version',N'bigint',8,19,0,1,0),
(N'invoices',N'billing_details',N'nvarchar',8000,0,0,0,0),
(N'utility_tariffs',N'id',N'bigint',8,19,0,0,1),
(N'utility_tariffs',N'type',N'nvarchar',50,0,0,0,0),
(N'utility_tariffs',N'name',N'nvarchar',240,0,0,0,0),
(N'utility_tariffs',N'effective_from',N'date',3,10,0,0,0),
(N'utility_tariffs',N'tiers_json',N'nvarchar',8000,0,0,0,0),
(N'utility_tariffs',N'vat_percent',N'decimal',5,5,2,0,0),
(N'utility_tariffs',N'other_fee_percent',N'decimal',5,5,2,0,0),
(N'utility_meters',N'id',N'bigint',8,19,0,0,1),
(N'utility_meters',N'apartment_id',N'bigint',8,19,0,0,0),
(N'utility_meters',N'type',N'nvarchar',50,0,0,0,0),
(N'utility_meters',N'serial',N'nvarchar',120,0,0,0,0),
(N'utility_meters',N'initial_reading',N'decimal',9,18,3,0,0),
(N'utility_meters',N'installed_on',N'date',3,10,0,0,0),
(N'utility_meters',N'retired_on',N'date',3,10,0,1,0),
(N'utility_batches',N'id',N'bigint',8,19,0,0,1),
(N'utility_batches',N'type',N'nvarchar',50,0,0,0,0),
(N'utility_batches',N'period',N'nvarchar',14,0,0,0,0),
(N'utility_batches',N'tariff_id',N'bigint',8,19,0,0,0),
(N'utility_batches',N'due_date',N'date',3,10,0,0,0),
(N'utility_batches',N'status',N'nvarchar',30,0,0,0,0),
(N'utility_batches',N'fee_id',N'bigint',8,19,0,1,0),
(N'utility_batches',N'created_by',N'bigint',8,19,0,0,0),
(N'utility_batches',N'created_at',N'datetimeoffset',10,33,6,0,0),
(N'utility_batches',N'published_at',N'datetimeoffset',10,33,6,1,0),
(N'utility_batches',N'version',N'bigint',8,19,0,1,0),
(N'utility_readings',N'id',N'bigint',8,19,0,0,1),
(N'utility_readings',N'batch_id',N'bigint',8,19,0,0,0),
(N'utility_readings',N'meter_id',N'bigint',8,19,0,0,0),
(N'utility_readings',N'previous_value',N'decimal',9,18,3,0,0),
(N'utility_readings',N'current_value',N'decimal',9,18,3,1,0),
(N'internet_plans',N'id',N'bigint',8,19,0,0,1),
(N'internet_plans',N'name',N'nvarchar',240,0,0,0,0),
(N'internet_plans',N'provider',N'nvarchar',160,0,0,0,0),
(N'internet_plans',N'term_months',N'int',4,10,0,0,0),
(N'internet_plans',N'monthly_price',N'decimal',9,19,0,1,0),
(N'internet_plans',N'cycle_price',N'decimal',9,19,0,1,0),
(N'internet_plans',N'description',N'nvarchar',1000,0,0,0,0),
(N'internet_plans',N'active',N'bit',1,1,0,0,0),
(N'internet_subscriptions',N'id',N'bigint',8,19,0,0,1),
(N'internet_subscriptions',N'apartment_id',N'bigint',8,19,0,0,0),
(N'internet_subscriptions',N'plan_id',N'bigint',8,19,0,0,0),
(N'internet_subscriptions',N'provider',N'nvarchar',160,0,0,0,0),
(N'internet_subscriptions',N'plan_name',N'nvarchar',240,0,0,0,0),
(N'internet_subscriptions',N'term_months',N'int',4,10,0,0,0),
(N'internet_subscriptions',N'monthly_price',N'decimal',9,19,0,1,0),
(N'internet_subscriptions',N'cycle_price',N'decimal',9,19,0,1,0),
(N'internet_subscriptions',N'start_date',N'date',3,10,0,0,0),
(N'internet_subscriptions',N'end_date',N'date',3,10,0,1,0),
(N'payments',N'id',N'bigint',8,19,0,0,1),
(N'payments',N'invoice_id',N'bigint',8,19,0,0,0),
(N'payments',N'amount',N'decimal',9,19,0,0,0),
(N'payments',N'method',N'nvarchar',40,0,0,0,0),
(N'payments',N'payer_name',N'nvarchar',240,0,0,0,0),
(N'payments',N'paid_at',N'datetimeoffset',10,33,6,0,0),
(N'payments',N'note',N'nvarchar',1000,0,0,0,0),
(N'payments',N'receipt_number',N'nvarchar',90,0,0,0,0),
(N'payments',N'collector_name',N'nvarchar',240,0,0,0,0),
(N'payments',N'collection_id',N'nvarchar',72,0,0,0,0),
(N'donation_campaigns',N'id',N'bigint',8,19,0,0,1),
(N'donation_campaigns',N'name',N'nvarchar',240,0,0,0,0),
(N'donation_campaigns',N'description',N'nvarchar',2000,0,0,0,0),
(N'donation_campaigns',N'active',N'bit',1,1,0,0,0),
(N'donation_campaigns',N'created_at',N'datetimeoffset',10,33,6,0,0),
(N'donation_campaigns',N'legacy_fee_id',N'bigint',8,19,0,1,0),
(N'donations',N'id',N'bigint',8,19,0,0,1),
(N'donations',N'campaign_id',N'bigint',8,19,0,0,0),
(N'donations',N'apartment_id',N'bigint',8,19,0,0,0),
(N'donations',N'amount',N'decimal',9,19,0,0,0),
(N'donations',N'method',N'nvarchar',40,0,0,0,0),
(N'donations',N'payer_name',N'nvarchar',240,0,0,0,0),
(N'donations',N'paid_at',N'datetimeoffset',10,33,6,0,0),
(N'donations',N'note',N'nvarchar',1000,0,0,0,0),
(N'donations',N'receipt_number',N'nvarchar',90,0,0,0,0),
(N'donations',N'collector_name',N'nvarchar',240,0,0,0,0),
(N'donations',N'legacy_payment_id',N'bigint',8,19,0,1,0);

SELECT e.table_name, e.column_name, e.type_name AS expected_type, t.name AS actual_type
INTO #ColumnErrors
FROM @Columns e
LEFT JOIN sys.tables tbl ON tbl.schema_id=SCHEMA_ID(N'dbo') AND tbl.name=e.table_name
LEFT JOIN sys.columns c ON c.object_id=tbl.object_id AND c.name=e.column_name
LEFT JOIN sys.types t ON t.user_type_id=c.user_type_id
WHERE c.column_id IS NULL
   OR (t.name<>e.type_name AND NOT(e.type_name=N'decimal' AND t.name=N'numeric'))
   OR c.max_length<>e.max_length OR c.precision<>e.numeric_precision OR c.scale<>e.numeric_scale
   OR c.is_nullable<>e.nullable OR c.is_identity<>e.identity_column;
IF EXISTS(SELECT 1 FROM #ColumnErrors)
BEGIN
    SELECT * FROM #ColumnErrors;
    DROP TABLE #ColumnErrors;
    THROW 51001, 'Schema verification failed: missing or incompatible columns.', 1;
END;
DROP TABLE #ColumnErrors;

-- Required primary keys, independent of legacy/generated constraint names.
IF EXISTS (
    SELECT DISTINCT e.table_name FROM @Columns e
    WHERE NOT EXISTS (
        SELECT 1 FROM sys.indexes i
        JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
        JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
        WHERE i.object_id=OBJECT_ID(N'dbo.'+e.table_name) AND i.is_primary_key=1
          AND i.is_disabled=0 AND c.name=CASE WHEN e.table_name=N'auth_tokens' THEN N'hash' ELSE N'id' END
          AND ic.key_ordinal=1
          AND (SELECT COUNT(*) FROM sys.index_columns k WHERE k.object_id=i.object_id AND k.index_id=i.index_id AND k.key_ordinal>0)=1
    )
)
    THROW 51002, 'Schema verification failed: missing primary key.', 1;

DECLARE @UniqueKeys TABLE (table_name SYSNAME, key_columns NVARCHAR(256), filtered BIT);
INSERT INTO @UniqueKeys VALUES
(N'bm_users',N'username',0),(N'apartments',N'code',0),
(N'residents',N'identity_number',1),(N'vehicles',N'plate',0),
(N'fees',N'business_key',0),(N'invoices',N'fee_id,apartment_id',0),
(N'donations',N'receipt_number',0),(N'payments',N'receipt_number',0),(N'utility_meters',N'serial',0),
(N'utility_batches',N'type,period',0),(N'utility_readings',N'batch_id,meter_id',0);
IF EXISTS (
    SELECT 1 FROM @UniqueKeys e WHERE NOT EXISTS (
        SELECT 1 FROM sys.indexes i
        CROSS APPLY (
            SELECT STRING_AGG(CONVERT(NVARCHAR(MAX),c.name),N',') WITHIN GROUP (ORDER BY ic.key_ordinal) AS key_columns
            FROM sys.index_columns ic JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
            WHERE ic.object_id=i.object_id AND ic.index_id=i.index_id AND ic.key_ordinal>0
        ) k
        WHERE i.object_id=OBJECT_ID(N'dbo.'+e.table_name) AND i.is_unique=1 AND i.is_disabled=0
          AND i.has_filter=e.filtered AND k.key_columns=e.key_columns
          AND (e.filtered=0 OR REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(i.filter_definition,N'[',N''),N']',N''),N'(',N''),N')',N''),N' ',N'')=N'identity_numberISNOTNULL')
    )
)
    THROW 51003, 'Schema verification failed: missing unique key or nullable identity filtered index.', 1;

DECLARE @ForeignKeys TABLE (child_table SYSNAME, child_column SYSNAME, parent_table SYSNAME);
INSERT INTO @ForeignKeys VALUES
(N'auth_tokens',N'user_id',N'bm_users'),(N'residents',N'apartment_id',N'apartments'),
(N'residency_events',N'resident_id',N'residents'),(N'residency_events',N'apartment_id',N'apartments'),(N'vehicles',N'apartment_id',N'apartments'),
(N'invoices',N'fee_id',N'fees'),(N'invoices',N'apartment_id',N'apartments'),
(N'payments',N'invoice_id',N'invoices'),
(N'utility_meters',N'apartment_id',N'apartments'),
(N'utility_batches',N'tariff_id',N'utility_tariffs'),(N'utility_batches',N'fee_id',N'fees'),
(N'utility_batches',N'created_by',N'bm_users'),
(N'utility_readings',N'batch_id',N'utility_batches'),(N'utility_readings',N'meter_id',N'utility_meters'),
(N'internet_subscriptions',N'apartment_id',N'apartments'),(N'internet_subscriptions',N'plan_id',N'internet_plans'),
(N'donations',N'campaign_id',N'donation_campaigns'),(N'donations',N'apartment_id',N'apartments');
IF EXISTS (
    SELECT 1 FROM @ForeignKeys e WHERE NOT EXISTS (
        SELECT 1 FROM sys.foreign_keys fk
        JOIN sys.foreign_key_columns fc ON fc.constraint_object_id=fk.object_id
        JOIN sys.columns c ON c.object_id=fc.parent_object_id AND c.column_id=fc.parent_column_id
        JOIN sys.columns p ON p.object_id=fc.referenced_object_id AND p.column_id=fc.referenced_column_id
        WHERE fk.parent_object_id=OBJECT_ID(N'dbo.'+e.child_table)
          AND fk.referenced_object_id=OBJECT_ID(N'dbo.'+e.parent_table)
          AND c.name=e.child_column AND p.name=N'id' AND fk.is_disabled=0 AND fk.is_not_trusted=0
          AND fk.delete_referential_action=0 AND fk.update_referential_action=0
    )
)
    THROW 51004, 'Schema verification failed: missing, disabled or untrusted foreign key.', 1;

DECLARE @Checks TABLE (name SYSNAME);
INSERT INTO @Checks VALUES
(N'ck_bm_users_role'),(N'ck_bm_users_username'),(N'ck_apartments_area'),(N'ck_apartments_floor'),(N'ck_apartments_status'),(N'ck_apartments_type'),
(N'ck_residents_gender'),(N'ck_residents_status'),(N'ck_residency_events_type'),
(N'ck_vehicles_type'),(N'ck_fees_type_calculation'),(N'ck_fees_unit_price'),(N'ck_fees_period'),
(N'ck_invoices_amounts'),(N'ck_invoices_status'),(N'ck_payments_amount'),(N'ck_payments_method'),
(N'ck_utility_tariffs_type'),(N'ck_utility_tariffs_percent'),(N'ck_utility_tariffs_json'),
(N'ck_utility_meters_type'),(N'ck_utility_meters_reading'),(N'ck_utility_meters_dates'),
(N'ck_utility_batches_type'),(N'ck_utility_batches_status'),(N'ck_utility_batches_period'),
(N'ck_utility_readings_values'),(N'ck_internet_plans_price'),(N'ck_internet_subscriptions_dates'),
(N'ck_internet_plans_term'),(N'ck_internet_plans_cycle_amount'),
(N'ck_internet_plans_cycle_price'),(N'ck_internet_plans_price_source'),
(N'ck_internet_subscriptions_term'),(N'ck_internet_subscriptions_price'),(N'ck_internet_subscriptions_cycle_amount'),
(N'ck_internet_subscriptions_cycle_price'),(N'ck_internet_subscriptions_price_source'),
(N'ck_donation_campaigns_name'),(N'ck_donations_amount'),(N'ck_donations_method');
IF EXISTS (
    SELECT 1 FROM @Checks e WHERE NOT EXISTS (
        SELECT 1 FROM sys.check_constraints c WHERE c.object_id=OBJECT_ID(N'dbo.'+e.name)
          AND c.is_disabled=0 AND c.is_not_trusted=0
    )
)
    THROW 51005, 'Schema verification failed: missing, disabled or untrusted check constraint.', 1;

DECLARE @Indexes TABLE (table_name SYSNAME, index_name SYSNAME);
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.residents')
    AND name=N'uq_residents_current_householder' AND is_unique=1 AND has_filter=1 AND is_disabled=0)
    THROW 51006, 'Schema verification failed: missing active householder unique index.', 1;
INSERT INTO @Indexes VALUES
(N'auth_tokens',N'idx_token_user'),(N'residents',N'idx_resident_apartment'),
(N'residency_events',N'idx_event_resident'),(N'vehicles',N'idx_vehicle_apartment'),
(N'invoices',N'idx_invoice_apartment'),(N'payments',N'idx_payment_invoice'),
(N'utility_tariffs',N'idx_tariff_type_effective'),(N'utility_meters',N'idx_meter_apartment'),
(N'utility_readings',N'idx_reading_meter'),(N'internet_subscriptions',N'idx_subscription_apartment'),
(N'internet_subscriptions',N'idx_subscription_plan'),
(N'payments',N'idx_payment_collection'),(N'donation_campaigns',N'uq_campaign_legacy_fee'),
(N'donations',N'idx_donation_campaign'),(N'donations',N'idx_donation_apartment'),(N'donations',N'uq_donation_legacy_payment');
IF EXISTS (
    SELECT 1 FROM @Indexes e WHERE NOT EXISTS (
        SELECT 1 FROM sys.indexes i WHERE i.object_id=OBJECT_ID(N'dbo.'+e.table_name)
          AND i.name=e.index_name AND i.is_disabled=0
    )
)
    THROW 51006, 'Schema verification failed: missing lookup index.', 1;
IF DATABASE_PRINCIPAL_ID(N'bluemoon_runtime') IS NULL
    THROW 51007, 'Schema verification failed: missing application database role.', 1;

SELECT DB_NAME() AS database_name, N'PASS' AS schema_verification,
       (SELECT COUNT(DISTINCT table_name) FROM @Columns) AS application_tables,
       (SELECT COUNT(*) FROM @Columns) AS verified_columns,
       (SELECT COUNT(*) FROM @ForeignKeys) AS verified_foreign_keys;

CREATE TABLE #RowCounts (table_name SYSNAME, record_count BIGINT);
DECLARE @CountSql NVARCHAR(MAX);
SELECT @CountSql=STRING_AGG(CONVERT(NVARCHAR(MAX),
    N'INSERT INTO #RowCounts SELECT N'''+table_name+N''',COUNT_BIG(*) FROM dbo.'+QUOTENAME(table_name)+N';'),CHAR(10))
FROM (SELECT DISTINCT table_name FROM @Columns) t;
EXEC sys.sp_executesql @CountSql;
SELECT table_name, record_count FROM #RowCounts ORDER BY table_name;
DROP TABLE #RowCounts;
GO
