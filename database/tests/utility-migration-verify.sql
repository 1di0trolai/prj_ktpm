-- Xác nhận chuyển đổi điện, nước giữ nguyên khoản thu, hóa đơn, phiếu thu và phép tính đã chốt.
/* Verify migration 006 after the utility legacy fixture. Disposable DB only. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51120,'Utility migration checks require a disposable test database.',1;
IF NOT EXISTS(SELECT 1 FROM dbo.fees f JOIN dbo.invoices i ON i.fee_id=f.id
 JOIN dbo.payments p ON p.invoice_id=i.id JOIN dbo.apartments a ON a.id=i.apartment_id
 WHERE f.business_key=N'UTILITY-LEGACY|2026-12' AND f.calculation=N'MANUAL'
 AND f.description=N'Thông tin cũ cần giữ' AND a.code=N'UTILITY-LEGACY'
 AND i.amount=987654 AND i.paid_amount=123456 AND i.status=N'PARTIAL' AND i.version=4 AND i.billing_details=N''
 AND p.amount=123456 AND p.receipt_number=N'UTILITY-LEGACY-RECEIPT'
 AND p.paid_at=CAST('2026-12-03T10:20:30.123456+07:00' AS DATETIMEOFFSET(6))
 AND p.note=N'Ghi chú cũ' AND p.payer_name=N'Người nộp kiểm thử' AND p.collector_name=N'Quản lý kiểm thử')
    THROW 51121,'Utility migration changed historical invoice or receipt data.',1;
IF EXISTS(SELECT 1 FROM dbo.utility_readings) OR EXISTS(SELECT 1 FROM dbo.utility_batches)
 OR EXISTS(SELECT 1 FROM dbo.utility_meters) OR EXISTS(SELECT 1 FROM dbo.utility_tariffs)
 OR EXISTS(SELECT 1 FROM dbo.internet_subscriptions) OR EXISTS(SELECT 1 FROM dbo.internet_plans)
    THROW 51122,'Schema migration fabricated operational inputs or tariff data.',1;
DELETE FROM dbo.payments WHERE receipt_number=N'UTILITY-LEGACY-RECEIPT';
DELETE i FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.business_key=N'UTILITY-LEGACY|2026-12';
DELETE FROM dbo.fees WHERE business_key=N'UTILITY-LEGACY|2026-12';
DELETE FROM dbo.apartments WHERE code=N'UTILITY-LEGACY';
PRINT N'PASS: utility migration retained the old fee, invoice, version, receipt, Unicode and payment timestamp. No operational data was fabricated.';
GO
