-- Tạo cấu trúc cư dân cũ trong cơ sở dữ liệu kiểm thử để kiểm tra chuyển đổi lịch sử cư trú.
/* Disposable runner database ONLY. Recreate the previous resident schema to test migration 003. */
SET NOCOUNT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() NOT LIKE N'bluemoon_test[_]%'
    THROW 51120,'Resident migration fixtures require the runner test database.',1;
IF EXISTS(SELECT 1 FROM dbo.residents) OR EXISTS(SELECT 1 FROM dbo.residency_events)
    THROW 51120,'Resident migration fixtures require empty resident tables.',1;
DROP TABLE dbo.residency_events;
DROP TABLE dbo.residents;
CREATE TABLE dbo.residents (
    id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_residents PRIMARY KEY,
    apartment_id BIGINT NOT NULL,full_name NVARCHAR(120) NOT NULL,date_of_birth DATE NOT NULL,
    gender NVARCHAR(10) NOT NULL,identity_number NVARCHAR(30) NULL,phone NVARCHAR(30) NOT NULL,
    relationship NVARCHAR(60) NOT NULL,status NVARCHAR(20) NOT NULL,
    hometown NVARCHAR(160) NOT NULL CONSTRAINT df_residents_hometown DEFAULT(N''),
    is_householder BIT NOT NULL CONSTRAINT df_residents_householder DEFAULT(0),
    CONSTRAINT fk_residents_apartment FOREIGN KEY(apartment_id) REFERENCES dbo.apartments(id),
    CONSTRAINT ck_residents_gender CHECK(gender IN(N'MALE',N'FEMALE',N'OTHER')),
    CONSTRAINT ck_residents_status CHECK(status IN(N'PERMANENT',N'TEMPORARY',N'MOVED_OUT'))
);
CREATE INDEX idx_resident_apartment ON dbo.residents(apartment_id);
CREATE UNIQUE INDEX uq_residents_identity_number ON dbo.residents(identity_number) WHERE identity_number IS NOT NULL;
CREATE UNIQUE INDEX uq_residents_current_householder ON dbo.residents(apartment_id) WHERE is_householder=1 AND status<>N'MOVED_OUT';
CREATE TABLE dbo.residency_events (
    id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT pk_residency_events PRIMARY KEY,
    resident_id BIGINT NOT NULL,type NVARCHAR(30) NOT NULL,start_date DATE NOT NULL,end_date DATE NULL,reason NVARCHAR(500) NOT NULL,
    CONSTRAINT fk_residency_events_resident FOREIGN KEY(resident_id) REFERENCES dbo.residents(id),
    CONSTRAINT ck_residency_events_type CHECK(type IN(N'MOVE_IN',N'MOVE_OUT',N'TEMPORARY_ABSENCE',N'TEMPORARY_RESIDENCE')),
    CONSTRAINT ck_residency_events_dates CHECK(end_date IS NULL OR end_date>=start_date)
);
CREATE INDEX idx_event_resident ON dbo.residency_events(resident_id);
GO
INSERT dbo.apartments(code,floor,area,owner_name,phone,status) VALUES(N'TEST-LEGACY',6,55,N'Chủ nhà',N'',N'OCCUPIED');
DECLARE @Apartment BIGINT=SCOPE_IDENTITY();
INSERT dbo.residents(apartment_id,full_name,date_of_birth,gender,identity_number,phone,relationship,status,hometown,is_householder) VALUES
(@Apartment,N'Đang thường trú','19800101',N'MALE',N'LEGACY-1',N'',N'Chủ hộ',N'PERMANENT',N'Thôn cũ, xã cũ',1),
(@Apartment,N'Đã chuyển đi','19810101',N'FEMALE',N'LEGACY-2',N'',N'Chủ hộ',N'MOVED_OUT',N'Địa chỉ cũ',1),
(@Apartment,N'Đang tạm trú','19820101',N'OTHER',N'LEGACY-3',N'',N'Thành viên',N'TEMPORARY',N'Nước ngoài',0);
INSERT dbo.residency_events(resident_id,type,start_date,end_date,reason)
SELECT id,N'MOVE_IN','20260701',NULL,N'Dữ liệu demo: Chuyển đến.' FROM dbo.residents;
INSERT dbo.residency_events(resident_id,type,start_date,end_date,reason)
SELECT id,N'TEMPORARY_RESIDENCE','20260702',NULL,N'Tạm trú' FROM dbo.residents WHERE identity_number=N'LEGACY-2';
INSERT dbo.residency_events(resident_id,type,start_date,end_date,reason)
SELECT id,N'MOVE_OUT','20261001',NULL,N'Dữ liệu demo: Chuyển đi.' FROM dbo.residents WHERE identity_number=N'LEGACY-2';
INSERT dbo.residency_events(resident_id,type,start_date,end_date,reason)
SELECT id,N'TEMPORARY_ABSENCE','20260901','20260904',N'Công tác' FROM dbo.residents WHERE identity_number=N'LEGACY-3';
