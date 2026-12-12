/* Kiểm tra phải thu, đã thu, công nợ và quyên góp được phân loại đúng theo căn hộ. */
import test from "node:test";
import assert from "node:assert/strict";
import { apartmentFinancialRows } from "../src/finance.ts";
import { getFinancialYear, cashReceipts } from "../src/chart-data.ts";
import {
  createTimelineViewport,
  getTimelineSeries,
} from "../src/cash-timeline.ts";

test("apartment summary keeps invoice periods, numeric apartment order and voluntary receipts separate from debt", () => {
  const data = {
    apartments: [
      { id: 3, code: "3001" },
      { id: 2, code: "1001" },
      { id: 1, code: "601" },
      { id: 4, code: "602" },
    ],
    fees: [
      { id: 1, period: "2027-01", mandatory: true },
      { id: 2, period: "2027-01", mandatory: false },
      { id: 3, period: "2026-12", mandatory: true },
    ],
    invoices: [
      { apartmentId: 1, feeId: 1, amount: 100, paidAmount: 40 },
      { apartmentId: 1, feeId: 2, amount: 10, paidAmount: 50 },
      { apartmentId: 2, feeId: 1, amount: 200, paidAmount: 200 },
      { apartmentId: 4, feeId: 3, amount: 300, paidAmount: 100 },
      { apartmentId: 3, feeId: 99, amount: 999, paidAmount: 0 },
    ],
  };
  const rows = apartmentFinancialRows(data, "2027-01");
  assert.deepEqual(
    rows.map((row) => row.code),
    ["601", "1001"],
  );
  assert.deepEqual(
    rows.map(({ total, paid, debt, contributions }) => ({
      total,
      paid,
      debt,
      contributions,
    })),
    [
      { total: 100, paid: 40, debt: 60, contributions: 50 },
      { total: 200, paid: 200, debt: 0, contributions: 0 },
    ],
  );
  const current = getFinancialYear(
    { ...data, payments: [] },
    2027,
    "2027-01-31",
  ).rows[0];
  for (const [field, summaryField] of [
    ["total", "assessed"],
    ["paid", "collected"],
    ["debt", "debt"],
    ["contributions", "contributions"],
  ])
    assert.equal(
      rows.reduce((total, row) => total + row[field], 0),
      current[summaryField],
    );
  assert.deepEqual(
    apartmentFinancialRows(data, "2026-12").map((row) => row.code),
    ["602"],
  );
});

test("overpaid mandatory invoices never create negative apartment debt or inflate collected fees", () => {
  const rows = apartmentFinancialRows(
    {
      apartments: [{ id: 1, code: "601" }],
      fees: [{ id: 1, period: "2026-12", mandatory: true }],
      invoices: [{ apartmentId: 1, feeId: 1, amount: 100, paidAmount: 150 }],
    },
    "2026-12",
  );
  assert.equal(rows[0].total, 100);
  assert.equal(rows[0].paid, 100);
  assert.equal(rows[0].debt, 0);
  assert.equal(rows[0].contributions, 0);
});

test("household totals and cash include independent donations without creating bills or debt", () => {
  const data = {
    apartments: [
      { id: 1, code: "601" },
      { id: 2, code: "602" },
    ],
    fees: [
      { id: 1, type: "SERVICE", period: "2026-07", mandatory: true },
      { id: 2, type: "WATER", period: "2026-07", mandatory: true },
      { id: 3, type: "INTERNET", period: "2026-07", mandatory: true },
    ],
    invoices: [
      { id: 1, apartmentId: 1, feeId: 1, amount: 100, paidAmount: 50 },
      { id: 2, apartmentId: 1, feeId: 2, amount: 30, paidAmount: 0 },
      { id: 3, apartmentId: 1, feeId: 3, amount: 1200, paidAmount: 0 },
    ],
    payments: [{ amount: 50, paidAt: "2026-08-01T10:00:00+07:00" }],
    donations: [
      { apartmentId: 1, amount: 20, paidAt: "2026-07-31T18:00:00Z" },
      { apartmentId: 2, amount: 40, paidAt: "2026-08-02T10:00:00+07:00" },
      { apartmentId: 2, amount: 999, paidAt: "2026-08-06T10:00:00+07:00" },
    ],
  };
  const year = getFinancialYear(data, 2026, "2026-08-05");
  assert.equal(year.rows[0].mandatoryCount, 2); // One monthly household bill, one Internet bill.
  assert.equal(year.rows[0].assessed, 1330);
  assert.equal(year.rows[0].debt, 1280);
  assert.equal(year.rows[0].contributions, 0);
  assert.equal(year.rows[1].contributions, 60);
  assert.equal(year.rows[1].cash, 110);
  assert.deepEqual(
    getTimelineSeries(
      cashReceipts(data),
      createTimelineViewport("2026-08", "2026-08-05"),
      "2026-08-05",
    ).map((p) => p.total),
    [0, 110],
  );
  const rows = apartmentFinancialRows(
    { ...data, donations: data.donations.slice(0, 2) },
    "2026-08",
  );
  assert.deepEqual(
    rows.map(({ total, paid, debt, contributions }) => ({
      total,
      paid,
      debt,
      contributions,
    })),
    [
      { total: 0, paid: 0, debt: 0, contributions: 20 },
      { total: 0, paid: 0, debt: 0, contributions: 40 },
    ],
  );
});
