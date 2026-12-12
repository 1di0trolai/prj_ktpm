-- Hướng dẫn tạo tài khoản kết nối SQL Server và gán quyền chạy ứng dụng; mật khẩu được điền riêng khi thực hiện.
/* Optional connection setup, NOT an application login/account.
   Run after 01/02/03 with an administrator connection.
   Copy this script into a new SSMS query; replace the password there, never commit it.
   Existing SQL logins/passwords are retained.
*/
USE [master];
GO
IF SUSER_ID(N'bluemoon_app') IS NULL
BEGIN
    DECLARE @Password NVARCHAR(128)=N'REPLACE_WITH_A_PRIVATE_STRONG_PASSWORD';
    IF @Password=N'REPLACE_WITH_A_PRIVATE_STRONG_PASSWORD'
        THROW 51000, 'Supply a private SQL login password before running this optional script.', 1;
    DECLARE @Sql NVARCHAR(MAX)=N'CREATE LOGIN [bluemoon_app] WITH PASSWORD='+QUOTENAME(@Password,'''')
        +N', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF, DEFAULT_DATABASE=[bluemoon];';
    EXEC sys.sp_executesql @Sql;
END;
GO
USE [bluemoon];
GO
IF DATABASE_PRINCIPAL_ID(N'bluemoon_runtime') IS NULL
    THROW 51000, 'Run 02-schema.sql before configuring application access.', 1;
IF DATABASE_PRINCIPAL_ID(N'bluemoon_app') IS NULL
    CREATE USER [bluemoon_app] FOR LOGIN [bluemoon_app] WITH DEFAULT_SCHEMA=[dbo];
IF IS_ROLEMEMBER(N'bluemoon_runtime', N'bluemoon_app')<>1
    ALTER ROLE [bluemoon_runtime] ADD MEMBER [bluemoon_app];
GO
