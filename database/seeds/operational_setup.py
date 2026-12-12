"""Khai báo gói internet và công tơ ban đầu; hỗ trợ khởi tạo bổ sung có kiểm tra mà không phát hành hóa đơn.

The generated SQL initializes only missing records in an existing demo building.
Run it explicitly after migration 007. Tariffs intentionally remain unconfigured.
The zero reading is a prospective demo baseline, not a real meter measurement.
"""
from __future__ import annotations

import argparse
import hashlib
from datetime import date
from pathlib import Path


TABLES = ["utility_tariffs", "utility_meters", "utility_batches", "utility_readings",
          "internet_plans", "internet_subscriptions"]
DEFAULT_RANDOM_SEED = 1082026
PLAN_BASES = [("FPT", "Giga", 200000), ("FPT", "Sky", 250000),
              ("Viettel", "Basic", 180000), ("Viettel", "Plus", 240000),
              ("VNPT", "Home1", 190000), ("VNPT", "Home2", 260000)]
# Illustrative assignment data, not current official provider offers or prices.
LEGACY_PLANS = [dict(name=f"{name} · {term} tháng", provider=provider, term_months=term,
              monthly_price=base * percent // 100,
              description=("Gói mẫu minh họa của nhà cung cấp bên thứ ba, tòa nhà thu hộ. "
                           "Giá và ưu đãi chỉ dùng cho dữ liệu bài tập, không phải bảng giá chính thức. "
                           f"Kỳ {term * 30} ngày, thanh toán toàn bộ kỳ; không hoàn/giảm kỳ cũ khi đổi gói."),
              active=True)
         for provider, name, base in PLAN_BASES
         for term, percent in ((1, 100), (3, 95), (6, 90), (12, 85))]
# Keep the old copy only for recognizing the protected historical dataset.
# New catalogs expose no fixture explanation or redundant billing prose.
PLANS = [dict(plan, description="") for plan in LEGACY_PLANS]


def plan_index(code: str, random_seed: int = DEFAULT_RANDOM_SEED) -> int:
    """Stable randomized assignment; identical in Python and generated T-SQL."""
    digest = hashlib.sha256(f"{random_seed}:{code}".encode("ascii")).digest()
    return int.from_bytes(digest[:4], "big") % len(PLANS)


def next_month(as_of: date) -> date:
    return date(as_of.year + (as_of.month == 12), as_of.month % 12 + 1, 1)


def rows(as_of: date, apartments: list[dict], random_seed: int = DEFAULT_RANDOM_SEED,
         *, legacy_public_wording: bool = False) -> dict:
    plans = LEGACY_PLANS if legacy_public_wording else PLANS
    baseline = next_month(as_of)
    meters = [dict(apartment_code=a["code"], type=kind, serial=f"BM-{prefix}-{a['code']}",
                   initial_reading=0, installed_on=baseline, retired_on=None)
              for a in apartments for kind, prefix in (("ELECTRICITY", "E"), ("WATER", "W"))]
    subscriptions = []
    for apartment in apartments:
        if apartment["status"] != "OCCUPIED":
            continue
        plan = plans[plan_index(apartment["code"], random_seed)]
        subscriptions.append(dict(apartment_code=apartment["code"], plan_name=plan["name"],
                                  provider=plan["provider"], term_months=plan["term_months"],
                                  monthly_price=plan["monthly_price"], start_date=baseline, end_date=None))
    return dict(utility_tariffs=[], utility_meters=meters, utility_batches=[], utility_readings=[],
                internet_plans=[p.copy() for p in plans], internet_subscriptions=subscriptions)


def setup_body(as_of: date, random_seed: int = DEFAULT_RANDOM_SEED) -> str:
    """Reusable within the fresh seed transaction or the guarded upgrade wrapper."""
    baseline = next_month(as_of).isoformat()
    catalog = ",\n".join("(" + ",".join((str(index), sql_text(plan["provider"]),
                            sql_text(plan["name"]), str(plan["term_months"]),
                            str(plan["monthly_price"]), sql_text(plan["description"]))) + ")"
                        for index, plan in enumerate(PLANS))
    return f"""
-- Prospective demo setup only: old bills and payments are not touched.
DECLARE @BillingBaseline DATE=N'{baseline}';
DECLARE @BillingExisting NVARCHAR(20)=(SELECT CONVERT(NVARCHAR(20),value)
 FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_billing_demo_baseline');
IF @BillingExisting IS NOT NULL AND @BillingExisting<>CONVERT(NVARCHAR(10),@BillingBaseline,23)
 THROW 51220,'A different operational demo baseline already exists. No records were replaced.',1;
IF EXISTS(SELECT 1 FROM dbo.apartments a CROSS JOIN(VALUES(N'ELECTRICITY',N'E'),(N'WATER',N'W')) t(type,prefix)
 JOIN dbo.utility_meters m ON m.serial=N'BM-'+t.prefix+N'-'+a.code
 WHERE m.apartment_id<>a.id OR m.type<>t.type)
 THROW 51221,'A proposed demo meter serial belongs to another registration. Review setup manually.',1;
INSERT dbo.utility_meters(apartment_id,type,serial,initial_reading,installed_on,retired_on)
 SELECT a.id,t.type,N'BM-'+t.prefix+N'-'+a.code,0,@BillingBaseline,NULL
 FROM dbo.apartments a CROSS JOIN(VALUES(N'ELECTRICITY',N'E'),(N'WATER',N'W')) t(type,prefix)
 WHERE NOT EXISTS(SELECT 1 FROM dbo.utility_meters m WHERE m.apartment_id=a.id AND m.type=t.type);
DECLARE @InternetCatalog TABLE(ordinal INT NOT NULL,provider NVARCHAR(80),name NVARCHAR(120),
 term_months INT,monthly_price DECIMAL(19,0),description NVARCHAR(500));
INSERT @InternetCatalog VALUES
{catalog};
INSERT dbo.internet_plans(provider,name,term_months,monthly_price,description,active)
 SELECT p.provider,p.name,p.term_months,p.monthly_price,p.description,1 FROM @InternetCatalog p
 WHERE NOT EXISTS(SELECT 1 FROM dbo.internet_plans old
 WHERE old.provider=p.provider AND old.name=p.name AND old.term_months=p.term_months);

-- Only untouched, not-yet-started registrations made by the old helper qualify
-- for this one-time catalog upgrade. Existing customer edits/issued bills win.
UPDATE s SET plan_id=p.id,provider=p.provider,plan_name=p.name,
 term_months=p.term_months,monthly_price=p.monthly_price
 FROM dbo.internet_subscriptions s
 JOIN dbo.apartments a ON a.id=s.apartment_id
 JOIN dbo.internet_plans old ON old.id=s.plan_id
 JOIN @InternetCatalog choice ON choice.ordinal=CONVERT(BIGINT,SUBSTRING(
   HASHBYTES('SHA2_256',CONVERT(VARCHAR(80),N'{random_seed}:'+a.code)),1,4))%{len(PLANS)}
 CROSS APPLY(SELECT TOP(1) current_plan.* FROM dbo.internet_plans current_plan
   WHERE current_plan.provider=choice.provider AND current_plan.name=choice.name
   AND current_plan.term_months=choice.term_months AND current_plan.active=1 ORDER BY current_plan.id) p
 WHERE a.status=N'OCCUPIED' AND s.start_date=@BillingBaseline AND s.end_date IS NULL
 AND @BillingBaseline>CONVERT(DATE,SWITCHOFFSET(SYSDATETIMEOFFSET(),'+07:00'))
 AND s.provider=N'Chưa xác định' AND s.plan_name=old.name AND s.term_months=1 AND s.monthly_price=old.monthly_price
 AND old.provider=N'Chưa xác định' AND old.term_months=1 AND old.active=1
 AND ((old.name=N'BlueMoon Cơ bản' AND old.monthly_price=220000
       AND old.description=N'Gói internet thu qua tòa nhà cho căn hộ tiêu chuẩn.')
   OR (old.name=N'BlueMoon Penthouse' AND old.monthly_price=450000
       AND old.description=N'Gói internet thu qua tòa nhà cho căn penthouse.'))
 AND NOT EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id
   WHERE i.apartment_id=a.id AND f.type=N'INTERNET'
   AND (f.calculation=N'SUBSCRIPTION' OR f.period>=CONVERT(CHAR(7),@BillingBaseline,120)));

INSERT dbo.internet_subscriptions(apartment_id,plan_id,provider,plan_name,term_months,monthly_price,start_date,end_date)
 SELECT a.id,p.id,p.provider,p.name,p.term_months,p.monthly_price,@BillingBaseline,NULL FROM dbo.apartments a
 JOIN @InternetCatalog choice ON choice.ordinal=CONVERT(BIGINT,SUBSTRING(
   HASHBYTES('SHA2_256',CONVERT(VARCHAR(80),N'{random_seed}:'+a.code)),1,4))%{len(PLANS)}
 CROSS APPLY(SELECT TOP(1) current_plan.* FROM dbo.internet_plans current_plan
   WHERE current_plan.provider=choice.provider AND current_plan.name=choice.name
   AND current_plan.term_months=choice.term_months AND current_plan.active=1 ORDER BY current_plan.id) p
 WHERE a.status=N'OCCUPIED'
 AND NOT EXISTS(SELECT 1 FROM dbo.internet_subscriptions s WHERE s.apartment_id=a.id);

-- Hide only the pristine obsolete demo catalog once no registration uses it.
UPDATE p SET active=0 FROM dbo.internet_plans p
 WHERE p.provider=N'Chưa xác định' AND p.term_months=1 AND p.active=1
 AND ((p.name=N'BlueMoon Cơ bản' AND p.monthly_price=220000
       AND p.description=N'Gói internet thu qua tòa nhà cho căn hộ tiêu chuẩn.')
   OR (p.name=N'BlueMoon Penthouse' AND p.monthly_price=450000
       AND p.description=N'Gói internet thu qua tòa nhà cho căn penthouse.'))
 AND NOT EXISTS(SELECT 1 FROM dbo.internet_subscriptions s WHERE s.plan_id=p.id);
IF @BillingExisting IS NULL
 EXEC sys.sp_addextendedproperty @name=N'bluemoon_billing_demo_baseline',@value=N'{baseline}';
"""


def sql_text(value: str) -> str:
    return "N'" + value.replace("'", "''") + "'"


def to_sql(as_of: date, random_seed: int = DEFAULT_RANDOM_SEED) -> str:
    return """/* Explicit optional demo setup. Requires a previously seeded BlueMoon building.
Preserves existing custom meters, plans, subscriptions, all tariffs and finance.
Initial zero readings describe the FUTURE demo baseline, never historic usage.
No invoices are issued. Configure the actual applicable tariffs in the app.
Run with sqlcmd -f 65001 -b -d <application_database>. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
 THROW 51220,'Select the application database before initializing demo billing.',1;
BEGIN TRY
BEGIN TRANSACTION;
DECLARE @BillingLock INT;
EXEC @BillingLock=sys.sp_getapplock @Resource=N'bluemoon-demo-seed',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
IF @BillingLock<0 THROW 51220,'Could not lock the operational demo setup.',1;
IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_demo_seed'
 AND CONVERT(NVARCHAR(200),value) LIKE N'bluemoon-demo-v%')
 THROW 51220,'This helper only initializes a building explicitly loaded by the demo seed.',1;
IF (SELECT COUNT(*) FROM dbo.apartments)<>194 OR EXISTS(SELECT 1 FROM dbo.apartments
 WHERE TRY_CONVERT(INT,code) IS NULL OR NOT((floor BETWEEN 6 AND 29 AND apartment_type=N'STANDARD' AND code=CONVERT(NVARCHAR(30),floor*100+TRY_CONVERT(INT,RIGHT(code,2))) AND TRY_CONVERT(INT,RIGHT(code,2)) BETWEEN 1 AND 8)
 OR (floor=30 AND apartment_type=N'PRESIDENTIAL' AND code IN(N'3001',N'3002'))))
 THROW 51220,'The building layout differs from the demo. Initialize its meters and plans through the app.',1;
""" + setup_body(as_of, random_seed) + """
COMMIT TRANSACTION;
PRINT N'PASS: prospective demo meters and Internet subscriptions initialized; custom records and financial history preserved. Tariffs were not created.';
SELECT N'utility_meters' AS table_name,COUNT_BIG(*) AS record_count FROM dbo.utility_meters
UNION ALL SELECT N'internet_plans',COUNT_BIG(*) FROM dbo.internet_plans
UNION ALL SELECT N'internet_subscriptions',COUNT_BIG(*) FROM dbo.internet_subscriptions;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
 THROW;
END CATCH;
GO
"""


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True,
                        help="Original demo as-of date; operational baseline starts the next month.")
    parser.add_argument("--random-seed", type=int, default=DEFAULT_RANDOM_SEED)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[2] / ".run" / "demo-seed" / "operational.sql")
    args = parser.parse_args()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(to_sql(args.as_of, args.random_seed), encoding="utf-8")
    print(f"Generated {args.output}; prospective baseline {next_month(args.as_of)}. No database was changed.")


if __name__ == "__main__":
    main()
