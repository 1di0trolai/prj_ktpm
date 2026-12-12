-- Loại bỏ ràng buộc enum cách tính cũ khi ràng buộc nghiệp vụ thay thế đã tồn tại.
/* Old Hibernate installs also have a generated column CHECK for the former
   calculation enum. The named cross-column domain CHECK supersedes it. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database first.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    IF NOT EXISTS(SELECT 1 FROM sys.check_constraints
        WHERE object_id=OBJECT_ID(N'dbo.ck_fees_type_calculation') AND is_disabled=0 AND is_not_trusted=0)
        THROW 51000,'Apply utility migration 006 before upgrading the legacy enum.',1;
    DECLARE @Constraint SYSNAME,@Sql NVARCHAR(MAX);
    DECLARE old_enum CURSOR LOCAL FAST_FORWARD FOR
        SELECT c.name FROM sys.check_constraints c
        CROSS APPLY(SELECT UPPER(c.definition) definition) d
        CROSS APPLY(SELECT REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
            d.definition,N'[CALCULATION]',N''),N'AREA',N''),N'FIXED',N''),N'VEHICLE',N''),N'MANUAL',N''),
            N'OR',N''),N'=',N''),N'(',N''),N')',N''),N'''',N''),N' ',N'') residue) r
        WHERE c.parent_object_id=OBJECT_ID(N'dbo.fees') AND c.is_system_named=1
          AND (c.parent_column_id=0 OR COL_NAME(c.parent_object_id,c.parent_column_id)=N'calculation')
          AND d.definition LIKE N'%''AREA''%' AND d.definition LIKE N'%''FIXED''%'
          AND d.definition LIKE N'%''VEHICLE''%' AND d.definition LIKE N'%''MANUAL''%'
          AND REPLACE(r.residue,N'N',N'')=N'';
    OPEN old_enum;
    FETCH NEXT FROM old_enum INTO @Constraint;
    WHILE @@FETCH_STATUS=0
    BEGIN
        SET @Sql=N'ALTER TABLE dbo.fees DROP CONSTRAINT '+QUOTENAME(@Constraint)+N';';
        EXEC sys.sp_executesql @Sql;
        FETCH NEXT FROM old_enum INTO @Constraint;
    END;
    CLOSE old_enum;
    DEALLOCATE old_enum;
    COMMIT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK;
    THROW;
END CATCH;
