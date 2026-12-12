-- Tạo dữ liệu đóng góp theo mô hình cũ trong cơ sở dữ liệu kiểm thử để kiểm tra chuyển đổi quyên góp.
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
INSERT dbo.apartments(code,floor,area,owner_name,phone,status,apartment_type)
VALUES(N'DONATION-LEGACY',6,55,N'Legacy donor',N'0901234567',N'OCCUPIED',N'STANDARD');
DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
INSERT dbo.fees(name,type,calculation,unit_price,period,due_date,mandatory,description,active,business_key)
VALUES(N'Legacy charity',N'CONTRIBUTION',N'FIXED',100000,N'2026-12','2026-12-10',0,N'Keep purpose',1,N'DONATION-LEGACY');
DECLARE @Fee BIGINT=SCOPE_IDENTITY();
INSERT dbo.invoices(fee_id,apartment_id,amount,paid_amount,status,version,billing_details)
VALUES(@Fee,@Apartment,100000,150000,N'PAID',0,N'');
DECLARE @Invoice BIGINT=SCOPE_IDENTITY();
INSERT dbo.payments(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name)
VALUES(@Invoice,100000,N'CASH',N'Legacy donor','2026-12-01T10:00:00+07:00',N'First gift',N'DONATION-LEGACY-1',N'Legacy collector'),
(@Invoice,50000,N'BANK_TRANSFER',N'Legacy donor','2026-12-02T11:00:00+07:00',N'Second gift',N'DONATION-LEGACY-2',N'Legacy collector');
