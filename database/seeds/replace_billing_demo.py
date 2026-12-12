"""Sinh giao dịch SQL thay dữ liệu thu phí cũ đã nhận diện chính xác và kiểm tra bảo toàn dữ liệu còn lại.

Generate a transaction for review; running this Python program does not connect
to or change a database. Existing non-utility records and the Internet catalog
are retained. The PowerShell wrapper executes the generated transaction.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import date
from pathlib import Path

from generate_demo import build, literal
from operational_setup import LEGACY_PLANS
from historical_billing import build_billing_history, sql_body
from operational_setup import next_month


UTILITY_TYPES = "N'ELECTRICITY',N'WATER',N'INTERNET'"
REPLACEMENT_PROPERTY = "bluemoon_billing_demo_replacement"
FINGERPRINT_PROPERTY = "bluemoon_billing_demo_fingerprint"


def expected_table(name: str, columns: list[tuple[str, str]], rows: list[dict]) -> str:
    """Use explicit SQL types and small batches, including for an empty list."""
    statements = [f"DECLARE @{name} TABLE(" + ",".join(f"{key} {kind}" for key, kind in columns) + ");"]
    keys = [key for key, _ in columns]
    for start in range(0, len(rows), 300):
        statements.append(f"INSERT @{name} VALUES\n" + ",\n".join(
            "(" + ",".join(literal(row.get(key)) for key in keys) + ")"
            for row in rows[start:start + 300]) + ";")
    return "\n".join(statements)


def fingerprint_sql(target: str, *, protected: bool) -> str:
    """Canonical row order makes the check independent of query execution plans.

    Keep IDs and all persisted columns. In particular, protected records include
    token hashes without ever returning their contents in the script's output.
    """
    if protected:
        queries = {
            "users": "SELECT * FROM dbo.bm_users ORDER BY id",
            "tokens": "SELECT * FROM dbo.auth_tokens ORDER BY hash",
            "apartments": "SELECT * FROM dbo.apartments ORDER BY id",
            "residents": "SELECT * FROM dbo.residents ORDER BY id",
            "residency_events": "SELECT * FROM dbo.residency_events ORDER BY id",
            "vehicles": "SELECT * FROM dbo.vehicles ORDER BY id",
            "donation_campaigns": "SELECT * FROM dbo.donation_campaigns ORDER BY id",
            "donations": "SELECT * FROM dbo.donations ORDER BY id",
            "fees": f"SELECT * FROM dbo.fees WHERE type NOT IN({UTILITY_TYPES}) ORDER BY id",
            "invoices": f"SELECT i.* FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type NOT IN({UTILITY_TYPES}) ORDER BY i.id",
            "payments": f"SELECT p.* FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type NOT IN({UTILITY_TYPES}) ORDER BY p.id",
            "plans": "SELECT * FROM dbo.internet_plans ORDER BY id",
            # Existing/custom tariffs are retained; historical demo tariffs are
            # excluded only because this transaction adds those rows.
            "tariffs": "SELECT t.* FROM dbo.utility_tariffs t WHERE NOT EXISTS(SELECT 1 FROM @NewTariffNames n WHERE n.name=t.name AND n.type=t.type) ORDER BY t.id",
        }
    else:
        queries = {
            "fees": f"SELECT * FROM dbo.fees WHERE type IN({UTILITY_TYPES}) ORDER BY id",
            "invoices": f"SELECT i.* FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES}) ORDER BY i.id",
            "payments": f"SELECT p.* FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES}) ORDER BY p.id",
            "meters": "SELECT * FROM dbo.utility_meters ORDER BY id",
            "batches": "SELECT * FROM dbo.utility_batches ORDER BY id",
            "readings": "SELECT * FROM dbo.utility_readings ORDER BY id",
            "subscriptions": "SELECT * FROM dbo.internet_subscriptions ORDER BY id",
            "plans": "SELECT * FROM dbo.internet_plans ORDER BY id",
            "tariffs": "SELECT * FROM dbo.utility_tariffs ORDER BY id",
        }
    projection = ",\n".join(f"JSON_QUERY(({query} FOR JSON PATH,INCLUDE_NULL_VALUES)) AS [{key}]"
                             for key, query in queries.items())
    return f"SELECT {target}=CONVERT(NVARCHAR(64),HASHBYTES('SHA2_256',CONVERT(VARBINARY(MAX),(SELECT\n{projection}\nFOR JSON PATH,WITHOUT_ARRAY_WRAPPER))),2);"


def to_sql(as_of: date, random_seed: int = 1082026) -> str:
    legacy = build(as_of, random_seed, legacy_billing=True)
    history = build_billing_history(as_of, legacy["apartments"], random_seed)
    old_fees = [row for row in legacy["fees"] if row["type"] in ("ELECTRICITY", "WATER", "INTERNET")]
    old_keys = {row["business_key"] for row in old_fees}
    old_invoices = [row for row in legacy["invoices"] if row["fee_key"] in old_keys]
    digest = hashlib.sha256(json.dumps(history, ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")).hexdigest()
    marker = f"billing-history-v1:{as_of}:{random_seed}:{digest}"
    statements = [f"""/* Generated by database/seeds/replace_billing_demo.py.
Explicit replacement authorized for OLD DEMO electricity/water/Internet records.
The complete transaction either passes all origin/preservation checks or rolls back.
Related payments on those old demo invoices are replaced together with the bills.
Apartments, residents, vehicles, accounts, tokens, other fees/receipts and existing
Internet plan IDs/custom tariffs are preserved. This is not a production migration.
Original demo as-of {as_of}; deterministic seed {random_seed}.
Run with sqlcmd -f 65001 -b -d <application_database>. */
SET NOCOUNT ON; SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN(N'master',N'model',N'msdb',N'tempdb')
 THROW 51230,'Select the application database before replacing demo billing.',1;
BEGIN TRY
BEGIN TRANSACTION;
DECLARE @ReplacementLock INT;
EXEC @ReplacementLock=sys.sp_getapplock @Resource=N'bluemoon-demo-seed',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
IF @ReplacementLock<0 THROW 51230,'Could not lock the demo replacement.',1;
DECLARE @ReplacementMarker NVARCHAR(200)={literal(marker)};
DECLARE @ExistingReplacement NVARCHAR(200)=(SELECT CONVERT(NVARCHAR(200),value) FROM sys.extended_properties WHERE class=0 AND name=N'{REPLACEMENT_PROPERTY}');
DECLARE @ScopeBefore NVARCHAR(64),@ScopeAfter NVARCHAR(64),@ProtectedBefore NVARCHAR(64),@ProtectedAfter NVARCHAR(64);
DECLARE @Collector NVARCHAR(120)=COALESCE((SELECT TOP(1) full_name FROM dbo.bm_users ORDER BY id),N'Ban quản lý');
{fingerprint_sql('@ScopeBefore', protected=False)}
IF @ExistingReplacement IS NOT NULL
BEGIN
 IF @ExistingReplacement<>@ReplacementMarker
  THROW 51231,'A different replacement dataset is already installed. No rows were changed.',1;
 IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name=N'{FINGERPRINT_PROPERTY}' AND CONVERT(NVARCHAR(64),value)=@ScopeBefore)
  THROW 51231,'Installed utility demo records have changed; replacement rerun refused.',1;
 COMMIT TRANSACTION;
 PRINT N'PASS: identical replacement already installed; no rows changed.';
 RETURN;
END;
IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_demo_seed'
 AND CONVERT(NVARCHAR(200),value) LIKE N'bluemoon-demo-v%:{as_of}:%')
 THROW 51232,'The original demo marker/date is missing or different. No rows were changed.',1;
IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_billing_demo_baseline'
 AND CONVERT(NVARCHAR(10),value)=N'{next_month(as_of)}')
 THROW 51232,'The prospective helper baseline differs; do not replace custom billing.',1;
"""]
    statements.append(expected_table("Layout", [("code", "NVARCHAR(30)"), ("floor", "INT"), ("area", "DECIMAL(12,2)"), ("apartment_type", "NVARCHAR(20)")], legacy["apartments"]))
    fee_columns = [("business_key", "NVARCHAR(200)"), ("name", "NVARCHAR(120)"), ("type", "NVARCHAR(25)"),
                   ("calculation", "NVARCHAR(15)"), ("unit_price", "DECIMAL(19,0)"), ("period", "NVARCHAR(7)"),
                   ("due_date", "DATE"), ("mandatory", "BIT"), ("description", "NVARCHAR(1000)"), ("active", "BIT")]
    statements.append(expected_table("OldFees", fee_columns, old_fees))
    statements.append(expected_table("OldInvoices", [("fee_key", "NVARCHAR(200)"), ("apartment_code", "NVARCHAR(30)"), ("amount", "DECIMAL(19,0)")], old_invoices))
    statements.append(expected_table("OldMeters", [("apartment_code", "NVARCHAR(30)"), ("type", "NVARCHAR(25)"), ("serial", "NVARCHAR(60)"),
                                                   ("initial_reading", "DECIMAL(18,3)"), ("installed_on", "DATE")], legacy["utility_meters"]))
    statements.append(expected_table("OldSubscriptions", [("apartment_code", "NVARCHAR(30)"), ("provider", "NVARCHAR(80)"), ("plan_name", "NVARCHAR(120)"),
                                                          ("term_months", "INT"), ("monthly_price", "DECIMAL(19,0)"), ("start_date", "DATE")], legacy["internet_subscriptions"]))
    old_catalog = {(p["provider"], p["name"], p["term_months"]): p for p in LEGACY_PLANS}
    catalog = [dict(p, legacy_description=old_catalog[(p["provider"], p["name"], p["term_months"])]["description"])
               for p in history["internet_plans"]]
    statements.append(expected_table("Catalog", [("provider", "NVARCHAR(80)"), ("name", "NVARCHAR(120)"), ("term_months", "INT"), ("monthly_price", "DECIMAL(19,0)"),
                                                ("description", "NVARCHAR(500)"), ("active", "BIT"), ("legacy_description", "NVARCHAR(500)")], catalog))
    statements.append(expected_table("NewTariffNames", [("type", "NVARCHAR(25)"), ("name", "NVARCHAR(120)")], history["utility_tariffs"]))
    fee_projection = ",".join(key for key, _ in fee_columns)
    statements.append(f"""
IF EXISTS(SELECT code,floor,area,apartment_type FROM @Layout EXCEPT SELECT code,floor,area,apartment_type FROM dbo.apartments)
 OR EXISTS(SELECT code,floor,area,apartment_type FROM dbo.apartments EXCEPT SELECT code,floor,area,apartment_type FROM @Layout)
 THROW 51233,'Building layout does not match the original demo.',1;
IF EXISTS(SELECT {fee_projection} FROM @OldFees EXCEPT SELECT {fee_projection} FROM dbo.fees WHERE type IN({UTILITY_TYPES}))
 OR EXISTS(SELECT {fee_projection} FROM dbo.fees WHERE type IN({UTILITY_TYPES}) EXCEPT SELECT {fee_projection} FROM @OldFees)
 THROW 51234,'Utility fee records are not exactly the original demo MANUAL fees; custom data was not replaced.',1;
IF EXISTS(SELECT fee_key,apartment_code,amount FROM @OldInvoices EXCEPT SELECT f.business_key,a.code,i.amount FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id JOIN dbo.apartments a ON a.id=i.apartment_id WHERE f.type IN({UTILITY_TYPES}))
 OR EXISTS(SELECT f.business_key,a.code,i.amount FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id JOIN dbo.apartments a ON a.id=i.apartment_id WHERE f.type IN({UTILITY_TYPES}) EXCEPT SELECT fee_key,apartment_code,amount FROM @OldInvoices)
 OR EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES}) AND i.billing_details<>N'')
 THROW 51234,'Utility invoices include additions or changed amounts/snapshots; custom data was not replaced.',1;
-- Staff may have collected additional money on an old demo bill. Those receipts
-- belong to the explicitly replaced bill, but every existing balance must agree.
IF EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id
 OUTER APPLY(SELECT COALESCE(SUM(p.amount),0) amount FROM dbo.payments p WHERE p.invoice_id=i.id) p
 WHERE f.type IN({UTILITY_TYPES}) AND (i.paid_amount<>p.amount OR i.paid_amount>i.amount
 OR i.status<>CASE WHEN i.paid_amount=0 THEN N'UNPAID' WHEN i.paid_amount=i.amount THEN N'PAID' ELSE N'PARTIAL' END))
 THROW 51234,'Existing utility receipt totals are inconsistent; no rows were changed.',1;
IF EXISTS(SELECT 1 FROM dbo.utility_batches) OR EXISTS(SELECT 1 FROM dbo.utility_readings)
 THROW 51235,'Real/custom meter batches or readings already exist; replacement refused.',1;
IF EXISTS(SELECT apartment_code,type,serial,initial_reading,installed_on FROM @OldMeters
 EXCEPT SELECT a.code,m.type,m.serial,m.initial_reading,m.installed_on FROM dbo.utility_meters m JOIN dbo.apartments a ON a.id=m.apartment_id WHERE m.retired_on IS NULL)
 OR EXISTS(SELECT a.code,m.type,m.serial,m.initial_reading,m.installed_on FROM dbo.utility_meters m JOIN dbo.apartments a ON a.id=m.apartment_id
 EXCEPT SELECT apartment_code,type,serial,initial_reading,installed_on FROM @OldMeters)
 OR EXISTS(SELECT 1 FROM dbo.utility_meters WHERE retired_on IS NOT NULL)
 THROW 51235,'A meter was added, edited or retired; replacement refused.',1;
IF EXISTS(SELECT apartment_code,provider,plan_name,term_months,monthly_price,start_date FROM @OldSubscriptions
 EXCEPT SELECT a.code,s.provider,s.plan_name,s.term_months,s.monthly_price,s.start_date FROM dbo.internet_subscriptions s JOIN dbo.apartments a ON a.id=s.apartment_id WHERE s.end_date IS NULL)
 OR EXISTS(SELECT a.code,s.provider,s.plan_name,s.term_months,s.monthly_price,s.start_date FROM dbo.internet_subscriptions s JOIN dbo.apartments a ON a.id=s.apartment_id
 EXCEPT SELECT apartment_code,provider,plan_name,term_months,monthly_price,start_date FROM @OldSubscriptions)
 OR EXISTS(SELECT 1 FROM dbo.internet_subscriptions s JOIN dbo.internet_plans p ON p.id=s.plan_id
 WHERE s.end_date IS NOT NULL OR s.provider<>p.provider OR s.plan_name<>p.name OR s.term_months<>p.term_months OR s.monthly_price<>p.monthly_price)
 THROW 51236,'An Internet registration was added/edited/stopped; replacement refused.',1;
IF EXISTS(SELECT 1 FROM @Catalog c OUTER APPLY(SELECT COUNT(*) n FROM dbo.internet_plans p
 WHERE p.provider=c.provider AND p.name=c.name AND p.term_months=c.term_months AND p.monthly_price=c.monthly_price
 AND (p.description=c.description OR p.description=c.legacy_description) AND p.active=c.active) p WHERE p.n<>1)
 THROW 51236,'The expected third-party demo catalog was edited or is ambiguous; replacement refused.',1;
IF EXISTS(SELECT 1 FROM dbo.utility_tariffs t JOIN @NewTariffNames n ON n.type=t.type AND n.name=t.name)
 THROW 51236,'A historical demo tariff name is already in use; existing tariffs were preserved.',1;
{fingerprint_sql('@ProtectedBefore', protected=True)}
DECLARE @OldFeeCount BIGINT=(SELECT COUNT_BIG(*) FROM dbo.fees WHERE type IN({UTILITY_TYPES}));
DECLARE @OldInvoiceCount BIGINT=(SELECT COUNT_BIG(*) FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES}));
DECLARE @OldPaymentCount BIGINT=(SELECT COUNT_BIG(*) FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES}));
DELETE p FROM dbo.payments p JOIN dbo.invoices i ON i.id=p.invoice_id JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES});
DELETE i FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.type IN({UTILITY_TYPES});
DELETE dbo.fees WHERE type IN({UTILITY_TYPES});
DELETE dbo.internet_subscriptions;
DELETE dbo.utility_meters;
""")
    statements.append(sql_body(history))
    statements.append(f"""
{fingerprint_sql('@ProtectedAfter', protected=True)}
IF @ProtectedBefore<>@ProtectedAfter
 THROW 51237,'Protected non-utility/catalog/tariff data changed; transaction rolled back.',1;
IF EXISTS(SELECT 1 FROM dbo.fees WHERE type IN({UTILITY_TYPES}) AND calculation=N'MANUAL')
 THROW 51237,'An obsolete MANUAL utility fee remains.',1;
IF EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id
 OUTER APPLY(SELECT COALESCE(SUM(p.amount),0) amount FROM dbo.payments p WHERE p.invoice_id=i.id) p
 WHERE f.type IN({UTILITY_TYPES}) AND (i.paid_amount<>p.amount OR i.paid_amount>i.amount
 OR i.status<>CASE WHEN i.paid_amount=0 THEN N'UNPAID' WHEN i.paid_amount=i.amount THEN N'PAID' ELSE N'PARTIAL' END))
 THROW 51237,'Generated utility invoice/receipt totals are inconsistent.',1;
{fingerprint_sql('@ScopeAfter', protected=False)}
EXEC sys.sp_addextendedproperty @name=N'{REPLACEMENT_PROPERTY}',@value=@ReplacementMarker;
EXEC sys.sp_addextendedproperty @name=N'{FINGERPRINT_PROPERTY}',@value=@ScopeAfter;
EXEC sys.sp_updateextendedproperty @name=N'bluemoon_billing_demo_baseline',@value=N'2026-07-01';
COMMIT TRANSACTION;
PRINT N'PASS: legacy demo utility bills replaced; protected business records and catalog IDs preserved.';
SELECT @OldFeeCount AS replaced_old_fees,@OldInvoiceCount AS replaced_old_invoices,@OldPaymentCount AS replaced_old_receipts;
SELECT f.type,f.calculation,COUNT(DISTINCT f.id) AS fee_count,COUNT_BIG(i.id) AS invoice_count,
 SUM(i.amount) AS assessed,SUM(i.paid_amount) AS collected
 FROM dbo.fees f LEFT JOIN dbo.invoices i ON i.fee_id=f.id
 WHERE f.type IN({UTILITY_TYPES}) GROUP BY f.type,f.calculation ORDER BY f.type;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
 THROW;
END CATCH;
GO
""")
    return "\n".join(statements)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True,
                        help="Original seed as-of date; must match the database marker.")
    parser.add_argument("--random-seed", type=int, default=1082026)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[2] / ".run" / "demo-seed" / "replace-billing.sql")
    args = parser.parse_args()
    result = to_sql(args.as_of, args.random_seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(result, encoding="utf-8")
    print(f"Generated {args.output}. No database was changed.")


if __name__ == "__main__":
    main()
