/* Kiểm tra hóa đơn gộp, thu tiền, quyên góp, phân trang và chứng từ in. */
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
  sessionStorage: dom.window.sessionStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
const { createElement } = await import("react");
const { render, fireEvent, cleanup, waitFor, within } =
  await import("@testing-library/react");
const { CollectionsWorkspace } =
  await import("../src/CollectionsWorkspace.tsx");
const { DonationForm, Donations } = await import("../src/Donations.tsx");
const { collectionReceipts, donationRanking } =
  await import("../src/collection-data.ts");
const { printHouseholdNotice, printCollectionReceipt } =
  await import("../src/lib/collection-printing.ts");
const originalFetch = globalThis.fetch;
const originalOpen = window.open;
const originalRequestAnimationFrame = window.requestAnimationFrame;
const originalCancelAnimationFrame = window.cancelAnimationFrame;
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  window.open = originalOpen;
  window.requestAnimationFrame = originalRequestAnimationFrame;
  window.cancelAnimationFrame = originalCancelAnimationFrame;
});
const reply = (value) => new Response(JSON.stringify(value), { status: 200 });
function bootstrap() {
  return {
    user: { id: 1, username: "admin", fullName: "Quản lý" },
    apartments: [
      { id: 1, code: "601", ownerName: "Nguyễn Minh Anh" },
      { id: 2, code: "602", ownerName: "Trần Thu Hà" },
    ],
    residents: [],
    vehicles: [],
    residencyEvents: [],
    fees: [
      {
        id: 1,
        name: "Phí dịch vụ",
        type: "SERVICE",
        period: "2026-12",
        dueDate: "2026-12-28",
        mandatory: true,
      },
      {
        id: 2,
        name: "Tiền nước",
        type: "WATER",
        period: "2026-12",
        dueDate: "2026-12-28",
        mandatory: true,
      },
      {
        id: 3,
        name: "Internet Viettel 360 ngày",
        type: "INTERNET",
        period: "2026-12",
        dueDate: "2026-12-28",
        mandatory: true,
      },
      {
        id: 4,
        name: "Tết",
        type: "CONTRIBUTION",
        period: "2026-12",
        mandatory: false,
      },
    ],
    invoices: [
      {
        id: 11,
        feeId: 1,
        apartmentId: 1,
        amount: 100000,
        paidAmount: 0,
        status: "UNPAID",
      },
      {
        id: 12,
        feeId: 2,
        apartmentId: 1,
        amount: 50000,
        paidAmount: 0,
        status: "UNPAID",
      },
      {
        id: 13,
        feeId: 3,
        apartmentId: 1,
        amount: 1800000,
        paidAmount: 0,
        status: "UNPAID",
      },
      {
        id: 14,
        feeId: 4,
        apartmentId: 1,
        amount: 100000,
        paidAmount: 0,
        status: "UNPAID",
      },
    ],
    payments: [],
    campaigns: [
      {
        id: 1,
        name: "Quỹ Tết",
        description: "Hỗ trợ cộng đồng dịp Tết",
        active: true,
      },
    ],
    donations: [],
  };
}
const bill = {
  billNumber: "HD-202612-1",
  apartmentId: 1,
  apartmentCode: "601",
  period: "2026-12",
  dueDate: "2026-12-28",
  amount: 150000,
  paidAmount: 0,
  remaining: 150000,
  status: "UNPAID",
  items: [
    {
      invoiceId: 11,
      feeId: 1,
      name: "Phí dịch vụ",
      type: "SERVICE",
      amount: 100000,
      paidAmount: 0,
      remaining: 100000,
      billingDetails: "",
      dueDate: "2026-12-28",
    },
    {
      invoiceId: 12,
      feeId: 2,
      name: "Tiền nước",
      type: "WATER",
      amount: 50000,
      paidAmount: 0,
      remaining: 50000,
      billingDetails: "",
      dueDate: "2026-12-28",
    },
  ],
};

test("collection receipts consolidate a household collection and exclude donations", () => {
  const data = bootstrap();
  data.payments = [
    {
      id: 1,
      invoiceId: 11,
      collectionId: "same",
      amount: 100000,
      paidAt: "2026-12-03T10:00:00",
      receiptNumber: "PT1",
    },
    {
      id: 2,
      invoiceId: 12,
      collectionId: "same",
      amount: 50000,
      paidAt: "2026-12-03T10:00:00",
      receiptNumber: "PT1",
    },
    {
      id: 3,
      invoiceId: 13,
      collectionId: "internet",
      amount: 1800000,
      paidAt: "2026-12-04T10:00:00",
      receiptNumber: "PT2",
    },
    {
      id: 4,
      invoiceId: 14,
      amount: 900000,
      paidAt: "2026-12-04T10:00:00",
      receiptNumber: "PT3",
    },
    {
      id: 5,
      invoiceId: 11,
      amount: 100000,
      paidAt: "2026-11-04T10:00:00",
      receiptNumber: "PT4",
    },
  ];
  const receipts = collectionReceipts(data, "2026-12");
  assert.equal(receipts.length, 2);
  assert.equal(
    receipts.find((row) => row.collectionId === "same").amount,
    150000,
  );
  assert.equal(
    receipts.find((row) => row.collectionId === "same").payments.length,
    2,
  );
  assert.equal(
    receipts.reduce((sum, row) => sum + row.amount, 0),
    1950000,
  );
});

test("donation rankings sum repeat contributions per household within one campaign", () => {
  const rows = donationRanking(
    [
      { campaignId: 1, apartmentId: 1, amount: 50000 },
      { campaignId: 1, apartmentId: 1, amount: 100000 },
      { campaignId: 1, apartmentId: 2, amount: 120000 },
      { campaignId: 2, apartmentId: 2, amount: 9000000 },
    ],
    1,
  );
  assert.deepEqual(
    rows.map((row) => [row.apartmentId, row.amount, row.count]),
    [
      [1, 150000, 2],
      [2, 120000, 1],
    ],
  );
});

test("invoice filters contain only bill states and never donation categories", async () => {
  globalThis.fetch = async () => reply([bill]);
  const view = render(
    createElement(CollectionsWorkspace, {
      data: bootstrap(),
      period: "2026-12",
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  await view.findByRole("button", { name: bill.billNumber });
  fireEvent.click(
    view.getByRole("combobox", { name: "Lọc trạng thái hóa đơn" }),
  );
  assert.deepEqual(
    view.getAllByRole("option").map((option) => option.textContent),
    ["Tất cả trạng thái", "Còn phải thu", "Đã thanh toán", "Quá hạn"],
  );
  assert.equal(
    view.queryByRole("option", { name: "Đóng góp tự nguyện" }),
    null,
  );
});

test("monthly bill shows its line items and collects a partial payment atomically", async () => {
  const calls = [];
  let saved = 0;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, body: options.body && JSON.parse(options.body) });
    return reply(path.includes("?period=") ? [bill] : { bill, payments: [] });
  };
  const view = render(
    createElement(CollectionsWorkspace, {
      data: bootstrap(),
      period: "2026-12",
      onSaved: async () => {
        saved++;
      },
      onNotice: () => {},
    }),
  );
  await waitFor(() =>
    assert.ok(view.getByRole("button", { name: bill.billNumber })),
  );
  assert.equal(view.queryByRole("button", { name: "Chi tiết" }), null);
  assert.equal(view.queryByText("Internet Viettel 360 ngày"), null);
  fireEvent.click(view.getByRole("button", { name: bill.billNumber }));
  const detail = view.getByRole("dialog", { name: bill.billNumber });
  assert.ok(within(detail).getByRole("rowheader", { name: "Phí dịch vụ" }));
  assert.ok(within(detail).getByRole("rowheader", { name: "Tiền nước" }));
  fireEvent.click(
    within(detail).getByRole("button", { name: "Thu tiền", exact: true }),
  );
  const dialog = view.getByRole("dialog", { name: "Thu tiền hóa đơn" });
  fireEvent.change(within(dialog).getByLabelText(/Số tiền thực nhận/), {
    target: { value: "70000" },
  });
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Xác nhận thu tiền" }),
  );
  await waitFor(() => assert.equal(saved, 1));
  const post = calls.find((call) =>
    call.path.endsWith("/household-invoices/collect"),
  );
  assert.deepEqual(post.body, {
    apartmentId: 1,
    period: "2026-12",
    amount: 70000,
    method: "BANK_TRANSFER",
    payerName: "Nguyễn Minh Anh",
    note: "",
  });
  assert.equal(calls.filter((call) => call.path === "/api/payments").length, 0);
});

test("household invoice summary keeps line balances together and reveals frozen utility calculations on demand", async () => {
  const detailedBill = structuredClone(bill);
  detailedBill.items[1].billingDetails = JSON.stringify({
    kind: "METERED",
    type: "WATER",
    usage: 10,
    net: 45000,
    vat: 5000,
    other: 0,
    total: 50000,
    tariff: {
      name: "Giá nước đã chốt",
      tiers: [{ upperLimit: null, unitPrice: 4500 }],
      vatPercent: 10,
      otherFeePercent: 0,
    },
    readings: [
      { serial: "W-601", previousValue: 120, currentValue: 130, usage: 10 },
    ],
  });
  const data = bootstrap();
  data.fees[1].name = "Tên khoản thu hiện tại đã đổi";
  globalThis.fetch = async () => reply([detailedBill]);
  const view = render(
    createElement(CollectionsWorkspace, {
      data,
      period: "2026-12",
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  fireEvent.click(await view.findByRole("button", { name: bill.billNumber }));
  const dialog = view.getByRole("dialog", { name: bill.billNumber });
  const summary = within(dialog).getByRole("tabpanel", { name: "Tổng hợp" });
  assert.equal(within(summary).getAllByRole("row").length, 3);
  const water = within(summary).getByRole("row", { name: /Tiền nước/ });
  assert.match(water.textContent, /120 → 130 · 10 m³/);
  assert.deepEqual(
    within(water)
      .getAllByRole("cell")
      .map((cell) => cell.textContent),
    ["50.000 ₫", "0 ₫", "50.000 ₫"],
  );
  assert.equal(within(dialog).queryByText(/Giá nước đã chốt/), null);
  fireEvent.click(within(dialog).getByRole("tab", { name: "Cách tính" }));
  assert.equal(within(dialog).queryByRole("table"), null);
  assert.ok(within(dialog).getByText("Biểu giá: Giá nước đã chốt"));
  assert.ok(within(dialog).getByText(/10 m³ × 4\.500/));
  assert.equal(
    within(dialog).queryByText("Tên khoản thu hiện tại đã đổi"),
    null,
  );
  fireEvent.keyDown(within(dialog).getByRole("tab", { name: "Cách tính" }), {
    key: "ArrowLeft",
  });
  assert.ok(within(dialog).getByRole("tabpanel", { name: "Tổng hợp" }));
  assert.ok(
    within(dialog).getByRole("button", { name: "Thu tiền", exact: true }),
  );
});

test("Internet remains a separate invoice collected through its own payment endpoint", async () => {
  const calls = [];
  let saved = 0;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, body: options.body && JSON.parse(options.body) });
    return reply(path.includes("?period=") ? [bill] : {});
  };
  const view = render(
    createElement(CollectionsWorkspace, {
      data: bootstrap(),
      period: "2026-12",
      onSaved: async () => {
        saved++;
      },
      onNotice: () => {},
    }),
  );
  await waitFor(() =>
    assert.ok(view.getByRole("button", { name: bill.billNumber })),
  );
  fireEvent.click(view.getByRole("button", { name: /Internet thu hộ/ }));
  assert.ok(view.getByText("Internet Viettel 360 ngày"));
  assert.equal(view.queryByRole("button", { name: "Chi tiết" }), null);
  fireEvent.click(view.getByRole("button", { name: "HĐ #00013" }));
  const detail = view.getByRole("dialog", { name: "HĐ #00013" });
  fireEvent.click(
    within(detail).getByRole("button", { name: "Đóng", exact: true }),
  );
  assert.equal(view.queryByRole("button", { name: bill.billNumber }), null);
  fireEvent.click(view.getByRole("button", { name: "Thu tiền", exact: true }));
  fireEvent.click(view.getByRole("button", { name: "Xác nhận thu tiền" }));
  await waitFor(() => assert.equal(saved, 1));
  assert.equal(
    calls.find((call) => call.path === "/api/payments").body.invoiceId,
    13,
  );
  assert.equal(
    calls.find((call) => call.path === "/api/payments").body.amount,
    1800000,
  );
  assert.equal(
    calls.some((call) => call.path.endsWith("household-invoices/collect")),
    false,
  );
});

test("a collection receipt opens from its code without a duplicate view button", async () => {
  const data = bootstrap();
  data.payments = [
    {
      id: 1,
      invoiceId: 11,
      collectionId: "receipt-1",
      receiptNumber: "PT-202612-1",
      amount: 50000,
      paidAt: "2026-12-05T10:00:00",
      payerName: "Nguyễn Minh Anh",
      collectorName: "Quản lý",
      method: "CASH",
      note: "Thu kỳ 12/2026",
    },
  ];
  globalThis.fetch = async () => reply([bill]);
  const view = render(
    createElement(CollectionsWorkspace, {
      data,
      period: "2026-12",
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  await view.findByRole("button", { name: bill.billNumber });
  fireEvent.click(view.getByRole("button", { name: /Giao dịch thu phí/ }));
  assert.equal(view.queryByRole("button", { name: "Xem phiếu" }), null);
  assert.ok(view.getByRole("button", { name: "In phiếu thu" }));
  fireEvent.click(view.getByRole("button", { name: "PT-202612-1" }));
  const dialog = view.getByRole("dialog", { name: "Phiếu thu PT-202612-1" });
  assert.ok(within(dialog).getByText("Thu kỳ 12/2026", { exact: false }));
});

test("donation collection sends only household, campaign, and amount without an invoice", async () => {
  const calls = [];
  let saved = 0;
  globalThis.fetch = async (path, options) => {
    calls.push({ path, body: JSON.parse(options.body) });
    return reply({ id: 1 });
  };
  const view = render(
    createElement(DonationForm, {
      data: bootstrap(),
      onClose: () => {},
      onSaved: async () => {
        saved++;
      },
    }),
  );
  fireEvent.change(view.getByLabelText(/Số tiền quyên góp/), {
    target: { value: "250000" },
  });
  fireEvent.click(view.getByRole("button", { name: "Ghi nhận quyên góp" }));
  await waitFor(() => assert.equal(saved, 1));
  assert.deepEqual(calls, [
    {
      path: "/api/donations",
      body: { apartmentId: 1, campaignId: 1, amount: 250000 },
    },
  ]);
});

test("campaign board shows the top ten and keeps its detail frame across pages and tabs", () => {
  const data = bootstrap();
  data.campaigns[0].description = "";
  data.apartments = Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    code: String(601 + index),
    ownerName: `Chủ hộ ${index + 1}`,
  }));
  data.donations = data.apartments.map((apartment) => ({
    id: apartment.id,
    campaignId: 1,
    apartmentId: apartment.id,
    amount: apartment.id * 10000,
    paidAt: "2026-12-05T10:00:00",
    receiptNumber: `QG${apartment.id}`,
    payerName: apartment.ownerName,
    method: "CASH",
    collectorName: "Quản lý",
    note: "",
  }));
  const view = render(
    createElement(Donations, {
      data,
      onCollect: () => {},
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  const board = view.getByRole("region", { name: "Quỹ Tết" });
  assert.equal(within(board).queryByText(/Dữ liệu demo/), null);
  for (const [rank, medal] of ["gold", "silver", "bronze"].entries()) {
    assert.ok(
      within(board)
        .getByText(String(rank + 1), { exact: true })
        .classList.contains(medal),
    );
  }
  assert.equal(within(board).getAllByRole("row").length, 11);
  assert.ok(within(board).getByText("Chủ hộ 12"));
  assert.equal(within(board).queryByText("Chủ hộ 1", { exact: true }), null);
  fireEvent.click(within(board).getByRole("button", { name: "Xem đầy đủ" }));
  const dialog = view.getByRole("dialog", { name: "Quỹ Tết" });
  assert.ok(dialog.classList.contains("donation-details-dialog"));
  assert.equal(within(dialog).getAllByRole("columnheader").length, 4);
  assert.equal(
    within(dialog).queryByRole("button", { name: "Xem giao dịch" }),
    null,
  );
  assert.equal(within(dialog).getAllByRole("row").length, 9);
  fireEvent.click(within(dialog).getByRole("button", { name: "Trang sau" }));
  assert.equal(within(dialog).getAllByRole("row").length, 5);
  assert.equal(view.getByRole("dialog", { name: "Quỹ Tết" }), dialog);
  assert.ok(within(dialog).getByRole("button", { name: "Đóng", exact: true }));
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Lịch sử quyên góp" }),
  );
  assert.ok(within(dialog).getByRole("button", { name: "QG12" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "QG12" }));
  assert.ok(view.getByRole("dialog", { name: "Phiếu quyên góp QG12" }));
});

test("campaign carousel supports mouse dragging, cancellation, keyboard and collection actions", () => {
  const calls = [];
  const data = bootstrap();
  data.campaigns = Array.from({ length: 6 }, (_, index) => ({
    ...data.campaigns[0],
    id: index + 1,
    name: `Quỹ ${index + 1}`,
  }));
  const view = render(
    createElement(Donations, {
      data,
      onCollect: (id) => calls.push(id),
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  const carousel = view.getByRole("region", { name: "Các quỹ quyên góp" });
  Object.defineProperties(carousel, {
    clientWidth: { value: 900, configurable: true },
    scrollWidth: { value: 1816, configurable: true },
  });
  let captured = null;
  carousel.setPointerCapture = (id) => {
    captured = id;
  };
  carousel.hasPointerCapture = (id) => captured === id;
  carousel.releasePointerCapture = () => {
    captured = null;
  };
  carousel.scrollBy = ({ left }) => {
    carousel.scrollLeft = Math.max(
      0,
      Math.min(916, carousel.scrollLeft + left),
    );
    fireEvent.scroll(carousel);
  };
  fireEvent(window, new window.Event("resize"));
  function pointer(type, x, target = carousel) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      pointerType: "mouse",
      button: 0,
      pointerId: 1,
      clientX: x,
    });
    fireEvent(target, event);
  }
  pointer("pointerdown", 500);
  pointer("pointermove", 200);
  assert.equal(carousel.scrollLeft, 300);
  assert.ok(carousel.classList.contains("is-dragging"));
  assert.equal(captured, 1);
  pointer("pointercancel", 200);
  assert.equal(captured, null);
  assert.equal(carousel.classList.contains("is-dragging"), false);
  fireEvent.keyDown(carousel, { key: "ArrowRight" });
  assert.equal(carousel.scrollLeft, 916);
  assert.equal(view.queryByRole("button", { name: "Xem quỹ trước" }), null);
  assert.equal(view.queryByRole("button", { name: "Xem quỹ sau" }), null);
  fireEvent.keyDown(carousel, { key: "ArrowLeft" });
  assert.equal(carousel.scrollLeft, 0);
  fireEvent.click(view.getByRole("button", { name: "Thu tiền quyên góp" }));
  const receive = within(view.getByRole("region", { name: "Quỹ 2" })).getByRole(
    "button",
    { name: "Nhận quyên góp" },
  );
  pointer("pointerdown", 400, receive);
  pointer("pointermove", 200, receive);
  fireEvent.click(receive);
  assert.deepEqual(calls, [undefined, 2]);
  assert.equal(carousel.scrollLeft, 0);
});

test("releasing a dragged campaign settles gradually and another grab interrupts it", () => {
  let frameId = 0;
  const frames = new Map();
  window.requestAnimationFrame = (callback) => {
    frames.set(++frameId, callback);
    return frameId;
  };
  window.cancelAnimationFrame = (id) => frames.delete(id);
  const data = bootstrap();
  data.campaigns = Array.from({ length: 6 }, (_, index) => ({
    ...data.campaigns[0],
    id: index + 1,
    name: `Quỹ ${index + 1}`,
  }));
  const view = render(
    createElement(Donations, {
      data,
      onCollect: () => {},
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  const carousel = view.getByRole("region", { name: "Các quỹ quyên góp" });
  Object.defineProperties(carousel, {
    clientWidth: { value: 900 },
    scrollWidth: { value: 1800 },
  });
  Array.from(carousel.children).forEach((child, index) =>
    Object.defineProperty(child, "offsetLeft", { value: index * 300 }),
  );
  carousel.setPointerCapture = () => {};
  carousel.hasPointerCapture = () => false;
  function pointer(type, x) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, {
      pointerType: "mouse",
      button: 0,
      pointerId: 1,
      clientX: x,
    });
    fireEvent(carousel, event);
  }
  function tick(time) {
    const current = [...frames.values()];
    frames.clear();
    current.forEach((callback) => callback(time));
  }
  pointer("pointerdown", 500);
  pointer("pointermove", 150);
  pointer("pointerup", 150);
  assert.equal(carousel.scrollLeft, 350);
  tick(0);
  tick(300);
  assert.ok(carousel.scrollLeft > 300 && carousel.scrollLeft < 350);
  tick(600);
  assert.equal(carousel.scrollLeft, 300);
  assert.equal(frames.size, 0);
  pointer("pointerdown", 500);
  pointer("pointermove", 450);
  pointer("pointerup", 450);
  tick(1000);
  tick(1100);
  const interruptedAt = carousel.scrollLeft;
  pointer("pointerdown", 500);
  assert.equal(frames.size, 0);
  tick(1600);
  assert.equal(carousel.scrollLeft, interruptedAt);
});

test("native touch scrolling waits until the finger is lifted before aligning campaigns", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let requested = 0;
  window.requestAnimationFrame = () => ++requested;
  window.cancelAnimationFrame = () => {};
  const data = bootstrap();
  data.campaigns = Array.from({ length: 6 }, (_, index) => ({
    ...data.campaigns[0],
    id: index + 1,
    name: `Quỹ ${index + 1}`,
  }));
  const view = render(
    createElement(Donations, {
      data,
      onCollect: () => {},
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  const carousel = view.getByRole("region", { name: "Các quỹ quyên góp" });
  Object.defineProperties(carousel, {
    clientWidth: { value: 900 },
    scrollWidth: { value: 1800 },
  });
  Array.from(carousel.children).forEach((child, index) =>
    Object.defineProperty(child, "offsetLeft", { value: index * 300 }),
  );
  fireEvent.touchStart(carousel, { touches: [{ identifier: 1 }] });
  fireEvent.pointerCancel(carousel, { pointerType: "touch", pointerId: 1 });
  carousel.scrollLeft = 350;
  fireEvent.scroll(carousel);
  context.mock.timers.tick(500);
  assert.equal(requested, 0);
  assert.equal(carousel.scrollLeft, 350);
  fireEvent.touchEnd(carousel, { touches: [] });
  context.mock.timers.tick(160);
  assert.equal(requested, 1);
});

test("donation history is searched directly without redundant household transaction actions", () => {
  const data = bootstrap();
  data.apartments[1].code = "1601";
  data.donations = [1, 2].map((id) => ({
    id,
    campaignId: 1,
    apartmentId: id,
    amount: 100000,
    paidAt: "2026-12-05T10:00:00",
    receiptNumber: `QG${id}`,
    payerName: data.apartments[id - 1].ownerName,
    method: "CASH",
    collectorName: "Quản lý",
    note: "",
  }));
  const view = render(
    createElement(Donations, {
      data,
      onCollect: () => {},
      onSaved: async () => {},
      onNotice: () => {},
    }),
  );
  fireEvent.click(view.getByRole("button", { name: "Xem đầy đủ" }));
  const dialog = view.getByRole("dialog", { name: "Quỹ Tết" });
  assert.equal(
    within(dialog).queryByRole("button", { name: "Xem giao dịch" }),
    null,
  );
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Lịch sử quyên góp" }),
  );
  assert.ok(within(dialog).getByRole("button", { name: "QG2" }));
  const search = within(dialog).getByLabelText(
    "Tìm hộ hoặc giao dịch quyên góp",
  );
  fireEvent.change(search, { target: { value: "Nguyễn Minh Anh" } });
  assert.ok(within(dialog).getByRole("button", { name: "QG1" }));
  assert.equal(within(dialog).queryByRole("button", { name: "QG2" }), null);
  fireEvent.change(search, { target: { value: "" } });
  assert.ok(within(dialog).getByRole("button", { name: "QG2" }));
});

test("printed household bills and grouped receipts retain all line items and escape user text", () => {
  const data = bootstrap(),
    documents = [];
  data.apartments[0].ownerName = '<script>alert("owner")</script>';
  window.open = () => ({
    opener: {},
    document: { write: (html) => documents.push(html), close: () => {} },
    focus: () => {},
  });
  printHouseholdNotice(bill, data);
  data.payments = [11, 12].map((invoiceId, index) => ({
    id: index + 1,
    invoiceId,
    collectionId: "group",
    amount: index === 0 ? 100000 : 50000,
    paidAt: "2026-12-05T10:00:00",
    receiptNumber: "PT-GROUP",
    payerName: '<img src=x onerror="alert(1)">',
    method: "CASH",
    collectorName: "Quản lý",
    note: "",
  }));
  printCollectionReceipt(collectionReceipts(data, "2026-12")[0], data);
  assert.equal(documents.length, 2);
  for (const html of documents) {
    assert.match(html, /Phí dịch vụ/);
    assert.match(html, /Tiền nước/);
    assert.match(html, /150\.000/);
    assert.doesNotMatch(html, /Internet Viettel|Quỹ Tết/);
  }
  assert.match(documents[0], /&lt;script&gt;/);
  assert.doesNotMatch(documents[0], /<script>/);
  assert.match(documents[1], /&lt;img/);
  assert.doesNotMatch(documents[1], /<img/);
});
