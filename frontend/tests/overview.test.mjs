/* Kiểm tra số liệu Tổng quan, lọc công nợ căn hộ và chuyển kỳ báo cáo. */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, test } from "node:test";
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
const { createElement, useState } = await import("react");
const { render, fireEvent, cleanup, within } =
  await import("@testing-library/react");
const { Overview } = await import("../src/Overview.tsx");
const { money } = await import("../src/lib/format.ts");
beforeEach((context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2027-01-31T12:00:00+07:00"),
  });
});
afterEach(cleanup);

const data = {
  apartments: [
    { id: 2, code: "1001", ownerName: "Trần Thu Hà", status: "VACANT" },
    { id: 1, code: "601", ownerName: "Nguyễn Minh Anh", status: "OCCUPIED" },
    { id: 3, code: "3001", ownerName: "Lê Đức Huy", status: "OCCUPIED" },
    { id: 4, code: "602", ownerName: "Phạm Ngọc Lan", status: "OCCUPIED" },
  ],
  residents: [{ id: 1 }, { id: 2 }],
  vehicles: [{ id: 1 }],
  fees: [
    { id: 1, period: "2027-01", mandatory: true, calculation: "AREA" },
    { id: 2, period: "2027-01", mandatory: false, calculation: "FIXED" },
    { id: 3, period: "2026-12", mandatory: true, calculation: "AREA" },
  ],
  invoices: [
    { id: 1, apartmentId: 1, feeId: 1, amount: 100, paidAmount: 40 },
    { id: 2, apartmentId: 2, feeId: 1, amount: 200, paidAmount: 200 },
    { id: 3, apartmentId: 1, feeId: 2, amount: 10, paidAmount: 50 },
    { id: 4, apartmentId: 4, feeId: 3, amount: 300, paidAmount: 100 },
    { id: 5, apartmentId: 3, feeId: 1, amount: 0, paidAmount: 0 },
  ],
  payments: [
    { invoiceId: 1, amount: 40, paidAt: "2027-02-01T10:00:00+07:00" },
    { invoiceId: 2, amount: 200, paidAt: "2027-01-15T10:00:00+07:00" },
    { invoiceId: 4, amount: 100, paidAt: "2027-01-20T10:00:00+07:00" },
    { invoiceId: 3, amount: 50, paidAt: "2027-01-21T10:00:00+07:00" },
  ],
};

function metric(view, title, amount) {
  const section = view
    .getByText(title, { selector: "span" })
    .closest("section");
  assert.ok(within(section).getByText(money(amount).replaceAll("\u00a0", " ")));
}

test("one overview separates cash from invoice-period collection and shares the same totals with apartment and history views", () => {
  const selected = [];
  const view = render(
    createElement(Overview, {
      data,
      period: "2027-01",
      onPeriodChange: () => {},
      onApartment: (apartment) => selected.push(apartment.id),
    }),
  );
  metric(view, "Phải thu bắt buộc", 300);
  metric(view, "Đã thu cho kỳ", 240);
  metric(view, "Công nợ kỳ này", 60);
  metric(view, "Thực nhận trong kỳ", 350);
  assert.ok(view.getByText("80% giá trị phí bắt buộc"));
  assert.ok(
    within(
      view.getByRole("region", { name: "Hiện trạng tòa nhà hiện tại" }),
    ).getByText("3/4"),
  );
  assert.equal(view.queryByText("Tài chính 6 tháng"), null);
  const apartments = within(
    view.getByRole("region", { name: "Thu phí theo căn hộ" }),
  );
  assert.equal(apartments.getAllByRole("columnheader").length, 5);
  assert.match(apartments.getAllByRole("row")[1].textContent, /^601/);
  assert.match(apartments.getAllByRole("row")[2].textContent, /^1001/);
  fireEvent.click(apartments.getByRole("button", { name: /601/ }));
  assert.deepEqual(selected, [1]);
  fireEvent.change(apartments.getByLabelText("Lọc công nợ căn hộ"), {
    target: { value: "debt" },
  });
  assert.equal(apartments.getAllByRole("row").length, 2);
  assert.equal(apartments.queryByRole("button", { name: /1001/ }), null);
  fireEvent.change(apartments.getByLabelText("Lọc công nợ căn hộ"), {
    target: { value: "settled" },
  });
  assert.equal(apartments.getAllByRole("row").length, 3);
  assert.ok(apartments.getByRole("button", { name: /1001/ }));
  assert.ok(apartments.getByRole("button", { name: /3001/ }));
  assert.equal(apartments.queryByRole("button", { name: /601/ }), null);
  fireEvent.change(apartments.getByLabelText("Tìm căn hộ hoặc chủ sở hữu"), {
    target: { value: "Lê Đức Huy" },
  });
  assert.equal(apartments.getAllByRole("row").length, 2);
  assert.ok(apartments.getByRole("button", { name: /3001/ }));
  fireEvent.change(apartments.getByLabelText("Lọc công nợ căn hộ"), {
    target: { value: "all" },
  });
  fireEvent.change(apartments.getByLabelText("Tìm căn hộ hoặc chủ sở hữu"), {
    target: { value: "tran thu ha" },
  });
  assert.equal(apartments.getAllByRole("row").length, 2);
  assert.ok(apartments.getByRole("button", { name: /1001/ }));

  const history = within(
    view.getByRole("region", { name: "Lịch sử tài chính" }),
  );
  assert.ok(history.getByRole("group", { name: /Biểu đồ tiền thực nhận/ }));
  assert.equal(history.queryByRole("table"), null);
  fireEvent.click(history.getByRole("tab", { name: "Bảng số liệu" }));
  assert.equal(history.queryByRole("img"), null);
  const january = history.getByRole("row", { name: /^1\/2027/ });
  assert.deepEqual(
    [...january.children].map((cell) => cell.textContent),
    ["1/2027", money(300), money(240), money(60), money(50), money(350)],
  );
  const tableTab = history.getByRole("tab", { name: "Bảng số liệu" });
  fireEvent.keyDown(tableTab, { key: "ArrowLeft" });
  assert.equal(
    history
      .getByRole("tab", { name: "Biểu đồ thực nhận" })
      .getAttribute("aria-selected"),
    "true",
  );
  assert.equal(history.queryByRole("table"), null);
});

test("changing the selected month updates financial values and apartment rows while current building counts remain current", () => {
  function Harness() {
    const [period, setPeriod] = useState("2027-01");
    return createElement(Overview, {
      data,
      period,
      onPeriodChange: setPeriod,
      onApartment: () => {},
    });
  }
  const view = render(createElement(Harness));
  fireEvent.click(view.getByRole("button", { name: "Kỳ báo cáo" }));
  const calendar = within(
    view.getByRole("dialog", { name: "Chọn kỳ · Kỳ báo cáo" }),
  );
  fireEvent.click(calendar.getByRole("button", { name: "Năm trước" }));
  fireEvent.click(calendar.getByRole("button", { name: "Kỳ 12", exact: true }));
  metric(view, "Phải thu bắt buộc", 300);
  metric(view, "Đã thu cho kỳ", 100);
  metric(view, "Công nợ kỳ này", 200);
  metric(view, "Thực nhận trong kỳ", 0);
  const apartments = within(
    view.getByRole("region", { name: "Thu phí theo căn hộ" }),
  );
  assert.equal(apartments.getAllByRole("row").length, 2);
  assert.ok(apartments.getByRole("button", { name: /602/ }));
  assert.equal(apartments.queryByRole("button", { name: /601/ }), null);
});
