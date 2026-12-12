-- Chuyển danh mục phương tiện sang các đăng ký đang sử dụng và giữ nguyên lịch sử hóa đơn, thanh toán.
/* Only currently registered vehicles are retained. Existing invoice/payment
   snapshots do not reference vehicles and remain unchanged. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.vehicles',N'active') IS NOT NULL
    BEGIN
        -- Dynamic SQL also permits safe reruns once the column is gone.
        EXEC(N'DELETE FROM dbo.vehicles WITH (TABLOCKX,HOLDLOCK) WHERE active=0;');
        DECLARE @DefaultName SYSNAME;
        SELECT @DefaultName=d.name FROM sys.default_constraints d
        JOIN sys.columns c ON c.object_id=d.parent_object_id AND c.column_id=d.parent_column_id
        WHERE d.parent_object_id=OBJECT_ID(N'dbo.vehicles') AND c.name=N'active';
        IF @DefaultName IS NOT NULL
        BEGIN
            DECLARE @DropDefault NVARCHAR(MAX)=N'ALTER TABLE dbo.vehicles DROP CONSTRAINT '+QUOTENAME(@DefaultName)+N';';
            EXEC sys.sp_executesql @DropDefault;
        END;
        EXEC(N'ALTER TABLE dbo.vehicles DROP COLUMN active;');
    END;
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;
GO
