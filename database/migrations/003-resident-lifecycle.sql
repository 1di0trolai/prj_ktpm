-- Bổ sung trạng thái cư dân và lịch sử chuyển đến, chuyển đi mà không xóa dấu vết cư trú.
/* Automatic move history; archive residents without deleting their history.
   Existing flat hometown values remain intact. No historical dates are invented. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.residents',N'active') IS NULL
        ALTER TABLE dbo.residents ADD active BIT NOT NULL CONSTRAINT df_residents_active DEFAULT(1) WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'hometown_country_code') IS NULL
        ALTER TABLE dbo.residents ADD hometown_country_code NVARCHAR(2) NOT NULL CONSTRAINT df_residents_country DEFAULT(N'') WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'hometown_province') IS NULL
        ALTER TABLE dbo.residents ADD hometown_province NVARCHAR(120) NOT NULL CONSTRAINT df_residents_province DEFAULT(N'') WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'hometown_ward') IS NULL
        ALTER TABLE dbo.residents ADD hometown_ward NVARCHAR(120) NOT NULL CONSTRAINT df_residents_ward DEFAULT(N'') WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'hometown_detail') IS NULL
        ALTER TABLE dbo.residents ADD hometown_detail NVARCHAR(200) NOT NULL CONSTRAINT df_residents_detail DEFAULT(N'') WITH VALUES;
    ALTER TABLE dbo.residents ALTER COLUMN hometown NVARCHAR(500) NOT NULL;

    IF EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.residents') AND name=N'uq_residents_current_householder')
        DROP INDEX uq_residents_current_householder ON dbo.residents;
    IF OBJECT_ID(N'dbo.ck_residents_status',N'C') IS NOT NULL
        ALTER TABLE dbo.residents DROP CONSTRAINT ck_residents_status;
    -- A former resident's category is recoverable only when the old log explicitly records it.
    EXEC(N'UPDATE r SET active=0,is_householder=0,status=CASE WHEN EXISTS(
        SELECT 1 FROM dbo.residency_events e WHERE e.resident_id=r.id AND e.type=N''TEMPORARY_RESIDENCE'')
        THEN N''TEMPORARY'' ELSE N''PERMANENT'' END FROM dbo.residents r WHERE r.status=N''MOVED_OUT'';');
    ALTER TABLE dbo.residents WITH CHECK ADD CONSTRAINT ck_residents_status CHECK(status IN(N'PERMANENT',N'TEMPORARY'));
    EXEC(N'CREATE UNIQUE INDEX uq_residents_current_householder ON dbo.residents(apartment_id) WHERE is_householder=1 AND active=1;');

    IF OBJECT_ID(N'dbo.ck_residency_events_dates',N'C') IS NOT NULL
        ALTER TABLE dbo.residency_events DROP CONSTRAINT ck_residency_events_dates;
    IF COL_LENGTH(N'dbo.residency_events',N'start_date') IS NOT NULL
    BEGIN
        IF COL_LENGTH(N'dbo.residency_events',N'occurred_on') IS NOT NULL
            THROW 51000,'Both legacy and current event date columns exist; review before continuing.',1;
        EXEC sys.sp_rename N'dbo.residency_events.start_date',N'occurred_on',N'COLUMN';
    END;
    IF COL_LENGTH(N'dbo.residency_events',N'end_date') IS NOT NULL
        ALTER TABLE dbo.residency_events DROP COLUMN end_date;
    IF COL_LENGTH(N'dbo.residency_events',N'resident_name') IS NULL
        ALTER TABLE dbo.residency_events ADD resident_name NVARCHAR(120) NULL;
    IF COL_LENGTH(N'dbo.residency_events',N'apartment_id') IS NULL
        ALTER TABLE dbo.residency_events ADD apartment_id BIGINT NULL;
    IF COL_LENGTH(N'dbo.residency_events',N'apartment_code') IS NULL
        ALTER TABLE dbo.residency_events ADD apartment_code NVARCHAR(30) NULL;
    EXEC(N'UPDATE e SET resident_name=COALESCE(e.resident_name,r.full_name),
        apartment_id=COALESCE(e.apartment_id,r.apartment_id),apartment_code=COALESCE(e.apartment_code,a.code)
        FROM dbo.residency_events e JOIN dbo.residents r ON r.id=e.resident_id JOIN dbo.apartments a ON a.id=r.apartment_id;');
    EXEC(N'ALTER TABLE dbo.residency_events ALTER COLUMN resident_name NVARCHAR(120) NOT NULL;
        ALTER TABLE dbo.residency_events ALTER COLUMN apartment_id BIGINT NOT NULL;
        ALTER TABLE dbo.residency_events ALTER COLUMN apartment_code NVARCHAR(30) NOT NULL;');
    IF OBJECT_ID(N'dbo.fk_residency_events_apartment',N'F') IS NULL
        EXEC(N'ALTER TABLE dbo.residency_events WITH CHECK ADD CONSTRAINT fk_residency_events_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id);');
    -- Residence category declarations and absence notices are no longer separate events.
    DELETE FROM dbo.residency_events WHERE type NOT IN(N'MOVE_IN',N'MOVE_OUT');
    IF OBJECT_ID(N'dbo.ck_residency_events_type',N'C') IS NOT NULL
        ALTER TABLE dbo.residency_events DROP CONSTRAINT ck_residency_events_type;
    ALTER TABLE dbo.residency_events WITH CHECK ADD CONSTRAINT ck_residency_events_type CHECK(type IN(N'MOVE_IN',N'MOVE_OUT'));
    UPDATE dbo.residency_events SET reason=LTRIM(SUBSTRING(reason,LEN(N'Dữ liệu demo:')+1,500))
        WHERE reason LIKE N'Dữ liệu demo:%';
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
