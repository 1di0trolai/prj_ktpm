-- Làm sạch câu chữ cũ trong trường hiển thị, giữ nguyên số tiền, ngày tháng và dữ liệu tính phí đã chốt.
/* Remove obsolete generated wording from public fields.
   Stop writers or hold exclusive table locks for the enclosing transaction.
   Re-runnable; no business row is removed.
   Only descriptions, note prefixes, public receipt numbers and tariff names change.
   Invoice JSON changes only at $.tariff.name; amounts, readings and IDs stay frozen.
   Historical seed/fingerprint properties deliberately remain untouched. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
    THROW 51000,'Select the application database before migrating.',1;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @LockResult INT;
    EXEC @LockResult=sys.sp_getapplock @Resource=N'bluemoon-demo-seed',
        @LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
    IF @LockResult<0 THROW 51000,'Could not lock the public wording update.',1;

    -- Compare distinct original numbers, so a receipt represented by several
    -- rows stays grouped. A converted number must never merge two receipts or
    -- collide with an existing, unchanged number in the same ledger.
    IF EXISTS(
        SELECT next_number FROM (
            SELECT receipt_number,
                CASE WHEN receipt_number LIKE N'BM-DEMO-%'
                     THEN STUFF(receipt_number,1,LEN(N'BM-DEMO-'),N'BM-')
                     ELSE receipt_number END next_number
            FROM dbo.payments WITH(UPDLOCK,HOLDLOCK)
        ) n GROUP BY next_number HAVING COUNT(DISTINCT receipt_number)>1
    ) THROW 51000,'Payment receipt number collision; no wording was changed.',1;
    IF EXISTS(
        SELECT next_number FROM (
            SELECT receipt_number,
                CASE WHEN receipt_number LIKE N'BM-DEMO-%'
                     THEN STUFF(receipt_number,1,LEN(N'BM-DEMO-'),N'BM-')
                     ELSE receipt_number END next_number
            FROM dbo.donations WITH(UPDLOCK,HOLDLOCK)
        ) n GROUP BY next_number HAVING COUNT(DISTINCT receipt_number)>1
    ) THROW 51000,'Donation receipt number collision; no wording was changed.',1;

    DECLARE @ObsoleteDescription NVARCHAR(1000)=
        N'Dữ liệu demo 6 tháng; tiền điện, nước, internet mô phỏng thông báo nhà cung cấp.';
    UPDATE dbo.donation_campaigns SET description=N'' WHERE description=@ObsoleteDescription;
    UPDATE dbo.fees SET description=N'' WHERE description=@ObsoleteDescription;

    DECLARE @NotePrefix NVARCHAR(80)=N'Dữ liệu demo: thu kỳ ';
    UPDATE dbo.payments
        SET note=N'Thu kỳ '+SUBSTRING(note,DATALENGTH(@NotePrefix)/2+1,500)
        WHERE LEFT(note,DATALENGTH(@NotePrefix)/2)=@NotePrefix;
    UPDATE dbo.donations
        SET note=N'Thu kỳ '+SUBSTRING(note,DATALENGTH(@NotePrefix)/2+1,500)
        WHERE LEFT(note,DATALENGTH(@NotePrefix)/2)=@NotePrefix;
    UPDATE dbo.payments
        SET receipt_number=STUFF(receipt_number,1,LEN(N'BM-DEMO-'),N'BM-')
        WHERE receipt_number LIKE N'BM-DEMO-%';
    UPDATE dbo.donations
        SET receipt_number=STUFF(receipt_number,1,LEN(N'BM-DEMO-'),N'BM-')
        WHERE receipt_number LIKE N'BM-DEMO-%';
    UPDATE dbo.payments SET collector_name=N'Ban quản lý'
        WHERE collector_name=N'Ban quản lý (demo)';
    UPDATE dbo.donations SET collector_name=N'Ban quản lý'
        WHERE collector_name=N'Ban quản lý (demo)';

    UPDATE dbo.internet_plans SET description=N''
        WHERE term_months IN(1,3,6,12) AND description=
            N'Gói mẫu minh họa của nhà cung cấp bên thứ ba, tòa nhà thu hộ. '+
            N'Giá và ưu đãi chỉ dùng cho dữ liệu bài tập, không phải bảng giá chính thức. '+
            N'Kỳ '+CONVERT(NVARCHAR(10),term_months*30)+
            N' ngày, thanh toán toàn bộ kỳ; không hoàn/giảm kỳ cũ khi đổi gói.';
    UPDATE dbo.fees SET description=N'Tính từ chỉ số công tơ đã chốt và biểu giá bậc thang.'
        WHERE description=N'Tính từ chỉ số công tơ đã chốt và biểu giá bậc thang mẫu.';
    DECLARE @ReadingPrefix NVARCHAR(80)=N'Chỉ số mẫu chốt đến ';
    UPDATE dbo.fees
        SET description=N'Chỉ số chốt đến '+SUBSTRING(description,DATALENGTH(@ReadingPrefix)/2+1,1000)
        WHERE LEFT(description,DATALENGTH(@ReadingPrefix)/2)=@ReadingPrefix;

    DECLARE @TariffNames TABLE(old_name NVARCHAR(120) PRIMARY KEY,new_name NVARCHAR(120));
    INSERT @TariffNames(old_name,new_name) VALUES
        (N'Điện sinh hoạt · biểu giá mẫu 07/2026',N'Điện sinh hoạt · biểu giá 07/2026'),
        (N'Nước sinh hoạt · biểu giá mẫu 07/2026',N'Nước sinh hoạt · biểu giá 07/2026');
    UPDATE t SET name=n.new_name FROM dbo.utility_tariffs t
        JOIN @TariffNames n ON n.old_name=t.name;
    -- The safe input is inside JSON_VALUE/JSON_MODIFY, rather than only an
    -- ISJSON predicate: SQL Server may evaluate expressions before filtering.
    UPDATE i SET billing_details=JSON_MODIFY(
        CASE WHEN ISJSON(i.billing_details)=1 THEN i.billing_details ELSE N'{}' END,
        N'strict $.tariff.name',n.new_name)
    FROM dbo.invoices i JOIN @TariffNames n ON n.old_name=JSON_VALUE(
        CASE WHEN ISJSON(i.billing_details)=1 THEN i.billing_details ELSE N'{}' END,
        N'$.tariff.name');

    COMMIT TRANSACTION;
    PRINT N'PASS: public wording updated; financial values and business identities preserved.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT>0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
