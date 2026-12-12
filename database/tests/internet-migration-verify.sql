-- Xác nhận chuyển đổi internet giữ nguyên hợp đồng, ngày đăng ký và hóa đơn dù gói cước thay đổi.
/* Verify migration 007 twice, including a plan edit between runs. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51130,'Internet migration checks require a disposable test database.',1;
IF (SELECT COUNT(*) FROM dbo.internet_subscriptions s JOIN dbo.apartments a ON a.id=s.apartment_id
    WHERE a.code=N'INTERNET-LEGACY' AND s.provider=N'Chưa xác định' AND s.plan_name=N'INTERNET-LEGACY'
    AND s.term_months=1 AND s.monthly_price=123456
    AND ((s.start_date='20261101' AND s.end_date='20261120') OR (s.start_date='20261201' AND s.end_date IS NULL)))<>2
    THROW 51131,'Internet migration failed to preserve the initial contract snapshot or dates.',1;
IF NOT EXISTS(SELECT 1 FROM dbo.internet_plans WHERE name=N'INTERNET-LEGACY-EDITED'
    AND provider=N'Edited Provider' AND term_months=12 AND monthly_price=333333)
    THROW 51132,'Migration rerun replaced a customer-edited Internet plan.',1;
IF NOT EXISTS(SELECT 1 FROM dbo.fees f JOIN dbo.invoices i ON i.fee_id=f.id
    JOIN dbo.payments p ON p.invoice_id=i.id JOIN dbo.apartments a ON a.id=i.apartment_id
    WHERE f.business_key=N'INTERNET-LEGACY|2026-12' AND f.calculation=N'SUBSCRIPTION'
    AND f.description=N'Giữ hóa đơn cũ' AND a.code=N'INTERNET-LEGACY'
    AND i.amount=123456 AND i.paid_amount=12345 AND i.status=N'PARTIAL' AND i.version=9
    AND i.billing_details=N'{"kind":"SUBSCRIPTION","period":"2026-12","segments":[{"note":"Giữ nguyên"}]}'
    AND p.amount=12345 AND p.receipt_number=N'INTERNET-LEGACY-RECEIPT'
    AND p.paid_at=CAST('2026-12-03T10:20:30.123456+07:00' AS DATETIMEOFFSET(6))
    AND p.note=N'Không thay đổi' AND p.payer_name=N'Người nộp Internet' AND p.collector_name=N'Quản lý kiểm thử')
    THROW 51133,'Internet migration changed an issued invoice or receipt.',1;
IF (SELECT COUNT(*) FROM dbo.internet_plans)<>1 OR (SELECT COUNT(*) FROM dbo.internet_subscriptions)<>2
    THROW 51134,'Schema migration fabricated provider plans or registrations.',1;
DELETE FROM dbo.payments WHERE receipt_number=N'INTERNET-LEGACY-RECEIPT';
DELETE i FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.business_key=N'INTERNET-LEGACY|2026-12';
DELETE FROM dbo.fees WHERE business_key=N'INTERNET-LEGACY|2026-12';
DELETE s FROM dbo.internet_subscriptions s JOIN dbo.apartments a ON a.id=s.apartment_id WHERE a.code=N'INTERNET-LEGACY';
DELETE FROM dbo.internet_plans WHERE name=N'INTERNET-LEGACY-EDITED';
DELETE FROM dbo.apartments WHERE code=N'INTERNET-LEGACY';
PRINT N'PASS: Internet migration preserves frozen contract terms, open/closed dates, edited plans, invoice balances, metadata and receipts; rerun is idempotent.';
GO
