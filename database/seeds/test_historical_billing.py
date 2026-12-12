"""Kiểm thử độc lập phép tính điện, nước, chu kỳ internet và các cam kết bảo toàn của bộ sinh dữ liệu."""
from __future__ import annotations

import calendar
import hashlib
import json
import unittest
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP

from historical_billing import build_billing_history, charge
from generate_demo import BUSINESS_TABLES, build, summary, to_sql
from replace_billing_demo import fingerprint_sql


def money(value: Decimal) -> int:
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def expected_charge(tariff: dict, usage: Decimal) -> dict:
    """Price intersecting cumulative intervals, independent of the remainder loop."""
    edges = [Decimal(0)] + [Decimal(str(t["upperLimit"]))
                            for t in tariff["tiers"] if t["upperLimit"] is not None]
    raw = sum((max(Decimal(0), min(usage, Decimal(str(t["upperLimit"]))
                                  if t["upperLimit"] is not None else usage) - lower)
               * Decimal(str(t["unitPrice"]))
               for lower, t in zip(edges, tariff["tiers"])), Decimal(0))
    net = money(raw)
    vat = money(raw * Decimal(str(tariff["vatPercent"])) / 100)
    other = money(raw * Decimal(str(tariff["otherFeePercent"])) / 100)
    return dict(net=net, vat=vat, other=other, total=net + vat + other)


class HistoricalBillingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        codes = [str(floor * 100 + room) for floor in range(6, 30) for room in range(1, 9)] + ["3001", "3002"]
        cls.apartments = [dict(code=code, status="OCCUPIED" if index < 128 or index >= 192 else "VACANT",
                               apartment_type="PRESIDENTIAL" if index >= 192 else "STANDARD",
                               owner_name="Chủ căn hộ " + code)
                          for index, code in enumerate(codes)]
        cls.as_of = date(2026, 12, 5)
        cls.data = build_billing_history(cls.as_of, cls.apartments)
        cls.fees = {f["business_key"]: f for f in cls.data["fees"]}
        cls.invoices = {(i["fee_key"], i["apartment_code"]): i for i in cls.data["invoices"]}

    def details(self, invoice: dict) -> dict:
        return json.loads(invoice["billing_details"], parse_float=Decimal)

    def test_tier_boundaries_fractional_usage_and_half_up_components(self) -> None:
        tariff = dict(tiers=[dict(upperLimit=50, unitPrice=1), dict(upperLimit=100, unitPrice=2),
                            dict(upperLimit=None, unitPrice=3)], vat_percent=5, other_fee_percent=2)
        cases = [("0", (0, 0, 0, 0)), ("50", (50, 3, 1, 54)),
                 ("50.001", (50, 3, 1, 54)), ("100", (150, 8, 3, 161)),
                 ("100.5", (152, 8, 3, 163))]
        for usage, expected in cases:
            with self.subTest(usage=usage):
                self.assertEqual(charge(tariff, Decimal(usage)), dict(zip(("net", "vat", "other", "total"), expected)))
        # Tax applies to unrounded base: 9.490 * 50% = 4.745 rounds to 5,
        # whereas mistakenly taxing rounded 9 would produce 4.5 (also 5).
        # 9.490 * 5% = .4745 must remain 0 rather than taxing a rounded 10.
        fractional = dict(tiers=[dict(upperLimit=None, unitPrice=1)], vat_percent=5, other_fee_percent=5)
        self.assertEqual(charge(fractional, Decimal("9.999")), dict(net=10, vat=0, other=0, total=10))

    def test_only_new_service_models_and_complete_snapshot_contracts(self) -> None:
        self.assertEqual(len(self.fees), len(self.data["fees"]))
        self.assertEqual(len(self.invoices), len(self.data["invoices"]))
        self.assertEqual({f["calculation"] for f in self.fees.values()}, {"METERED", "SUBSCRIPTION"})
        self.assertEqual({f["period"] for f in self.fees.values()}, {f"2026-{m:02}" for m in range(7, 13)})
        for invoice in self.data["invoices"]:
            snapshot = self.details(invoice)
            self.assertLessEqual(len(invoice["billing_details"]), 4000)
            self.assertEqual(snapshot["period"], self.fees[invoice["fee_key"]]["period"])
            self.assertEqual(snapshot["total"], invoice["amount"])
            if snapshot["kind"] == "METERED":
                self.assertTrue({"id", "name", "tiers", "vatPercent", "otherFeePercent"} <= snapshot["tariff"].keys())
                self.assertTrue(snapshot["readings"])
            else:
                self.assertEqual(snapshot["kind"], "SUBSCRIPTION")
                self.assertEqual(snapshot["billingMode"], "PREPAID_CYCLE")
                self.assertTrue({"subscriptionId", "planId", "planName", "provider", "termMonths", "monthlyPrice",
                                 "startDate", "endDate", "days", "amount"} <= snapshot["segments"][0].keys())

    def test_meter_chains_start_july_and_carry_previous_closings(self) -> None:
        self.assertEqual(len(self.data["utility_meters"]), 388)
        self.assertEqual(len(self.data["utility_batches"]), 12)
        self.assertEqual(len(self.data["utility_readings"]), 388 * 6)
        chains = defaultdict(list)
        for row in self.data["utility_readings"]:
            chains[row["meter_serial"]].append(row)
        for meter in self.data["utility_meters"]:
            self.assertEqual(meter["installed_on"], date(2026, 7, 1))
            previous = Decimal(meter["initial_reading"])
            chain = sorted(chains[meter["serial"]], key=lambda r: r["batch_key"])
            self.assertEqual([r["batch_key"].split("|")[1] for r in chain], [f"2026-{m:02}" for m in range(7, 13)])
            for reading in chain:
                self.assertEqual(reading["previous_value"], previous)
                self.assertGreaterEqual(reading["current_value"], previous)
                invoice = self.invoices[(reading["batch_key"], meter["apartment_code"])]
                snapshot = self.details(invoice)
                self.assertEqual(snapshot["usage"], reading["current_value"] - previous)
                self.assertEqual(snapshot["readings"][0]["previousValue"], previous)
                self.assertEqual(snapshot["readings"][0]["currentValue"], reading["current_value"])
                previous = reading["current_value"]

    def test_every_meter_invoice_matches_independent_interval_price(self) -> None:
        for invoice in self.data["invoices"]:
            details = self.details(invoice)
            if details["kind"] != "METERED":
                continue
            expected = expected_charge(details["tariff"], Decimal(details["usage"]))
            self.assertEqual({key: details[key] for key in expected}, expected)
            self.assertEqual(invoice["amount"], expected["total"])
        vacant = {a["code"] for a in self.apartments if a["status"] == "VACANT"}
        for invoice in self.data["invoices"]:
            if invoice["apartment_code"] in vacant:
                self.assertEqual(invoice["amount"], 0)
                self.assertEqual(invoice["paid_amount"], 0)
                self.assertEqual(invoice["status"], "UNPAID")

    def test_exact_prepaid_cycle_calendar_includes_two_july_starts(self) -> None:
        subscriptions = {s["apartment_code"]: s for s in self.data["internet_subscriptions"]}
        self.assertEqual(len(subscriptions), 130)
        self.assertEqual({s["term_months"] for s in subscriptions.values()}, {1, 3, 6, 12})
        actual = defaultdict(list)
        for invoice in self.data["invoices"]:
            if not invoice["fee_key"].startswith("INTERNET|"):
                continue
            snapshot = self.details(invoice)
            amount = 0
            for segment in snapshot["segments"]:
                start, end = date.fromisoformat(segment["startDate"]), date.fromisoformat(segment["endDate"])
                subscription = subscriptions[invoice["apartment_code"]]
                self.assertEqual((end - start).days, subscription["term_months"] * 30)
                self.assertEqual(segment["days"], (end - start).days)
                self.assertEqual(start.strftime("%Y-%m"), self.fees[invoice["fee_key"]]["period"])
                self.assertEqual(segment["amount"], subscription["monthly_price"] * subscription["term_months"])
                amount += segment["amount"]
                actual[invoice["apartment_code"]].append(start)
            self.assertEqual(snapshot["cycles"], len(snapshot["segments"]))
            self.assertEqual(snapshot["days"], sum(s["days"] for s in snapshot["segments"]))
            self.assertEqual(invoice["amount"], amount)
        for code, subscription in subscriptions.items():
            days = subscription["term_months"] * 30
            # Independent oracle: enumerate fixed offsets from original contract,
            # then group dates into calendar months. Never reset at month start.
            expected = [date(2026, 7, 1) + timedelta(days=offset)
                        for offset in range(0, 184, days)]
            self.assertEqual(sorted(actual[code]), expected)
            if subscription["term_months"] == 1:
                self.assertEqual(actual[code][:2], [date(2026, 7, 1), date(2026, 7, 31)])
            if subscription["term_months"] == 12:
                self.assertEqual(actual[code], [date(2026, 7, 1)])
                self.assertEqual(date(2026, 7, 1) + timedelta(days=days), date(2027, 6, 26))
            if subscription["term_months"] == 6:
                self.assertEqual(actual[code], [date(2026, 7, 1), date(2026, 12, 28)])

    def test_receipt_amounts_statuses_and_dates_are_consistent(self) -> None:
        received = Counter()
        receipts = []
        for payment in self.data["payments"]:
            key = (payment["fee_key"], payment["apartment_code"])
            self.assertIn(key, self.invoices)
            self.assertGreater(payment["amount"], 0)
            day = datetime.fromisoformat(payment["paid_at"]).date()
            self.assertLessEqual(day, self.as_of)
            fee = self.fees[payment["fee_key"]]
            if fee["calculation"] == "METERED":
                year, month = map(int, fee["period"].split("-"))
                self.assertGreaterEqual(day, min(self.as_of, date(year, month, calendar.monthrange(year, month)[1])))
            self.assertGreaterEqual(day, date.fromisoformat(fee["period"] + "-01"))
            received[key] += payment["amount"]
            receipts.append(payment["receipt_number"])
        self.assertEqual(len(receipts), len(set(receipts)))
        for key, invoice in self.invoices.items():
            self.assertEqual(invoice["paid_amount"], received[key])
            self.assertLessEqual(received[key], invoice["amount"])
            status = "UNPAID" if received[key] == 0 else "PAID" if received[key] == invoice["amount"] else "PARTIAL"
            self.assertEqual(invoice["status"], status)

    def test_longer_plans_have_lower_monthly_prices(self) -> None:
        families = defaultdict(dict)
        for plan in self.data["internet_plans"]:
            families[(plan["provider"], plan["name"].split(" · ")[0])][plan["term_months"]] = plan["monthly_price"]
        self.assertEqual({provider for provider, _ in families}, {"FPT", "Viettel", "VNPT"})
        for plans in families.values():
            self.assertEqual(set(plans), {1, 3, 6, 12})
            self.assertGreater(plans[1], plans[3])
            self.assertGreater(plans[3], plans[6])
            self.assertGreater(plans[6], plans[12])

    def test_reproducible_and_never_slides_service_start_forward(self) -> None:
        self.assertEqual(build_billing_history(self.as_of, self.apartments), self.data)
        later = build_billing_history(date(2027, 2, 2), self.apartments)
        self.assertEqual(min(f["period"] for f in later["fees"]), "2026-07")
        self.assertEqual(max(f["period"] for f in later["fees"]), "2027-02")
        self.assertFalse(build_billing_history(date(2026, 6, 30), self.apartments)["invoices"])


class FreshSeedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.as_of = date(2026, 12, 4)
        cls.legacy = build(cls.as_of, legacy_billing=True)
        cls.data = build(cls.as_of)

    def test_donation_campaigns_and_receipts_replace_all_voluntary_ledger_rows(self) -> None:
        self.assertIn("donation_campaigns", BUSINESS_TABLES)
        self.assertIn("donations", BUSINESS_TABLES)
        old = {f["business_key"] for f in self.legacy["fees"] if f["type"] == "CONTRIBUTION"}
        expected_receipts = {p["receipt_number"].replace("BM-DEMO-", "BM-", 1): p
                             for p in self.legacy["payments"] if p["fee_key"] in old}
        self.assertEqual(len(self.data["donation_campaigns"]), 6)
        self.assertEqual({c["campaign_key"] for c in self.data["donation_campaigns"]}, old)
        self.assertEqual({d["receipt_number"] for d in self.data["donations"]}, set(expected_receipts))
        for donation in self.data["donations"]:
            previous = expected_receipts[donation["receipt_number"]]
            for key in ("amount", "paid_at", "method", "payer_name", "apartment_code"):
                self.assertEqual(donation[key], previous[key])
            self.assertEqual(donation["note"], previous["note"].replace("Dữ liệu demo: thu kỳ ", "Thu kỳ ", 1))
        self.assertFalse(any(f["type"] == "CONTRIBUTION" for f in self.data["fees"]))
        self.assertFalse(any(i["fee_key"] in old for i in self.data["invoices"]))
        self.assertFalse(any(p["fee_key"] in old for p in self.data["payments"]))

    def test_non_utility_obligations_and_core_building_are_unchanged(self) -> None:
        for key in ("apartments", "residents", "residency_events", "vehicles"):
            self.assertEqual(self.data[key], self.legacy[key])
        required = lambda rows, key: [row for row in rows if row[key].split("|")[0] in {"SERVICE", "MANAGEMENT", "PARKING"}]
        for table in ("fees", "invoices", "payments"):
            key = "business_key" if table == "fees" else "fee_key"
            previous = []
            for row in required(self.legacy[table], key):
                cleaned = row.copy()
                if table == "fees":
                    cleaned["description"] = ""
                elif table == "payments":
                    cleaned["note"] = cleaned["note"].replace("Dữ liệu demo: thu kỳ ", "Thu kỳ ", 1)
                    cleaned["receipt_number"] = cleaned["receipt_number"].replace("BM-DEMO-", "BM-", 1)
                previous.append(cleaned)
            self.assertEqual(required(self.data[table], key), previous)

    def test_public_copy_is_clean_in_new_records_and_frozen_invoice_names(self) -> None:
        public = json.dumps(self.data, ensure_ascii=False, default=str).casefold()
        for phrase in ("demo", "mô phỏng", "minh họa", "bài tập", "mẫu"):
            with self.subTest(phrase=phrase):
                self.assertNotIn(phrase, public)
        receipts = [row["receipt_number"] for row in self.data["payments"] + self.data["donations"]]
        self.assertEqual(len(receipts), len(set(receipts)))
        self.assertTrue(all(plan["description"] == "" for plan in self.data["internet_plans"]))
        self.assertTrue(all("biểu giá mẫu" not in invoice.get("billing_details", "")
                            for invoice in self.data["invoices"]))
        sql = to_sql(self.data, summary(self.data))
        self.assertNotIn("N'Ban quản lý (demo)'", sql)

    def test_internal_legacy_recognition_keeps_exact_historical_fingerprint(self) -> None:
        digest = hashlib.sha256(json.dumps(self.legacy, ensure_ascii=False, sort_keys=True,
                                           default=str).encode("utf-8")).hexdigest()
        self.assertEqual(digest, "5d9dfe1f180b8754dc07288dfc20f156b6965073f106ff8884f509fd415f3b3b")

    def test_financial_totals_include_donations_as_cash_never_as_debt(self) -> None:
        report = summary(self.data)
        self.assertEqual(report["counts"]["donations"], len(self.data["donations"]))
        self.assertEqual(report["totals"]["contributions"], sum(d["amount"] for d in self.data["donations"]))
        self.assertEqual(report["totals"]["cash"], sum(p["amount"] for p in self.data["payments"]) + report["totals"]["contributions"])
        self.assertEqual(report["totals"]["debt"], sum(i["amount"] - i["paid_amount"] for i in self.data["invoices"]))
        sql = to_sql(self.data, report)
        self.assertIn("INSERT dbo.donation_campaigns", sql)
        self.assertIn("INSERT dbo.donations", sql)
        self.assertIn("JSON_MODIFY", sql)
        self.assertIn("d.contributions", sql)
        protected = fingerprint_sql("@After", protected=True)
        self.assertIn("dbo.donation_campaigns ORDER BY id", protected)
        self.assertIn("dbo.donations ORDER BY id", protected)


if __name__ == "__main__":
    unittest.main()
