/* Kiểm tra lựa chọn năm và các giá trị tổng hợp trên bảng tài chính. */
import { JSDOM } from "jsdom";
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
dom.window.HTMLElement.prototype.scrollIntoView = function () {};

const { createElement } = await import("react");
const { render, fireEvent, cleanup } = await import("@testing-library/react");
const { FinancialYearTable } =
  await import("../src/components/FinancialYearTable.tsx");
const { FinancialHistory } =
  await import("../src/components/FinancialHistory.tsx");
const { money } = await import("../src/lib/format.ts");

afterEach(cleanup);

const emptyData = { fees: [], invoices: [], payments: [] };
const data = {
  fees: [
    { id: 1, period: "2026-07", mandatory: true, calculation: "AREA" },
    { id: 2, period: "2026-08", mandatory: false, calculation: "FIXED" },
    { id: 3, period: "2026-12", mandatory: true, calculation: "AREA" },
    { id: 4, period: "2026-06", mandatory: true, calculation: "AREA" },
    { id: 5, period: "2027-01", mandatory: true, calculation: "AREA" },
  ],
  invoices: [
    { feeId: 1, amount: 1000, paidAmount: 400 },
    { feeId: 2, amount: 100, paidAmount: 200 },
    { feeId: 3, amount: 500, paidAmount: 500 },
    { feeId: 4, amount: 999, paidAmount: 999 },
    { feeId: 5, amount: 999, paidAmount: 999 },
  ],
  payments: [
    { invoiceId: 1, paidAt: "2026-08-01T10:00:00+07:00", amount: 400 },
    { invoiceId: 2, paidAt: "2026-08-02T10:00:00+07:00", amount: 200 },
    { invoiceId: 3, paidAt: "2027-01-01T10:00:00+07:00", amount: 500 },
    { invoiceId: 4, paidAt: "2026-06-30T10:00:00+07:00", amount: 999 },
    { invoiceId: 5, paidAt: "2028-01-01T10:00:00+07:00", amount: 999 },
  ],
};

const rowValues = (row) => [...row.children].map((cell) => cell.textContent);
const bodyPeriods = (view) =>
  [...view.container.querySelectorAll("tbody th")].map(
    (cell) => cell.textContent,
  );

test("2026 table starts in July, displays six financial columns and excludes earlier or future years", () => {
  const view = render(
    createElement(FinancialYearTable, { data, today: "2026-12-05" }),
  );
  assert.equal(view.getAllByRole("columnheader").length, 6);
  assert.deepEqual(bodyPeriods(view), [
    "7/2026",
    "8/2026",
    "9/2026",
    "10/2026",
    "11/2026",
    "12/2026",
  ]);
  const year = view.getByRole("combobox", { name: "Năm" });
  assert.equal(year.value, "2026");
  fireEvent.focus(year);
  assert.deepEqual(
    view.getAllByRole("option").map((option) => option.textContent),
    ["2026"],
  );
  assert.equal(view.queryByRole("option", { name: "2025" }), null);
  assert.equal(view.queryByRole("option", { name: "2027" }), null);
});

test("current year ends at the current month and switching years shows all previous-year periods", () => {
  const view = render(
    createElement(FinancialYearTable, { data: emptyData, today: "2027-03-04" }),
  );
  assert.deepEqual(bodyPeriods(view), ["1/2027", "2/2027", "3/2027"]);
  const year = view.getByRole("combobox", { name: "Năm" });
  fireEvent.focus(year);
  assert.deepEqual(
    view.getAllByRole("option").map((option) => option.textContent),
    ["2026", "2027"],
  );
  fireEvent.click(view.getByRole("option", { name: "2026" }));
  assert.equal(year.value, "2026");
  assert.ok(view.getByRole("region", { name: "Bảng tài chính năm 2026" }));
  assert.deepEqual(bodyPeriods(view), [
    "7/2026",
    "8/2026",
    "9/2026",
    "10/2026",
    "11/2026",
    "12/2026",
  ]);
  fireEvent.click(year);
  fireEvent.click(view.getByRole("option", { name: "2027" }));
  assert.deepEqual(bodyPeriods(view), ["1/2027", "2/2027", "3/2027"]);
});

test("year totals follow invoice periods while late cash appears only in its receipt year", () => {
  const view = render(
    createElement(FinancialYearTable, { data, today: "2027-03-04" }),
  );
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^1\/2027 / })), [
    "1/2027",
    money(999),
    money(999),
    money(0),
    money(0),
    money(500),
  ]);
  const year = view.getByRole("combobox", { name: "Năm" });
  fireEvent.focus(year);
  fireEvent.click(view.getByRole("option", { name: "2026" }));
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^7\/2026 / })), [
    "7/2026",
    money(1000),
    money(400),
    money(600),
    money(0),
    money(0),
  ]);
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^8\/2026 / })), [
    "8/2026",
    money(0),
    money(0),
    money(0),
    money(200),
    money(600),
  ]);
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^12\/2026 / })), [
    "12/2026",
    money(500),
    money(500),
    money(0),
    money(0),
    money(0),
  ]);
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^Tổng năm / })), [
    "Tổng năm",
    money(1500),
    money(900),
    money(600),
    money(200),
    money(600),
  ]);
});

test("before service starts the year chooser is disabled, no periods appear and annual totals stay zero", () => {
  const view = render(
    createElement(FinancialYearTable, { data, today: "2026-06-30" }),
  );
  assert.equal(view.getByRole("combobox", { name: "Năm" }).disabled, true);
  assert.deepEqual(bodyPeriods(view), []);
  assert.ok(view.getByText("Chưa có kỳ tài chính trong năm này."));
  assert.deepEqual(rowValues(view.getByRole("row", { name: /^Tổng năm / })), [
    "Tổng năm",
    money(0),
    money(0),
    money(0),
    money(0),
    money(0),
  ]);
});

test("history keeps the table year chooser beside the tabs and preserves its selection across views", () => {
  const view = render(
    createElement(FinancialHistory, {
      data: emptyData,
      period: "2027-03",
      today: "2027-03-04",
    }),
  );
  fireEvent.click(view.getByRole("tab", { name: "Bảng số liệu" }));
  const year = view.getByRole("combobox", { name: "Năm" });
  const header = view.container.querySelector(".financial-history-header");
  assert.ok(header.contains(year));
  assert.ok(header.contains(view.getByRole("tablist")));
  assert.equal(view.getByRole("tabpanel").contains(year), false);
  fireEvent.focus(year);
  fireEvent.click(view.getByRole("option", { name: "2026" }));
  assert.deepEqual(bodyPeriods(view), [
    "7/2026",
    "8/2026",
    "9/2026",
    "10/2026",
    "11/2026",
    "12/2026",
  ]);
  fireEvent.click(view.getByRole("tab", { name: "Biểu đồ thực nhận" }));
  assert.equal(header.querySelector(".financial-year-choice"), null);
  fireEvent.click(view.getByRole("tab", { name: "Bảng số liệu" }));
  assert.equal(view.getByRole("combobox", { name: "Năm" }).value, "2026");
});
