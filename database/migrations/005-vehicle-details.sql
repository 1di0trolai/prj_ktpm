-- Bổ sung chủ phương tiện và hãng xe, giữ trống thông tin chưa biết của đăng ký hiện có.
/* Existing registrations retain their IDs and data. Unknown owners/brands
   remain blank; an apartment owner is not assumed to own its vehicles. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF COL_LENGTH(N'dbo.vehicles',N'owner_name') IS NULL
        ALTER TABLE dbo.vehicles ADD owner_name NVARCHAR(120) NOT NULL CONSTRAINT df_vehicles_owner_name DEFAULT(N'') WITH VALUES;
    IF COL_LENGTH(N'dbo.vehicles',N'brand') IS NULL
        ALTER TABLE dbo.vehicles ADD brand NVARCHAR(80) NOT NULL CONSTRAINT df_vehicles_brand DEFAULT(N'') WITH VALUES;
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;
GO
