"""Sinh dữ liệu căn hộ, cư dân, phương tiện và thu phí nhất quán; xuất SQL, CSV và báo cáo kiểm tra mà không tự kết nối cơ sở dữ liệu."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from operational_setup import TABLES as BILLING_TABLES, rows as billing_rows
from historical_billing import SERVICE_START, UTILITY_TYPES, build_billing_history, sql_body as history_sql_body

VN = timezone(timedelta(hours=7))
BUSINESS_TABLES = ["apartments", "residents", "residency_events", "vehicles", "fees", "invoices", "payments",
                   "donation_campaigns", "donations", *BILLING_TABLES]
BUILDING = dict(name="BlueMoon", location="Ngã tư Văn Phú", construction_started=2021, completed=2023,
                site_area_m2=450, floors=30, kiosk_floors=[1], podium_floors=list(range(2, 6)),
                residential_floors=list(range(6, 30)), penthouse_floors=[30])
CORNER_ROOMS = {1, 4, 5, 8}
STANDARD_AREAS = tuple(Decimal(55 if room in CORNER_ROOMS else 45) for room in range(1, 9))
SHARED_AREA_ALLOWANCE = 50
PENTHOUSE_AREAS = {"3001": Decimal("150"), "3002": Decimal("170")}
STANDARD_OCCUPIED = 128
VEHICLE_BRANDS = {"CAR": ("Toyota", "Hyundai", "Kia", "Mazda", "Honda", "VinFast", "Ford", "Mercedes-Benz", "BMW"),
                  "MOTORBIKE": ("Honda", "Yamaha", "Piaggio", "Suzuki", "SYM", "VinFast")}
SURNAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương"]
MALE = ["Minh Anh", "Quang Huy", "Đức Minh", "Hoàng Nam", "Tuấn Kiệt", "Gia Bảo", "Trung Hiếu", "Anh Dũng", "Thanh Tùng", "Quốc Khánh", "Minh Khang", "Nhật Quân"]
FEMALE = ["Ngọc Anh", "Thu Hà", "Phương Linh", "Thanh Mai", "Bảo Ngọc", "Khánh Chi", "Minh Châu", "Thảo Vy", "Hồng Nhung", "Hải Yến", "Quỳnh Trang", "Diệu Linh"]
HOMETOWNS = ["Hà Nội", "Hải Phòng", "Đà Nẵng", "Huế", "Cần Thơ", "TP. Hồ Chí Minh", "Nha Trang", "Quy Nhơn", "Vũng Tàu", "Buôn Ma Thuột"]


def months_ending(as_of: date) -> list[date]:
    index = as_of.year * 12 + as_of.month - 1
    return [date((index + n) // 12, (index + n) % 12 + 1, 1) for n in range(-5, 1)]


def alive(row: dict, day: date) -> bool:
    return row["_start"] <= day and (row["_end"] is None or day < row["_end"])


def build(as_of: date, random_seed: int = 1082026, legacy_billing: bool = False) -> dict:
    rng = random.Random(random_seed)
    months = months_ending(as_of)
    apartments, residents, events, vehicles, fees, invoices, payments = ([] for _ in range(7))
    ordinary_codes = [str(floor * 100 + room) for floor in BUILDING["residential_floors"] for room in range(1, 9)]
    occupied = set(rng.sample(ordinary_codes, STANDARD_OCCUPIED)) | set(PENTHOUSE_AREAS)
    previous = set(rng.sample(sorted(set(ordinary_codes) - occupied), 11))
    serial = 0
    locations = json.loads((Path(__file__).resolve().parents[2] / "frontend/public/geography/vietnam.json").read_text(encoding="utf-8"))
    province_names = {"Hà Nội": "Thành phố Hà Nội", "Hải Phòng": "Thành phố Hải Phòng", "Đà Nẵng": "Thành phố Đà Nẵng", "Huế": "Thành phố Huế", "Cần Thơ": "Thành phố Cần Thơ", "TP. Hồ Chí Minh": "Thành phố Hồ Chí Minh", "Nha Trang": "Tỉnh Khánh Hoà", "Quy Nhơn": "Tỉnh Gia Lai", "Vũng Tàu": "Thành phố Hồ Chí Minh", "Buôn Ma Thuột": "Tỉnh Đắk Lắk"}
    by_name = {p["name"]: p for p in locations}

    def person(code: str, surname: str, gender: str, age: int, relationship: str,
               hometown: str, start: date, end: date | None, head: bool) -> dict:
        nonlocal serial
        serial += 1
        born = min(date(as_of.year - age, rng.randint(1, 12), rng.randint(1, 28)), as_of - timedelta(days=1))
        start = max(start, born)
        # Children and later arrivals cannot be registered after the household left.
        if end is not None and start >= end:
            born = date(min(born.year, end.year - 1), born.month, born.day)
            start = max(months[0], born)
        gender_code = (2 if born.year >= 2000 else 0) + (1 if gender == "FEMALE" else 0)
        row = dict(apartment_code=code, full_name=f"{surname} {rng.choice(MALE if gender == 'MALE' else FEMALE)}",
                   date_of_birth=born, gender=gender, identity_number=f"999{gender_code}{born.year % 100:02d}{serial:06d}",
                   phone=f"0999{serial:06d}", relationship=relationship, hometown=hometown,
                   is_householder=head and end is None, active=end is None, status="PERMANENT",
                   _start=start, _end=end)
        province = by_name[province_names[hometown]]
        row.update(hometown_country_code="VN", hometown_province=province["name"],
                   hometown_ward=province["wards"][serial % len(province["wards"])]["name"], hometown_detail=f"Tổ dân phố {serial % 10 + 1}")
        row["hometown"] = ", ".join(row[key] for key in ("hometown_detail", "hometown_ward", "hometown_province")) + ", Việt Nam"
        residents.append(row)
        events.append(dict(identity_number=row["identity_number"], type="MOVE_IN", occurred_on=start, resident_name=row["full_name"], apartment_code=code,
                           reason="Đăng ký chuyển đến căn hộ."))
        if end:
            events.append(dict(identity_number=row["identity_number"], type="MOVE_OUT", occurred_on=end, resident_name=row["full_name"], apartment_code=code,
                               reason="Gia đình chuyển nơi sinh sống."))
        elif not head and age >= 18 and rng.random() < .18:
            row["status"] = "TEMPORARY"
        return row

    for code in ordinary_codes + list(PENTHOUSE_AREAS):
        special = code in PENTHOUSE_AREAS
        floor = int(code) // 100
        area = PENTHOUSE_AREAS[code] if special else STANDARD_AREAS[int(code[-2:]) - 1]
        apartment = dict(code=code, floor=floor, apartment_type="PRESIDENTIAL" if special else "STANDARD",
                         area=area, owner_name="", phone="", status="OCCUPIED" if code in occupied else "VACANT")
        apartments.append(apartment)
        if code not in occupied and code not in previous:
            apartment["owner_name"] = f"{rng.choice(SURNAMES)} {rng.choice(MALE + FEMALE)}"
            apartment["phone"] = f"0998{len(apartments):06d}"
            continue
        count = (8 if code == "3001" else rng.randint(3, 8)) if special else rng.choices([1, 2, 3, 4], [12, 28, 36, 24])[0]
        end = months[rng.randint(2, 4)].replace(day=rng.randint(15, 24)) if code in previous else None
        surname, hometown = rng.choice(SURNAMES), rng.choice(HOMETOWNS)
        head_gender, head_age = rng.choice(["MALE", "FEMALE"]), rng.randint(30, 54)
        family = [person(code, surname, head_gender, head_age, "Chủ hộ", hometown, months[0], end, True)]
        for member in range(1, count):
            if member == 1:
                gender = "FEMALE" if head_gender == "MALE" else "MALE"
                age, relationship = head_age + rng.randint(-3, 3), "Vợ" if gender == "FEMALE" else "Chồng"
                member_surname = rng.choice(SURNAMES)
            elif special and member in (4, 5):
                gender = "MALE" if member == 4 else "FEMALE"
                age, relationship, member_surname = head_age + rng.randint(23, 29), "Bố" if member == 4 else "Mẹ", surname
            else:
                gender, age, relationship, member_surname = rng.choice(["MALE", "FEMALE"]), rng.randint(1, min(18, head_age - 20)), "Con", surname
            start = months[0] if end else months[rng.randint(0, 4)].replace(day=rng.randint(1, 20))
            family.append(person(code, member_surname, gender, age, relationship, hometown, start, end, False))
        apartment["owner_name"], apartment["phone"] = family[0]["full_name"], family[0]["phone"]
        adults = [r for r in family if (as_of - r["date_of_birth"]).days >= 18 * 365.25]
        car_count = min(2, len(adults)) if special else int(len(adults) > 1 and rng.random() < .28)
        motor_count = rng.randint(0, min(2, len(adults) - car_count))
        if car_count + motor_count == 0 and rng.random() < .82:
            motor_count = 1
        for owner, kind in zip(adults, ["CAR"] * car_count + ["MOTORBIKE"] * motor_count):
            number = len(vehicles) + 1
            plate = f"30A-{10000 + number:05d}" if kind == "CAR" else f"29-M1-{100 + number // 100:03d}.{number % 100:02d}"
            vehicles.append(dict(apartment_code=code, type=kind, plate=plate, owner_name=owner["full_name"],
                                 brand=VEHICLE_BRANDS[kind][(number - 1) % len(VEHICLE_BRANDS[kind])],
                                 _start=owner["_start"], _end=end))

    active_adults = [r for r in residents if r["_end"] is None and r["relationship"] == "Chủ hộ"]
    # Keep the existing deterministic financial dataset when removing obsolete notices.
    rng.sample(active_adults, 6)

    people_by_room = defaultdict(list)
    for resident in residents:
        people_by_room[resident["apartment_code"]].append(resident)
    vehicles_by_room = defaultdict(list)
    for vehicle in vehicles:
        vehicles_by_room[vehicle["apartment_code"]].append(vehicle)
    fund_names = ["Quỹ vì người nghèo", "Quỹ khuyến học", "Quỹ bảo vệ môi trường", "Quỹ biển đảo", "Quỹ từ thiện", "Quỹ Tết sẻ chia"]
    definitions = [("SERVICE", "Phí dịch vụ", "AREA", 6000), ("MANAGEMENT", "Phí quản lý", "AREA", 7000),
                   ("PARKING", "Phí gửi xe", "VEHICLE", 0), ("ELECTRICITY", "Tiền điện", "MANUAL", 0),
                   ("WATER", "Tiền nước", "MANUAL", 0), ("INTERNET", "Internet", "MANUAL", 0),
                   ("CONTRIBUTION", "", "FIXED", 100000)]
    for index, month in enumerate(months):
        period = month.strftime("%Y-%m")
        for kind, label, calculation, price in definitions:
            label = fund_names[index] if kind == "CONTRIBUTION" else label
            key = f"{kind}|{period}" + (f"|{label.lower()}" if kind == "CONTRIBUTION" else "")
            fees.append(dict(name=label, type=kind, calculation=calculation, unit_price=price, period=period,
                             due_date=month.replace(day=25), mandatory=kind != "CONTRIBUTION",
                             description=("Dữ liệu demo 6 tháng; tiền điện, nước, internet mô phỏng thông báo nhà cung cấp."
                                          if legacy_billing else ""),
                             active=True, business_key=key))
            for apartment in apartments:
                family = [r for r in people_by_room[apartment["code"]] if alive(r, month)]
                if not family:
                    continue
                special = apartment["apartment_type"] == "PRESIDENTIAL"
                if calculation == "AREA":
                    amount = int(apartment["area"] * price)
                elif kind == "PARKING":
                    amount = sum(1200000 if v["type"] == "CAR" else 70000 for v in vehicles_by_room[apartment["code"]] if alive(v, month))
                elif kind == "ELECTRICITY":
                    amount = (1100000 if special else 250000) + len(family) * 150000 + rng.randint(0, 35) * 10000
                elif kind == "WATER":
                    amount = len(family) * 45000 + rng.randint(1, 8) * 5000
                elif kind == "INTERNET":
                    amount = 450000 if special else 220000
                else:
                    amount = price
                invoice = dict(fee_key=key, apartment_code=apartment["code"], amount=amount, paid_amount=0, status="UNPAID", version=0)
                invoices.append(invoice)
                draw = rng.random()
                if kind == "CONTRIBUTION":
                    received = rng.choice([50000, 100000, 150000, 200000, 300000]) if draw < .58 else 0
                elif amount == 0:
                    received = 0
                else:
                    full = .28 if index == 5 else .94 - index * .035
                    received = amount if draw < full else max(1000, (amount * 4 // 10 // 1000) * 1000) if draw < full + .10 else 0
                if received == 0:
                    continue
                max_day = as_of.day if index == 5 else 26
                paid_on = month.replace(day=rng.randint(1 if index == 5 else 5, max_day))
                if index < 5 and rng.random() < .18:
                    paid_on = months[index + 1].replace(day=rng.randint(1, min(8, as_of.day) if index == 4 else 8))
                portions = [received]
                if received > 10000 and rng.random() < .16:
                    first = received // 2 // 1000 * 1000
                    portions = [first, received - first]
                for part, value in enumerate(portions):
                    day = min(paid_on + timedelta(days=part * rng.randint(1, 5)), as_of)
                    stamp = f"{day.isoformat()}T{'00:00:00' if day == as_of else '10:30:00'}+07:00"
                    number = len(payments) + 1
                    payments.append(dict(fee_key=key, apartment_code=apartment["code"], amount=value,
                                         method="BANK_TRANSFER" if rng.random() < .76 else "CASH", payer_name=family[0]["full_name"],
                                         paid_at=stamp, note=(f"Dữ liệu demo: thu kỳ {period}" if legacy_billing else f"Thu kỳ {period}")
                                             + (" theo đợt." if len(portions) > 1 else "."),
                                         receipt_number=f"{'BM-DEMO' if legacy_billing else 'BM'}-{period.replace('-', '')}-{number:06d}"))
                invoice["paid_amount"] = received
                invoice["status"] = "PAID" if kind == "CONTRIBUTION" or received >= amount else "PARTIAL"

    # Historical registrations are used only above to price past invoices.
    # The current vehicle register contains no deregistered vehicles.
    data = dict(as_of=as_of, random_seed=random_seed, building=BUILDING, apartments=apartments, residents=residents,
                residency_events=events, vehicles=[v for v in vehicles if v["_end"] is None],
                fees=fees, invoices=invoices, payments=payments)
    if legacy_billing:
        # Exact old utility fingerprints support the guarded replacement of demo
        # records. Keep the old RNG draws above so unrelated data never changes.
        data.update(billing_rows(as_of, apartments, random_seed, legacy_public_wording=True))
        return data
    # Donations have their own campaigns and receipts, with no invoice, amount
    # due or debt. Retain the deterministic voluntary receipt history while
    # removing its former fee/invoice representation entirely.
    contribution_fees = {f["business_key"]: f for f in fees if f["type"] == "CONTRIBUTION"}
    data["donation_campaigns"] = [dict(campaign_key=key, name=f["name"],
        description="Hoạt động đóng góp tự nguyện của cư dân; tòa nhà tiếp nhận theo mục đích của quỹ.",
        active=True, created_at=f["period"] + "-01T00:00:00+07:00")
        for key, f in contribution_fees.items()]
    campaigns = {c["campaign_key"]: c for c in data["donation_campaigns"]}
    data["donations"] = [dict(campaign_key=p["fee_key"], campaign_name=campaigns[p["fee_key"]]["name"],
        campaign_created_at=campaigns[p["fee_key"]]["created_at"],
        **{key: value for key, value in p.items() if key != "fee_key"})
        for p in payments if p["fee_key"] in contribution_fees]
    for table in ("fees", "invoices", "payments"):
        key_name = "business_key" if table == "fees" else "fee_key"
        data[table] = [row for row in data[table] if row[key_name] not in contribution_fees]
    history = build_billing_history(as_of, apartments, random_seed)
    for table in ("fees", "invoices", "payments"):
        key_name = "business_key" if table == "fees" else "fee_key"
        data[table] = [row for row in data[table] if row[key_name].split("|")[0] not in UTILITY_TYPES] + history[table]
    for table in BILLING_TABLES:
        data[table] = history[table]
    validate(data)
    return data


def validate(data: dict) -> None:
    apartments, residents = data["apartments"], data["residents"]
    assert len(apartments) == 194
    assert Counter(a["floor"] for a in apartments) == {**{f: 8 for f in BUILDING["residential_floors"]}, 30: 2}
    assert Counter(a["apartment_type"] for a in apartments) == {"STANDARD": 192, "PRESIDENTIAL": 2}
    assert Counter(a["apartment_type"] for a in apartments if a["status"] == "OCCUPIED") == {"STANDARD": STANDARD_OCCUPIED, "PRESIDENTIAL": 2}
    assert len({a["code"] for a in apartments}) == len(apartments)
    for floor in BUILDING["residential_floors"] + BUILDING["penthouse_floors"]:
        assert sum(a["area"] for a in apartments if a["floor"] == floor) <= BUILDING["site_area_m2"] - SHARED_AREA_ALLOWANCE
        if floor in BUILDING["residential_floors"]:
            assert Counter(a["area"] for a in apartments if a["floor"] == floor) == {Decimal(55): 4, Decimal(45): 4}
    for apartment in apartments:
        assert int(apartment["code"]) // 100 == apartment["floor"]
        assert (apartment["floor"] == 30) == (apartment["apartment_type"] == "PRESIDENTIAL")
        if apartment["apartment_type"] == "STANDARD":
            assert apartment["area"] == (55 if int(apartment["code"]) % 100 in CORNER_ROOMS else 45)
    assert len({r["identity_number"] for r in residents}) == len(residents)
    for apartment in apartments:
        family = [r for r in residents if r["apartment_code"] == apartment["code"] and r["active"]]
        assert (len(family) > 0) == (apartment["status"] == "OCCUPIED")
        assert len(family) <= (8 if apartment["apartment_type"] == "PRESIDENTIAL" else 4)
        assert sum(r["is_householder"] for r in family) == int(bool(family))
        adults = sum((data["as_of"] - r["date_of_birth"]).days >= 18 * 365.25 for r in family)
        assert sum(v["apartment_code"] == apartment["code"] for v in data["vehicles"]) <= adults
    for resident in residents:
        assert len(resident["identity_number"]) == 12 and resident["identity_number"].isdigit()
        assert len(resident["phone"]) == 10 and resident["phone"].isdigit()
        assert resident["date_of_birth"] <= resident["_start"] <= data["as_of"]
        assert resident["hometown"] and resident["full_name"] and resident["relationship"]
    for vehicle in data["vehicles"]:
        assert vehicle["owner_name"] and len(vehicle["owner_name"]) <= 120
        assert vehicle["brand"] and len(vehicle["brand"]) <= 80
    assert len(data["utility_meters"]) == 2 * len(apartments)
    assert len({m["serial"] for m in data["utility_meters"]}) == len(data["utility_meters"])
    assert all(m["initial_reading"] == 0 and m["installed_on"] == SERVICE_START
               for m in data["utility_meters"])
    assert len(data["internet_subscriptions"]) == sum(a["status"] == "OCCUPIED" for a in apartments)
    assert len(data["internet_plans"]) == 24
    assert {p["provider"] for p in data["internet_plans"]} == {"FPT", "Viettel", "VNPT"}
    assert {s["term_months"] for s in data["internet_subscriptions"]} == {1, 3, 6, 12}
    assert len(data["utility_tariffs"]) == 2
    assert all(f["calculation"] != "MANUAL" for f in data["fees"] if f["type"] in UTILITY_TYPES)
    assert all(s["start_date"] == SERVICE_START for s in data["internet_subscriptions"])
    assert len(data["utility_readings"]) == len(data["utility_batches"]) * len(apartments)
    assert all(len(i.get("billing_details", "")) <= 4000 for i in data["invoices"])
    assert all(f["type"] != "CONTRIBUTION" and f["mandatory"] for f in data["fees"])
    assert all(not i["fee_key"].startswith("CONTRIBUTION|") for i in data["invoices"])
    campaigns = {c["campaign_key"] for c in data["donation_campaigns"]}
    for donation in data["donations"]:
        assert donation["campaign_key"] in campaigns and donation["amount"] > 0
        assert datetime.fromisoformat(donation["paid_at"]).date() <= data["as_of"]
    receipts = [p["receipt_number"] for p in data["payments"] + data["donations"]]
    assert len(receipts) == len(set(receipts))
    paid = defaultdict(int)
    for payment in data["payments"]:
        assert datetime.fromisoformat(payment["paid_at"]).date() <= data["as_of"]
        paid[(payment["fee_key"], payment["apartment_code"])] += payment["amount"]
    for invoice in data["invoices"]:
        assert paid[(invoice["fee_key"], invoice["apartment_code"])] == invoice["paid_amount"]
        if not invoice["fee_key"].startswith("CONTRIBUTION|"):
            assert 0 <= invoice["paid_amount"] <= invoice["amount"]


def summary(data: dict) -> dict:
    periods = [m.strftime("%Y-%m") for m in months_ending(data["as_of"])]
    rows = []
    for period in periods:
        invoices = [i for i in data["invoices"] if i["fee_key"].split("|")[1] == period]
        required = invoices
        contributed = sum(d["amount"] for d in data["donations"] if d["paid_at"][:7] == period)
        rows.append(dict(period=period, assessed=sum(i["amount"] for i in required), collected=sum(i["paid_amount"] for i in required),
                         debt=sum(i["amount"] - i["paid_amount"] for i in required),
                         contributions=contributed,
                         cash=sum(p["amount"] for p in data["payments"] if p["paid_at"][:7] == period) + contributed))
    return dict(as_of=data["as_of"].isoformat(), random_seed=data["random_seed"], building=data["building"],
                operational_baseline=SERVICE_START.isoformat(),
                counts={table: len(data[table]) for table in BUSINESS_TABLES},
                active_residents=sum(r["active"] for r in data["residents"]),
                householders=sum(r["is_householder"] for r in data["residents"]),
                vehicle_types=dict(Counter(v["type"] for v in data["vehicles"])),
                monthly=rows, totals={key: sum(row[key] for row in rows) for key in ("assessed", "collected", "debt", "contributions", "cash")})


def literal(value) -> str:
    if value is None:
        return "CAST(NULL AS NVARCHAR(1))"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, Decimal)):
        return str(value)
    if isinstance(value, date):
        value = value.isoformat()
    return "N'" + str(value).replace("'", "''") + "'"


def insert(table: str, columns: list[str], rows: list[dict], joins: str = "", select: str = "") -> str:
    statements = []
    for start in range(0, len(rows), 300):
        values = ",\n".join("(" + ",".join(literal(row[col]) for col in columns) + ")" for row in rows[start:start + 300])
        if joins:
            statements.append(f"INSERT dbo.{table} {select}\nFROM (VALUES\n{values}\n) v({','.join(columns)}) {joins};")
        else:
            statements.append(f"INSERT dbo.{table} ({','.join(columns)}) VALUES\n{values};")
    return "\n".join(statements)


def to_sql(data: dict, report: dict) -> str:
    digest = hashlib.sha256(json.dumps(data, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()
    marker = f"bluemoon-demo-v10:{data['as_of']}:{digest}"
    building_json = json.dumps(data["building"], ensure_ascii=False, sort_keys=True)
    sql = [f"""/* Generated by database/seeds/generate_demo.py. Synthetic demo records.
As of {data['as_of']}; deterministic random seed {data['random_seed']}.
Explicit opt-in only; existing users/tokens are preserved.
Run with sqlcmd -f 65001 -b -d <application_database>. */
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF;
IF DB_NAME() IN (N'master',N'model',N'msdb',N'tempdb')
    THROW 51200,'Select the application database before seeding.',1;
BEGIN TRY
BEGIN TRANSACTION;
DECLARE @LockResult INT;
EXEC @LockResult=sys.sp_getapplock @Resource=N'bluemoon-demo-seed',@LockMode=N'Exclusive',@LockOwner=N'Transaction',@LockTimeout=10000;
IF @LockResult<0 THROW 51200,'Could not lock the demo seed.',1;
DECLARE @Marker NVARCHAR(200)={literal(marker)};
DECLARE @Existing NVARCHAR(200)=(SELECT CONVERT(NVARCHAR(200),value) FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_demo_seed');
IF @Existing IS NOT NULL AND @Existing<>@Marker
    THROW 51200,'A different demo seed is already present. No data was replaced.',1;
IF @Existing=@Marker GOTO VerifySeed;
IF {" OR ".join(f"EXISTS(SELECT 1 FROM dbo.{table} WITH(TABLOCKX,HOLDLOCK))" for table in BUSINESS_TABLES)}
    THROW 51200,'Business tables are not empty. Demo seed refused to overwrite data.',1;
DECLARE @Collector NVARCHAR(120)=COALESCE((SELECT TOP(1) full_name FROM dbo.bm_users ORDER BY id),N'Ban quản lý');
"""]
    sql.append(insert("apartments", ["code", "floor", "apartment_type", "area", "owner_name", "phone", "status"], data["apartments"]))
    sql.append(insert("residents", ["apartment_code", "full_name", "date_of_birth", "gender", "identity_number", "phone", "relationship", "hometown", "hometown_country_code", "hometown_province", "hometown_ward", "hometown_detail", "active", "is_householder", "status"], data["residents"],
                      "JOIN dbo.apartments a ON a.code=v.apartment_code",
                      "(apartment_id,full_name,date_of_birth,gender,identity_number,phone,relationship,hometown,hometown_country_code,hometown_province,hometown_ward,hometown_detail,active,is_householder,status) SELECT a.id,v.full_name,v.date_of_birth,v.gender,v.identity_number,v.phone,v.relationship,v.hometown,v.hometown_country_code,v.hometown_province,v.hometown_ward,v.hometown_detail,v.active,v.is_householder,v.status"))
    sql.append(insert("residency_events", ["identity_number", "type", "occurred_on", "reason", "resident_name", "apartment_code"], data["residency_events"],
                      "JOIN dbo.residents r ON r.identity_number=v.identity_number",
                      "(resident_id,type,occurred_on,reason,resident_name,apartment_id,apartment_code) SELECT r.id,v.type,v.occurred_on,v.reason,v.resident_name,r.apartment_id,v.apartment_code"))
    sql.append(insert("vehicles", ["apartment_code", "type", "plate", "owner_name", "brand"], data["vehicles"],
                      "JOIN dbo.apartments a ON a.code=v.apartment_code", "(apartment_id,type,plate,owner_name,brand) SELECT a.id,v.type,v.plate,v.owner_name,v.brand"))
    sql.append(insert("fees", ["name", "type", "calculation", "unit_price", "period", "due_date", "mandatory", "description", "active", "business_key"], data["fees"]))
    sql.append(insert("invoices", ["fee_key", "apartment_code", "amount", "paid_amount", "status", "version"], [i for i in data["invoices"] if i["fee_key"].split("|")[0] not in UTILITY_TYPES],
                      "JOIN dbo.fees f ON f.business_key=v.fee_key JOIN dbo.apartments a ON a.code=v.apartment_code",
                      "(fee_id,apartment_id,amount,paid_amount,status,version) SELECT f.id,a.id,v.amount,v.paid_amount,v.status,v.version"))
    sql.append(insert("payments", ["fee_key", "apartment_code", "amount", "method", "payer_name", "paid_at", "note", "receipt_number"], [p for p in data["payments"] if p["fee_key"].split("|")[0] not in UTILITY_TYPES],
                      "JOIN dbo.fees f ON f.business_key=v.fee_key JOIN dbo.apartments a ON a.code=v.apartment_code JOIN dbo.invoices i ON i.fee_id=f.id AND i.apartment_id=a.id",
                      "(invoice_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name) SELECT i.id,v.amount,v.method,v.payer_name,v.paid_at,v.note,v.receipt_number,@Collector"))
    sql.append(insert("donation_campaigns", ["name", "description", "active", "created_at"], data["donation_campaigns"]))
    sql.append(insert("donations", ["campaign_name", "campaign_created_at", "apartment_code", "amount", "method", "payer_name", "paid_at", "note", "receipt_number"], data["donations"],
                      "JOIN dbo.donation_campaigns c ON c.name=v.campaign_name AND c.created_at=CONVERT(DATETIMEOFFSET,v.campaign_created_at) JOIN dbo.apartments a ON a.code=v.apartment_code",
                      "(campaign_id,apartment_id,amount,method,payer_name,paid_at,note,receipt_number,collector_name) SELECT c.id,a.id,v.amount,v.method,v.payer_name,v.paid_at,v.note,v.receipt_number,@Collector"))
    sql.append(history_sql_body(build_billing_history(data["as_of"], data["apartments"], data["random_seed"]), include_fees=False))
    sql.append("\nVerifySeed:\n")
    for table, count in report["counts"].items():
        sql.append(f"IF (SELECT COUNT_BIG(*) FROM dbo.{table})<>{count} THROW 51201,'Seed row count mismatch: {table}.',1;")
    sql.append("DECLARE @ExpectedInternet TABLE(apartment_code NVARCHAR(30),provider NVARCHAR(80),plan_name NVARCHAR(120),term_months INT,monthly_price DECIMAL(19,0),start_date DATE);\nINSERT @ExpectedInternet VALUES\n" +
               ",\n".join("(" + ",".join(literal(s[k]) for k in ("apartment_code", "provider", "plan_name", "term_months", "monthly_price", "start_date")) + ")"
                         for s in data["internet_subscriptions"]) + ";\n" +
               "IF EXISTS(SELECT 1 FROM @ExpectedInternet e LEFT JOIN dbo.apartments a ON a.code=e.apartment_code\n"
               " LEFT JOIN dbo.internet_subscriptions s ON s.apartment_id=a.id\n"
               " LEFT JOIN dbo.internet_plans p ON p.id=s.plan_id\n"
               " WHERE s.id IS NULL OR s.provider<>e.provider OR s.plan_name<>e.plan_name\n"
               " OR s.term_months<>e.term_months OR s.monthly_price<>e.monthly_price OR s.start_date<>e.start_date\n"
               " OR s.end_date IS NOT NULL OR p.provider<>e.provider OR p.name<>e.plan_name OR p.term_months<>e.term_months)\n"
               " THROW 51212,'Seed third-party Internet catalog assignment or frozen contract terms mismatch.',1;")
    sql.append("DECLARE @Layout TABLE(code NVARCHAR(30),floor INT,area DECIMAL(12,2),apartment_type NVARCHAR(20));\nINSERT @Layout VALUES\n" +
               ",\n".join("(" + ",".join(literal(a[k]) for k in ("code", "floor", "area", "apartment_type")) + ")" for a in data["apartments"]) + ";")
    sql.append(f"""
IF EXISTS(SELECT 1 FROM @Layout l FULL JOIN dbo.apartments a ON a.code=l.code
 WHERE l.code IS NULL OR a.code IS NULL OR a.floor<>l.floor OR a.area<>l.area OR a.apartment_type<>l.apartment_type)
 OR EXISTS(SELECT floor FROM dbo.apartments GROUP BY floor HAVING SUM(area)>{BUILDING['site_area_m2'] - SHARED_AREA_ALLOWANCE})
 THROW 51210,'Seed building layout or floor area mismatch.',1;
IF (SELECT COUNT(*) FROM dbo.apartments WHERE apartment_type=N'STANDARD')<>192
 OR (SELECT COUNT(*) FROM dbo.apartments WHERE apartment_type=N'PRESIDENTIAL')<>2
 OR (SELECT COUNT(*) FROM dbo.apartments WHERE apartment_type=N'STANDARD' AND status=N'OCCUPIED')<>{STANDARD_OCCUPIED}
 OR (SELECT COUNT(*) FROM dbo.apartments WHERE apartment_type=N'PRESIDENTIAL' AND status=N'OCCUPIED')<>2
 THROW 51202,'Seed room classification or occupancy mismatch.',1;
IF EXISTS(SELECT 1 FROM dbo.apartments a OUTER APPLY(SELECT COUNT(*) n,SUM(CONVERT(INT,is_householder)) heads FROM dbo.residents r WHERE r.apartment_id=a.id AND r.active=1) x
 WHERE (a.status=N'OCCUPIED' AND (x.n=0 OR x.heads<>1)) OR (a.status=N'VACANT' AND x.n<>0) OR x.n>CASE WHEN a.apartment_type=N'PRESIDENTIAL' THEN 8 ELSE 4 END)
 THROW 51203,'Seed household capacity or head mismatch.',1;
IF (SELECT COUNT(*) FROM dbo.residents WHERE active=1)<>{report['active_residents']}
 OR (SELECT COUNT(*) FROM dbo.vehicles)<>{report['counts']['vehicles']}
 THROW 51204,'Seed active population or vehicles mismatch.',1;
IF EXISTS(SELECT 1 FROM dbo.residents WHERE LEN(identity_number)<>12 OR identity_number LIKE N'%[^0-9]%' OR LEN(phone)<>10 OR hometown=N'' OR date_of_birth>{literal(data['as_of'])})
 THROW 51205,'Seed personal details are incomplete.',1;
IF EXISTS(SELECT 1 FROM dbo.residency_events e JOIN dbo.residents r ON r.id=e.resident_id WHERE e.occurred_on<r.date_of_birth OR e.occurred_on>{literal(data['as_of'])})
 THROW 51206,'Seed residence dates are inconsistent.',1;
IF EXISTS(SELECT 1 FROM dbo.payments WHERE CAST(SWITCHOFFSET(paid_at,'+07:00') AS DATE)>{literal(data['as_of'])})
 OR EXISTS(SELECT 1 FROM dbo.donations WHERE CAST(SWITCHOFFSET(paid_at,'+07:00') AS DATE)>{literal(data['as_of'])})
 THROW 51207,'Seed has future receipts.',1;
IF EXISTS(SELECT 1 FROM dbo.fees WHERE type=N'CONTRIBUTION' OR mandatory=0)
 THROW 51207,'Voluntary donations must not create fees or invoices.',1;
IF EXISTS(SELECT 1 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id OUTER APPLY(SELECT COALESCE(SUM(p.amount),0) n FROM dbo.payments p WHERE p.invoice_id=i.id) paid
 WHERE i.paid_amount<>paid.n OR (f.mandatory=1 AND i.paid_amount>i.amount)
 OR i.status<>CASE WHEN i.paid_amount=0 THEN N'UNPAID' WHEN f.mandatory=0 OR i.paid_amount=i.amount THEN N'PAID' ELSE N'PARTIAL' END)
 THROW 51208,'Seed payment, invoice balance or status mismatch.',1;
DECLARE @Expected TABLE(period NVARCHAR(7),assessed DECIMAL(19,0),collected DECIMAL(19,0),debt DECIMAL(19,0),contributions DECIMAL(19,0),cash DECIMAL(19,0));
INSERT @Expected VALUES
""")
    sql.append(",\n".join("(" + ",".join(literal(row[k]) for k in ("period", "assessed", "collected", "debt", "contributions", "cash")) + ")" for row in report["monthly"]) + ";")
    sql.append(f"""
IF EXISTS(SELECT 1 FROM @Expected e OUTER APPLY(
 SELECT SUM(CASE WHEN f.mandatory=1 THEN i.amount ELSE 0 END) assessed,
 SUM(CASE WHEN f.mandatory=1 THEN i.paid_amount ELSE 0 END) collected,
 SUM(CASE WHEN f.mandatory=1 THEN i.amount-i.paid_amount ELSE 0 END) debt
 FROM dbo.invoices i JOIN dbo.fees f ON f.id=i.fee_id WHERE f.period=e.period) c
 OUTER APPLY(SELECT COALESCE(SUM(amount),0) cash FROM dbo.payments WHERE CONVERT(CHAR(7),CAST(SWITCHOFFSET(paid_at,'+07:00') AS DATE),120)=e.period) p
 OUTER APPLY(SELECT COALESCE(SUM(amount),0) contributions FROM dbo.donations WHERE CONVERT(CHAR(7),CAST(SWITCHOFFSET(paid_at,'+07:00') AS DATE),120)=e.period) d
 WHERE e.assessed<>COALESCE(c.assessed,0) OR e.collected<>COALESCE(c.collected,0) OR e.debt<>COALESCE(c.debt,0) OR e.contributions<>d.contributions OR e.cash<>p.cash+d.contributions)
 THROW 51209,'Seed monthly financial totals mismatch.',1;
IF @Existing IS NULL
BEGIN
 EXEC sys.sp_addextendedproperty @name=N'bluemoon_demo_seed',@value=@Marker;
 EXEC sys.sp_addextendedproperty @name=N'bluemoon_demo_building',@value={literal(building_json)};
 EXEC sys.sp_addextendedproperty @name=N'bluemoon_billing_demo_baseline',@value=N'2026-07-01';
END
ELSE IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0 AND name=N'bluemoon_demo_building' AND CONVERT(NVARCHAR(4000),value)={literal(building_json)})
 THROW 51211,'Seed building information mismatch.',1;
COMMIT TRANSACTION;
PRINT N'PASS: demo seed verified; existing accounts and tokens preserved. Reruns do not insert duplicates.';
SELECT * FROM @Expected ORDER BY period;
END TRY
BEGIN CATCH
 IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
 THROW;
END CATCH;
GO
""")
    return "\n".join(sql)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(VN).date())
    parser.add_argument("--random-seed", type=int, default=1082026)
    parser.add_argument("--output-dir", type=Path, default=Path(__file__).resolve().parents[2] / ".run" / "demo-seed")
    args = parser.parse_args()
    data = build(args.as_of, args.random_seed)
    report = summary(data)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "demo.sql").write_text(to_sql(data, report), encoding="utf-8")
    (args.output_dir / "operational.sql").write_text("""/* Compatibility artifact: demo.sql now includes the complete metered/prepaid
history from 2026-07-01. No prospective meters or contracts are created here. */
SET NOCOUNT ON;
IF NOT EXISTS(SELECT 1 FROM sys.extended_properties WHERE class=0
 AND name=N'bluemoon_billing_demo_baseline' AND CONVERT(NVARCHAR(10),value)=N'2026-07-01')
 THROW 51220,'Load the complete historical demo.sql before verifying its operational inputs.',1;
PRINT N'PASS: operational inputs are included in the July-start historical demo seed.';
""", encoding="utf-8")
    (args.output_dir / "demo-summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    with (args.output_dir / "demo-financial.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["Kỳ", "Phải thu bắt buộc", "Đã thu cho kỳ", "Công nợ", "Đóng góp tự nguyện", "Thực nhận trong tháng"])
        for row in report["monthly"]:
            writer.writerow(row.values())
        writer.writerow(["TỔNG", *report["totals"].values()])
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
