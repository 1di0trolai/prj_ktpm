"""Tạo lịch sử ghi số, hóa đơn và thu tiền theo biểu giá lũy tiến cùng chu kỳ internet đã đăng ký.

Prices and consumption are assignment fixtures, not official provider tariffs.
No database is opened here. ``sql_body`` resolves identity references at insertion time.
"""
from __future__ import annotations

import calendar
import hashlib
import json
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from operational_setup import DEFAULT_RANDOM_SEED, PLANS, TABLES, plan_index

SERVICE_START = date(2026, 7, 1)
UTILITY_TYPES = {"ELECTRICITY", "WATER", "INTERNET"}
TARIFFS = [
    dict(type="ELECTRICITY", name="Điện sinh hoạt · biểu giá 07/2026",
         effective_from=SERVICE_START, vat_percent=8, other_fee_percent=0,
         tiers=[dict(upperLimit=50, unitPrice=1984), dict(upperLimit=100, unitPrice=2050),
                dict(upperLimit=200, unitPrice=2380), dict(upperLimit=300, unitPrice=2998),
                dict(upperLimit=400, unitPrice=3350), dict(upperLimit=None, unitPrice=3460)]),
    dict(type="WATER", name="Nước sinh hoạt · biểu giá 07/2026",
         effective_from=SERVICE_START, vat_percent=5, other_fee_percent=10,
         tiers=[dict(upperLimit=10, unitPrice=8500), dict(upperLimit=20, unitPrice=9900),
                dict(upperLimit=30, unitPrice=16000), dict(upperLimit=None, unitPrice=27000)]),
]


def months_through(as_of: date) -> list[date]:
    result, current = [], SERVICE_START
    while current <= as_of:
        result.append(current)
        current = date(current.year + (current.month == 12), current.month % 12 + 1, 1)
    return result


def stable_number(seed: int, *keys: object) -> int:
    return int.from_bytes(hashlib.sha256(":".join(map(str, (seed, *keys))).encode()).digest()[:8], "big")


def charge(tariff: dict, usage: Decimal | int) -> dict:
    """Match BillingService.charge: independently HALF_UP round raw net and taxes."""
    remaining, previous, raw = Decimal(usage), Decimal(0), Decimal(0)
    for tier in tariff["tiers"]:
        if remaining <= 0:
            break
        upper = tier["upperLimit"]
        take = remaining if upper is None else min(remaining, Decimal(upper) - previous)
        raw += take * Decimal(tier["unitPrice"])
        remaining -= take
        if upper is not None:
            previous = Decimal(upper)
    money = lambda value: int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))
    net = money(raw)
    vat = money(raw * Decimal(tariff["vat_percent"]) / 100)
    other = money(raw * Decimal(tariff["other_fee_percent"]) / 100)
    return dict(net=net, vat=vat, other=other, total=net + vat + other)


def json_text(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), default=lambda d: float(d))


def build_billing_history(as_of: date, apartments: list[dict], random_seed: int = DEFAULT_RANDOM_SEED) -> dict:
    """Return rows keyed by business keys, never by guessed database identity values.

    Current occupied apartments receive a deterministic plan. All apartments have
    both meters, including zero consumption for vacant apartments. The current
    month's meter sample closes on as_of, clearly identified as a partial month.
    Internet publication includes every cycle beginning in each calendar bucket,
    exactly as BillingService.internetDraft (July has TWO 30-day cycle starts).
    """
    data = {table: [] for table in [*TABLES, "fees", "invoices", "payments"]}
    data["as_of"] = as_of
    data["random_seed"] = random_seed
    data["apartments"] = apartments
    tariffs = []
    for source in TARIFFS:
        tariff = {**source, "tariff_key": source["type"] + "|2026-07-01"}
        tariff["tiers_json"] = json_text(tariff["tiers"])
        tariffs.append(tariff)
    data["utility_tariffs"] = tariffs
    data["internet_plans"] = [dict(p, plan_key=f"{p['provider']}|{p['name']}|{p['term_months']}") for p in PLANS]
    for apartment in apartments:
        code = apartment["code"]
        for kind, prefix in (("ELECTRICITY", "E"), ("WATER", "W")):
            data["utility_meters"].append(dict(apartment_code=code, type=kind, serial=f"BM-{prefix}-{code}",
                                                 initial_reading=0, installed_on=SERVICE_START, retired_on=None))
        if apartment["status"] == "OCCUPIED":
            plan = data["internet_plans"][plan_index(code, random_seed)]
            data["internet_subscriptions"].append(dict(apartment_code=code, plan_key=plan["plan_key"],
                subscription_key=code + "|2026-07-01", plan_name=plan["name"], provider=plan["provider"],
                term_months=plan["term_months"], monthly_price=plan["monthly_price"], start_date=SERVICE_START, end_date=None))
    if as_of < SERVICE_START:
        return data

    apartments_by_code = {a["code"]: a for a in apartments}

    def invoice(fee: dict, apartment: dict, details: dict, issued_on: date, **references) -> None:
        amount = details["total"]
        row = dict(fee_key=fee["business_key"], apartment_code=apartment["code"], amount=amount,
                   paid_amount=0, status="UNPAID", version=0, billing_details=json_text(details), **references)
        data["invoices"].append(row)
        if amount == 0:
            return
        draw = stable_number(random_seed, fee["business_key"], apartment["code"], "payment") % 100
        current = fee["period"] == as_of.strftime("%Y-%m")
        full = 36 if current else 86
        received = amount if draw < full else (amount * 4 // 10 // 1000) * 1000 if draw < full + 10 else 0
        if not received:
            return
        # Meter bills are paid after the measured closing, sometimes in the next
        # month. As-of-day payments are allowed; future receipts are never made.
        delay = stable_number(random_seed, fee["business_key"], apartment["code"], "delay") % 13
        paid_on = min(as_of, issued_on + timedelta(days=delay))
        if issued_on > as_of:
            return
        parts = [received]
        if received > 10000 and draw % 7 == 0:
            first = received // 2 // 1000 * 1000
            parts = [first, received - first]
        for part, value in enumerate(parts):
            day = min(as_of, paid_on + timedelta(days=part * 2))
            key = f"{fee['type']}:{fee['period']}:{apartment['code']}:{part}"
            receipt = "BM-UTIL-" + hashlib.sha256(key.encode()).hexdigest()[:24].upper()
            data["payments"].append(dict(fee_key=fee["business_key"], apartment_code=apartment["code"],
                amount=value, method="BANK_TRANSFER" if draw % 5 else "CASH",
                payer_name=apartment.get("owner_name") or "Chủ căn hộ " + apartment["code"],
                paid_at=f"{day.isoformat()}T00:00:00+07:00", note=f"Thu cước kỳ {fee['period']}.", receipt_number=receipt))
        row["paid_amount"] = received
        row["status"] = "PAID" if received == amount else "PARTIAL"

    previous_values = {m["serial"]: Decimal(m["initial_reading"]) for m in data["utility_meters"]}
    for month in months_through(as_of):
        period = month.strftime("%Y-%m")
        close = min(as_of, month.replace(day=calendar.monthrange(month.year, month.month)[1]))
        partial = close.day < calendar.monthrange(month.year, month.month)[1]
        for tariff in tariffs:
            kind, key = tariff["type"], f"{tariff['type']}|{period}"
            fee = dict(name=("Tiền điện " if kind == "ELECTRICITY" else "Tiền nước ") + period,
                type=kind, calculation="METERED", unit_price=0, period=period, due_date=close + timedelta(days=10),
                mandatory=True, description=(f"Chỉ số chốt đến {close.isoformat()} (kỳ hiện tại chưa đủ tháng)." if partial
                    else "Tính từ chỉ số công tơ đã chốt và biểu giá bậc thang."), active=True, business_key=key)
            data["fees"].append(fee)
            stamp = close.isoformat() + "T00:00:00+07:00"
            data["utility_batches"].append(dict(type=kind, period=period, batch_key=key, tariff_key=tariff["tariff_key"],
                due_date=fee["due_date"], status="PUBLISHED", fee_key=key, created_at=stamp, published_at=stamp, version=0))
            for meter in data["utility_meters"]:
                if meter["type"] != kind:
                    continue
                apartment = apartments_by_code[meter["apartment_code"]]
                seed = stable_number(random_seed, apartment["code"], kind, period)
                if apartment["status"] != "OCCUPIED":
                    usage = Decimal(0)
                elif kind == "ELECTRICITY":
                    usage = Decimal((600 + seed % 700) if apartment.get("apartment_type") == "PRESIDENTIAL" else 110 + seed % 340)
                else:
                    usage = Decimal((25000 + seed % 35000) if apartment.get("apartment_type") == "PRESIDENTIAL" else 6000 + seed % 24000) / 1000
                if partial:
                    usage = (usage * close.day / calendar.monthrange(month.year, month.month)[1]).quantize(Decimal(".001"), rounding=ROUND_HALF_UP)
                previous = previous_values[meter["serial"]]
                current = previous + usage
                previous_values[meter["serial"]] = current
                data["utility_readings"].append(dict(batch_key=key, meter_serial=meter["serial"], previous_value=previous, current_value=current))
                details = dict(kind="METERED", period=period, type=kind,
                    tariff=dict(id=0, name=tariff["name"], tiers=tariff["tiers"], vatPercent=tariff["vat_percent"], otherFeePercent=tariff["other_fee_percent"]),
                    readings=[dict(serial=meter["serial"], previousValue=previous, currentValue=current, usage=usage)],
                    usage=usage, **charge(tariff, usage))
                invoice(fee, apartment, details, close, tariff_key=tariff["tariff_key"])

        internet_key = "INTERNET|" + period
        internet_fee = dict(name="Internet " + period, type="INTERNET", calculation="SUBSCRIPTION", unit_price=0,
            period=period, due_date=month.replace(day=25), mandatory=True,
            description="Tòa nhà thu hộ nhà cung cấp: thanh toán đủ chu kỳ 30/90/180/360 ngày khi chu kỳ bắt đầu.", active=True, business_key=internet_key)
        next_month = date(month.year + (month.month == 12), month.month % 12 + 1, 1)
        for subscription in data["internet_subscriptions"]:
            days = subscription["term_months"] * 30
            elapsed = (month - subscription["start_date"]).days
            start = subscription["start_date"] + timedelta(days=((max(0, elapsed) + days - 1) // days) * days)
            segments = []
            while start < next_month:
                segments.append(dict(subscriptionId=0, planId=0, planName=subscription["plan_name"], provider=subscription["provider"],
                    termMonths=subscription["term_months"], monthlyPrice=subscription["monthly_price"], startDate=start.isoformat(),
                    endDate=(start + timedelta(days=days)).isoformat(), days=days, amount=subscription["monthly_price"] * subscription["term_months"]))
                start += timedelta(days=days)
            if not segments:
                continue
            total = sum(s["amount"] for s in segments)
            details = dict(kind="SUBSCRIPTION", billingMode="PREPAID_CYCLE", period=period, type="INTERNET",
                apartmentCode=subscription["apartment_code"], planNames=subscription["plan_name"], providers=subscription["provider"],
                cycles=len(segments), days=sum(s["days"] for s in segments), segments=segments, net=total, total=total)
            invoice(internet_fee, apartments_by_code[subscription["apartment_code"]], details, month,
                    subscription_key=subscription["subscription_key"], plan_key=subscription["plan_key"])
        if any(i["fee_key"] == internet_key for i in data["invoices"]):
            data["fees"].append(internet_fee)
    return data


def literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, Decimal)):
        return str(value)
    if isinstance(value, date):
        value = value.isoformat()
    return "N'" + str(value).replace("'", "''") + "'"


def insert(table: str, columns: list[str], rows: list[dict], joins: str = "", select: str = "") -> str:
    statements = []
    for start in range(0, len(rows), 200):
        values = ",\n".join("(" + ",".join(literal(row[col]) for col in columns) + ")" for row in rows[start:start + 200])
        if joins:
            statements.append(f"INSERT dbo.{table} {select}\nFROM (VALUES\n{values}\n) v({','.join(columns)}) {joins};")
        else:
            statements.append(f"INSERT dbo.{table} ({','.join(columns)}) VALUES\n{values};")
    return "\n".join(statements)


def sql_body(data: dict, include_fees: bool = True) -> str:
    """Insert complete history inside the caller's guarded transaction.

    Requires @Collector NVARCHAR(120). Uses the first existing user as creator;
    a published utility batch cannot honestly exist without a management account.
    """
    sql = ["DECLARE @BillingCreator BIGINT=(SELECT TOP(1) id FROM dbo.bm_users ORDER BY id);\n"
           "IF @BillingCreator IS NULL THROW 51230,'Create a management account before loading published billing history.',1;"]
    if include_fees:
        sql.append(insert("fees", ["name", "type", "calculation", "unit_price", "period", "due_date", "mandatory", "description", "active", "business_key"], data["fees"]))
    sql.append(insert("utility_tariffs", ["type", "name", "effective_from", "tiers_json", "vat_percent", "other_fee_percent"], data["utility_tariffs"]))
    sql.append(insert("utility_meters", ["apartment_code", "type", "serial", "initial_reading", "installed_on", "retired_on"], data["utility_meters"],
        "JOIN dbo.apartments a ON a.code=v.apartment_code", "(apartment_id,type,serial,initial_reading,installed_on,retired_on) SELECT a.id,v.type,v.serial,v.initial_reading,v.installed_on,v.retired_on"))
    sql.append(insert("internet_plans", ["name", "provider", "term_months", "monthly_price", "description", "active"], data["internet_plans"],
        "WHERE NOT EXISTS(SELECT 1 FROM dbo.internet_plans p WHERE p.provider=v.provider AND p.name=v.name AND p.term_months=v.term_months)",
        "(name,provider,term_months,monthly_price,description,active) SELECT v.name,v.provider,v.term_months,v.monthly_price,v.description,v.active"))
    sql.append(insert("internet_subscriptions", ["apartment_code", "plan_name", "provider", "term_months", "monthly_price", "start_date", "end_date"], data["internet_subscriptions"],
        "JOIN dbo.apartments a ON a.code=v.apartment_code JOIN dbo.internet_plans p ON p.provider=v.provider AND p.name=v.plan_name AND p.term_months=v.term_months",
        "(apartment_id,plan_id,provider,plan_name,term_months,monthly_price,start_date,end_date) SELECT a.id,p.id,v.provider,v.plan_name,v.term_months,v.monthly_price,v.start_date,v.end_date"))
    batches = [{**b, "tariff_name": next(t["name"] for t in data["utility_tariffs"] if t["tariff_key"] == b["tariff_key"])} for b in data["utility_batches"]]
    sql.append(insert("utility_batches", ["type", "period", "tariff_name", "due_date", "status", "fee_key", "created_at", "published_at", "version"], batches,
        "JOIN dbo.utility_tariffs t ON t.type=v.type AND t.name=v.tariff_name AND t.effective_from=N'2026-07-01' JOIN dbo.fees f ON f.business_key=v.fee_key",
        "(type,period,tariff_id,due_date,status,fee_id,created_by,created_at,published_at,version) SELECT v.type,v.period,t.id,v.due_date,v.status,f.id,@BillingCreator,v.created_at,v.published_at,v.version"))
    sql.append(insert("utility_readings", ["batch_key", "meter_serial", "previous_value", "current_value"], data["utility_readings"],
        "JOIN dbo.utility_meters m ON m.serial=v.meter_serial JOIN dbo.utility_batches b ON b.type=m.type AND b.type+N'|'+b.period=v.batch_key",
        "(batch_id,meter_id,previous_value,current_value) SELECT b.id,m.id,v.previous_value,v.current_value"))
    # Persist immutable snapshots with the actual new identity values, never ids
    # from a different database or guesses based on insertion order.
    utility_invoices = [i for i in data["invoices"] if "tariff_key" in i]
    sql.append(insert("invoices", ["fee_key", "apartment_code", "amount", "paid_amount", "status", "version", "billing_details"], utility_invoices,
        "JOIN dbo.fees f ON f.business_key=v.fee_key JOIN dbo.apartments a ON a.code=v.apartment_code JOIN dbo.utility_batches b ON b.fee_id=f.id",
        "(fee_id,apartment_id,amount,paid_amount,status,version,billing_details) SELECT f.id,a.id,v.amount,v.paid_amount,v.status,v.version,JSON_MODIFY(v.billing_details,'$.tariff.id',b.tariff_id)"))
    internet_invoices = [i for i in data["invoices"] if "subscription_key" in i]
    # A 30-day contract can have two starts in a calendar month. Resolve every
    # segment, not only [0], so rerunning publication cannot bill July31 twice.
    snapshot = "JSON_MODIFY(JSON_MODIFY(v.billing_details,'$.segments[0].subscriptionId',s.id),'$.segments[0].planId',s.plan_id)"
    snapshot = f"CASE WHEN JSON_VALUE(v.billing_details,'$.segments[1].startDate') IS NULL THEN {snapshot} ELSE JSON_MODIFY(JSON_MODIFY({snapshot},'$.segments[1].subscriptionId',s.id),'$.segments[1].planId',s.plan_id) END"
    sql.append(insert("invoices", ["fee_key", "apartment_code", "amount", "paid_amount", "status", "version", "billing_details"], internet_invoices,
        "JOIN dbo.fees f ON f.business_key=v.fee_key JOIN dbo.apartments a ON a.code=v.apartment_code JOIN dbo.internet_subscriptions s ON s.apartment_id=a.id AND s.start_date=N'2026-07-01'",
        "(fee_id,apartment_id,amount,paid_amount,status,version,billing_details) SELECT f.id,a.id,v.amount,v.paid_amount,v.status,v.version," + snapshot))
    sql.append(insert("payments", ["fee_key", "apartment_code", "amount", "method", "payer_name", "paid_at", "note", "receipt_number"], data["payments"],
        "JOIN dbo.fees f ON f.business_key=v.fee_key JOIN dbo.apartments a ON a.code=v.apartment_code JOIN dbo.invoices i ON i.fee_id=f.id AND i.apartment_id=a.id",
        "(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name) SELECT i.id,v.amount,v.method,v.payer_name,v.paid_at,v.note,v.receipt_number,@Collector"))
    return "\n".join(sql)
