-- Tạo cơ sở dữ liệu BlueMoon rỗng khi chưa tồn tại, giữ nguyên cơ sở dữ liệu hiện có.
/* BlueMoon / Microsoft SQL Server 2019+
   Run in SSMS (F5) or: sqlcmd -S localhost -E -C -b -i database/01-create-database.sql
   Creates an empty database only. Existing databases and data are preserved.
*/
USE [master];
GO
SET NOCOUNT ON;
IF DB_ID(N'bluemoon') IS NULL
BEGIN
    EXEC(N'CREATE DATABASE [bluemoon] COLLATE Latin1_General_100_CI_AS_SC;');
    PRINT N'Created database bluemoon.';
END
ELSE
    PRINT N'Database bluemoon already exists; kept unchanged.';
GO
USE [bluemoon];
GO
PRINT N'Next: select database bluemoon and run 02-schema.sql.';
