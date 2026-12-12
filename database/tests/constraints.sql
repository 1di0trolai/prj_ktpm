-- Kiểm tra ràng buộc schema trong cơ sở dữ liệu tạm của trình chạy kiểm thử.
/* Isolated SQL checks; scripts/test-mssql.ps1 runs this only on its owned test DB.
   All test rows are rolled back. Never run against an operational database.
*/
SET NOCOUNT ON;
SET XACT_ABORT OFF;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51100, 'Constraint tests require a separate bluemoon_test_ database.', 1;

BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @LongUsername NVARCHAR(216)=REPLICATE(N'😀',108);
    INSERT dbo.bm_users(username,password_hash,full_name,email,role)
        VALUES(@LongUsername,N'test-only',N'Test',N'test@example.com',N'MANAGER'),
              (N'😃😃😃',N'test-only',N'Test',N'test@example.com',N'MANAGER'),
              (N'O''Neil/\#<>&Đỗ',N'test-only',N'Test',N'test@example.com',N'MANAGER');
    BEGIN TRY
        INSERT dbo.bm_users(username,password_hash,full_name,email,role)
            VALUES(@LongUsername,N'test-only',N'Test',N'test@example.com',N'MANAGER');
        THROW 51109, 'Duplicate username was accepted after migration.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() NOT IN(2601,2627) THROW;
    END CATCH;
    DECLARE @InvalidUsername NVARCHAR(216);
    DECLARE usernames CURSOR LOCAL FAST_FORWARD FOR
        SELECT value FROM (VALUES(REPLICATE(N'a',109)),(N'ab'),(N'valid '),
            (N'ab'+NCHAR(160)+N'cd'),(N'ab'+NCHAR(133)+N'cd'),(N'ab'+NCHAR(65279)+N'cd')) invalid(value);
    OPEN usernames;
    FETCH NEXT FROM usernames INTO @InvalidUsername;
    WHILE @@FETCH_STATUS=0
    BEGIN
        BEGIN TRY
            INSERT dbo.bm_users(username,password_hash,full_name,email,role)
                VALUES(@InvalidUsername,N'test-only',N'Test',N'test@example.com',N'MANAGER');
            THROW 51110, 'Invalid username was accepted by its CHECK constraint.', 1;
        END TRY
        BEGIN CATCH
            IF ERROR_NUMBER()<>547 THROW;
        END CATCH;
        FETCH NEXT FROM usernames INTO @InvalidUsername;
    END;
    CLOSE usernames;
    DEALLOCATE usernames;
    INSERT dbo.apartments(code,floor,area,owner_name,phone,status)
        VALUES(N'SQL-TEST',1,80.50,N'Nguyễn Đặng Ánh',N'',N'OCCUPIED');
    DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
    BEGIN TRY
        INSERT dbo.internet_plans(provider,name,term_months,monthly_price,description,active)
            VALUES(N'SQL-TEST',N'Sai kỳ hạn',2,100000,N'',1);
        THROW 51112, 'Unsupported Internet term was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    BEGIN TRY
        INSERT dbo.internet_plans(provider,name,term_months,monthly_price,description,active)
            VALUES(N'SQL-TEST',N'Tổng kỳ vượt giới hạn',12,999999999999,N'',1);
        THROW 51113, 'Internet term total exceeded the supported money limit.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    INSERT dbo.internet_plans(provider,name,term_months,monthly_price,description,active)
        VALUES(N'SQL-TEST',N'Gói năm',12,100000,N'',1);
    DECLARE @Plan BIGINT=SCOPE_IDENTITY();
    BEGIN TRY
        INSERT dbo.internet_subscriptions(apartment_id,plan_id,provider,plan_name,term_months,monthly_price,start_date,end_date)
            VALUES(@Apartment,@Plan,N'SQL-TEST',N'Gói sai',0,100000,'20261201',NULL);
        THROW 51114, 'Unsupported Internet contract snapshot term was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    BEGIN TRY
        INSERT dbo.internet_subscriptions(apartment_id,plan_id,provider,plan_name,term_months,monthly_price,start_date,end_date)
            VALUES(@Apartment,@Plan,N'SQL-TEST',N'Gói sai',12,999999999999,'20261201',NULL);
        THROW 51115, 'Internet contract snapshot exceeded the supported cycle amount.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    INSERT dbo.residents(apartment_id,full_name,date_of_birth,gender,identity_number,phone,relationship,status)
        VALUES(@Apartment,N'Đỗ Thị Hương','19900101',N'FEMALE',NULL,N'',N'Chủ hộ',N'PERMANENT'),
              (@Apartment,N'Trần Bảo Châu','20000101',N'OTHER',NULL,N'',N'Thành viên',N'PERMANENT');
    IF (SELECT COUNT(*) FROM dbo.residents WHERE apartment_id=@Apartment AND identity_number IS NULL)<>2
        THROW 51101, 'Nullable identity document unique index is invalid.', 1;
    IF (SELECT owner_name FROM dbo.apartments WHERE id=@Apartment)<>N'Nguyễn Đặng Ánh'
        THROW 51102, 'Unicode round trip failed.', 1;

    -- Duplicate apartment, foreign key, domain check, and date ordering failures.
    BEGIN TRY
        INSERT dbo.apartments(code,floor,area,owner_name,phone,status) VALUES(N'SQL-TEST',1,70,N'',N'',N'OCCUPIED');
        THROW 51103, 'Duplicate apartment was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() NOT IN(2601,2627) THROW;
    END CATCH;
    BEGIN TRY
        INSERT dbo.vehicles(apartment_id,type,plate) VALUES(-1,N'CAR',N'SQL-ORPHAN');
        THROW 51104, 'Orphan vehicle was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    BEGIN TRY
        INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
            VALUES(N'Sai giá',N'SERVICE',N'AREA',2499,N'2026-12','20261228',1,N'',1,N'SQL-INVALID');
        THROW 51105, 'Invalid service unit price was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    DECLARE @Resident BIGINT=(SELECT MIN(id) FROM dbo.residents WHERE apartment_id=@Apartment);
    UPDATE dbo.residents SET is_householder=1 WHERE id=@Resident;
    BEGIN TRY
        UPDATE dbo.residents SET is_householder=1 WHERE apartment_id=@Apartment AND id<>@Resident;
        THROW 51111, 'Two current householders were accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER() NOT IN(2601,2627) THROW;
    END CATCH;
    BEGIN TRY
        INSERT dbo.residency_events(resident_id,type,occurred_on,reason,resident_name,apartment_id,apartment_code)
            VALUES(@Resident,N'INVALID','20261203',N'',N'Test',@Apartment,N'SQL-TEST');
        THROW 51106, 'Unsupported residency event type was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
        VALUES(N'Điện kiểm thử',N'ELECTRICITY',N'MANUAL',0,N'2026-12','20261228',1,N'',1,N'SQL-VALID');
    DECLARE @Fee BIGINT=SCOPE_IDENTITY();
    INSERT dbo.invoices(fee_id,apartment_id,amount) VALUES(@Fee,@Apartment,100000);
    DECLARE @Invoice BIGINT=SCOPE_IDENTITY();
    DECLARE @PaidAt DATETIMEOFFSET(6)='2026-12-03T10:20:30.123456+00:00';
    INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
        VALUES(@Invoice,10000,N'CASH',N'Nguyễn Đặng Ánh',@PaidAt,N'Đã nhận',N'SQL-RECEIPT',N'Nhân viên');
    IF (SELECT paid_at FROM dbo.payments WHERE receipt_number=N'SQL-RECEIPT')<>@PaidAt
        THROW 51107, 'Timestamp precision/offset round trip failed.', 1;
    BEGIN TRY
        INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
            VALUES(@Invoice,0,N'CASH',N'',@PaidAt,N'',N'SQL-ZERO',N'');
        THROW 51108, 'Zero payment was accepted.', 1;
    END TRY
    BEGIN CATCH
        IF ERROR_NUMBER()<>547 THROW;
    END CATCH;
    ROLLBACK TRANSACTION;
    PRINT N'PASS: SQL uniqueness, foreign keys, domain checks, NULL identity documents, Unicode and timestamp round trips. All rows rolled back.';
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
