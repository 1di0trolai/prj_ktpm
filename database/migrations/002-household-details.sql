-- Bổ sung loại căn hộ, quê quán và cờ chủ hộ vào cấu trúc dữ liệu hiện có.
/* Add room class, hometown and an explicit current householder flag.
   Existing accounts and business rows are retained. Run after migration 001. */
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
    THROW 51000, 'Select the application database before running this migration.', 1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.apartments',N'apartment_type') IS NULL
        ALTER TABLE dbo.apartments ADD apartment_type NVARCHAR(20) NOT NULL
            CONSTRAINT df_apartments_type DEFAULT(N'STANDARD') WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'hometown') IS NULL
        ALTER TABLE dbo.residents ADD hometown NVARCHAR(160) NOT NULL
            CONSTRAINT df_residents_hometown DEFAULT(N'') WITH VALUES;
    IF COL_LENGTH(N'dbo.residents',N'is_householder') IS NULL
    BEGIN
        ALTER TABLE dbo.residents ADD is_householder BIT NOT NULL
            CONSTRAINT df_residents_householder DEFAULT(0) WITH VALUES;
        -- Preserve the earliest existing active head when old records contain duplicates.
        EXEC(N';WITH heads AS (SELECT id,ROW_NUMBER() OVER(PARTITION BY apartment_id ORDER BY id) AS n
            FROM dbo.residents WHERE relationship=N''Chủ hộ'' AND status<>N''MOVED_OUT'')
            UPDATE r SET is_householder=1 FROM dbo.residents r JOIN heads h ON h.id=r.id WHERE h.n=1;');
    END;
    IF OBJECT_ID(N'dbo.ck_apartments_type',N'C') IS NULL
        EXEC(N'ALTER TABLE dbo.apartments WITH CHECK ADD CONSTRAINT ck_apartments_type CHECK(apartment_type IN(N''STANDARD'',N''PRESIDENTIAL''));');
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.residents') AND name=N'uq_residents_current_householder')
        EXEC(N'CREATE UNIQUE INDEX uq_residents_current_householder ON dbo.residents(apartment_id) WHERE is_householder=1 AND status<>N''MOVED_OUT'';');
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
