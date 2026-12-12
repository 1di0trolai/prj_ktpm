-- Xác nhận chuyển đổi quyên góp giữ đúng quỹ, phiếu thu, số tiền và lịch sử liên quan.
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
IF EXISTS(SELECT 1 FROM dbo.fees WHERE business_key=N'DONATION-LEGACY')
    THROW 51000,'Old donation fee was retained.',1;
IF (SELECT COUNT(*) FROM dbo.donation_campaigns WHERE name=N'Legacy charity' AND description=N'Keep purpose')<>1
    THROW 51000,'Donation campaign not preserved exactly once.',1;
IF (SELECT COUNT(*) FROM dbo.donations WHERE receipt_number LIKE N'DONATION-LEGACY-%')<>2
 OR (SELECT SUM(amount) FROM dbo.donations WHERE receipt_number LIKE N'DONATION-LEGACY-%')<>150000
    THROW 51000,'Donation receipt totals changed.',1;
IF NOT EXISTS(SELECT 1 FROM dbo.donations WHERE receipt_number=N'DONATION-LEGACY-2'
    AND paid_at='2026-12-02T11:00:00+07:00' AND amount=50000 AND method=N'BANK_TRANSFER'
    AND note=N'Second gift' AND collector_name=N'Legacy collector' AND legacy_payment_id IS NOT NULL)
    THROW 51000,'Donation receipt metadata changed.',1;
DELETE FROM dbo.donations WHERE receipt_number LIKE N'DONATION-LEGACY-%';
DELETE FROM dbo.donation_campaigns WHERE name=N'Legacy charity';
DELETE FROM dbo.apartments WHERE code=N'DONATION-LEGACY';
PRINT 'Donation migration preserves receipts and is idempotent.';
