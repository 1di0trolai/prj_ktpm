-- Mở rộng độ dài tên đăng nhập và giữ nguyên dữ liệu, đối chiếu chuỗi cùng ràng buộc duy nhất hiện có.
/* Run in the selected application database after 02-schema.sql.
   Preserves existing rows, collation and the username unique index.
   Re-runnable; never creates accounts or business data. */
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
    THROW 51000, 'Select the application database before running this migration.', 1;
IF COL_LENGTH(N'dbo.bm_users', N'username') IS NULL
    THROW 51000, 'Create the baseline schema before running this migration.', 1;

BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.bm_users', N'username') < 432
    BEGIN
        DECLARE @collation SYSNAME = (
            SELECT collation_name FROM sys.columns
            WHERE object_id=OBJECT_ID(N'dbo.bm_users') AND name=N'username'
        );
        DECLARE @alter NVARCHAR(MAX)=N'ALTER TABLE dbo.bm_users ALTER COLUMN username NVARCHAR(216) COLLATE '
             + @collation + N' NOT NULL;'; -- trusted collation name from SQL Server metadata
        EXEC sys.sp_executesql @alter;
    END;
    IF COL_LENGTH(N'dbo.bm_users', N'username') <> 432
        THROW 51000, 'Unexpected username column width; no narrowing was performed.', 1;

    IF OBJECT_ID(N'dbo.ck_bm_users_username', N'C') IS NULL
        ALTER TABLE dbo.bm_users WITH CHECK ADD CONSTRAINT ck_bm_users_username CHECK (
            LEN((username + N'#') COLLATE Latin1_General_100_CI_AS_SC)-1 BETWEEN 3 AND 108
            AND username COLLATE Latin1_General_100_BIN2 NOT LIKE
                N'%[' + NCHAR(9)+NCHAR(10)+NCHAR(11)+NCHAR(12)+NCHAR(13)+NCHAR(32)
                +NCHAR(133)+NCHAR(160)+NCHAR(5760)
                +NCHAR(8192)+NCHAR(8193)+NCHAR(8194)+NCHAR(8195)+NCHAR(8196)+NCHAR(8197)
                +NCHAR(8198)+NCHAR(8199)+NCHAR(8200)+NCHAR(8201)+NCHAR(8202)
                +NCHAR(8232)+NCHAR(8233)+NCHAR(8239)+NCHAR(8287)+NCHAR(12288)+NCHAR(65279)+N']%'
        );
    COMMIT TRANSACTION;
    PRINT N'Username migration ready: 3-108 Unicode code points, no whitespace.';
END TRY
BEGIN CATCH
    IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
