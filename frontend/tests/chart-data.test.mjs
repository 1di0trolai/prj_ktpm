/* Kiểm tra tổng hợp tiền thu và báo cáo năm theo mốc thời gian Việt Nam. */
import test from "node:test";
import assert from "node:assert/strict";
import { availableYears, getFinancialYear } from "../src/chart-data.ts";

test("annual summary starts in July 2026 and caps the current year without future rows", () => {
  assert.deepEqual(availableYears("2026-06-30"), []);
  assert.deepEqual(availableYears("2028-03-04"), [2026, 2027, 2028]);
  const data = { fees: [], invoices: [], payments: [] };
  assert.deepEqual(
    getFinancialYear(data, 2026, "2026-12-05").rows.map((row) => row.period),
    ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"],
  );
  assert.equal(getFinancialYear(data, 2027, "2027-03-04").rows.length, 3);
  assert.equal(getFinancialYear(data, 2027, "2028-03-04").rows.length, 12);
  const future = getFinancialYear(data, 2027, "2026-12-05");
  assert.deepEqual(future.rows, []);
  assert.ok(Object.values(future.totals).every((value) => value === 0));
  assert.equal(future.rate, 0);
  assert.deepEqual(getFinancialYear(data, 2025, "2026-12-05").rows, []);
});

test("annual invoice amounts follow the billing period while late receipts follow their cash date", () => {
  const data = {
    fees: [
      { id: 1, period: "2026-07", mandatory: true, calculation: "AREA" },
      { id: 2, period: "2026-08", mandatory: false, calculation: "FIXED" },
      { id: 3, period: "2026-12", mandatory: true, calculation: "MANUAL" },
      { id: 4, period: "2026-06", mandatory: true, calculation: "AREA" },
      { id: 5, period: "2027-01", mandatory: true, calculation: "AREA" },
    ],
    invoices: [
      { feeId: 1, amount: 1000, paidAmount: 400 },
      { feeId: 2, amount: 100, paidAmount: 200 },
      { feeId: 3, amount: 0, paidAmount: 0 },
      { feeId: 4, amount: 999, paidAmount: 999 },
      { feeId: 5, amount: 999, paidAmount: 999 },
    ],
    payments: [
      { paidAt: "2026-08-01T10:00:00+07:00", amount: 400 },
      { paidAt: "2026-08-02T10:00:00+07:00", amount: 200 },
      { paidAt: "2026-12-06T10:00:00+07:00", amount: 999 },
    ],
  };
  const result = getFinancialYear(data, 2026, "2026-12-05");
  assert.equal(result.rows[0].assessed, 1000);
  assert.equal(result.rows[0].collected, 400);
  assert.equal(result.rows[0].cash, 0);
  assert.equal(result.rows[1].cash, 600);
  assert.deepEqual(result.totals, {
    assessed: 1000,
    collected: 400,
    debt: 600,
    contributions: 200,
    cash: 600,
    mandatoryCount: 2,
    pendingCount: 1,
  });
  assert.equal(result.rate, 40);
});
