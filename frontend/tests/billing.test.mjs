/* Kiểm tra thao tác ghi chỉ số, thiết lập công tơ, biểu giá và đăng ký internet. */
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
const { createElement, StrictMode } = await import("react");
const { render, fireEvent, cleanup, waitFor, within } =
  await import("@testing-library/react");
const { UtilityBilling } = await import("../src/UtilityBilling.tsx");
const { InternetBilling } = await import("../src/InternetBilling.tsx");
const { billingSections } = await import("../src/lib/billing-details.ts");
const { printNotice } = await import("../src/lib/printing.ts");
const originalFetch = globalThis.fetch;
afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});
const apartments = [
  { id: 1, code: "601", floor: 6, ownerName: "Nguyễn Minh Anh" },
  { id: 2, code: "1001", floor: 10, ownerName: "Trần Thu Hà" },
];
const tariff = {
  id: 1,
  type: "ELECTRICITY",
  name: "Giá đã khai báo",
  effectiveFrom: "2027-01-01",
  tiersJson: '[{"upperLimit":null,"unitPrice":2000}]',
  vatPercent: 0,
  otherFeePercent: 0,
};
function reply(value) {
  return new Response(JSON.stringify(value), { status: 200 });
}

test("bulk readings preserve zero versus missing, require preview, and publish only after confirmation", async () => {
  const calls = [];
  let published = 0;
  const draft = {
    batch: {
      id: 9,
      type: "ELECTRICITY",
      period: "2027-01",
      tariffId: 1,
      dueDate: "2027-01-28",
      status: "DRAFT",
    },
    tariff,
    readings: [1, 2].map((id) => ({
      id,
      meterId: id,
      apartmentId: id,
      apartmentCode: apartments[id - 1].code,
      serial: `M-${id}`,
      previousValue: 0,
      currentValue: null,
      usage: null,
      amount: null,
      warning: null,
    })),
    total: 0,
    missingCount: 2,
    warnings: [],
    previewToken: "initial",
    canPublish: false,
  };
  globalThis.fetch = async (path, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, body });
    if (path === "/api/billing/setup")
      return reply({
        tariffs: [tariff],
        meters: [],
        internetPlans: [],
        internetSubscriptions: [],
      });
    if (path.includes("utility-batches?")) return reply([draft]);
    if (path.endsWith("/readings")) {
      for (const reading of body.readings) {
        const row = draft.readings.find(
          (item) => item.meterId === reading.meterId,
        );
        row.currentValue = reading.currentValue;
        row.usage = reading.currentValue;
        row.amount =
          reading.currentValue == null ? null : reading.currentValue * 2000;
      }
      draft.missingCount = draft.readings.filter(
        (row) => row.currentValue == null,
      ).length;
      draft.canPublish = draft.missingCount === 0;
      draft.total = draft.readings.reduce(
        (total, row) => total + (row.amount ?? 0),
        0,
      );
      draft.previewToken = `token-${calls.length}`;
      return reply(draft);
    }
    if (path.endsWith("/preview")) return reply(draft);
    if (path.endsWith("/publish")) {
      assert.equal(body.previewToken, draft.previewToken);
      draft.batch.status = "PUBLISHED";
      return reply(draft);
    }
    throw new Error(`Unexpected request: ${path}`);
  };
  const view = render(
    createElement(UtilityBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {
        published++;
      },
    }),
  );
  const first = await view.findByLabelText("Chỉ số mới công tơ M-1, căn 601");
  const second = view.getByLabelText("Chỉ số mới công tơ M-2, căn 1001");
  fireEvent.change(first, { target: { value: "0" } });
  fireEvent.click(view.getByRole("button", { name: "Lưu nháp" }));
  await waitFor(() =>
    assert.equal(
      calls.filter((call) => call.path.endsWith("/readings")).length,
      1,
    ),
  );
  assert.deepEqual(
    calls.find((call) => call.path.endsWith("/readings")).body.readings,
    [
      { meterId: 1, currentValue: 0 },
      { meterId: 2, currentValue: null },
    ],
  );
  await waitFor(() => assert.ok(view.getByText(/Đã lưu nháp chỉ số/)));
  assert.equal(
    view.getByRole("button", { name: "Phát hành hóa đơn", exact: true })
      .disabled,
    true,
  );
  fireEvent.change(second, { target: { value: "5" } });
  fireEvent.click(view.getByRole("button", { name: "Xem trước", exact: true }));
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Phát hành hóa đơn", exact: true })
        .disabled,
      false,
    ),
  );
  assert.equal(
    calls.some((call) => call.path.endsWith("/publish")),
    false,
  );
  fireEvent.click(
    view.getByRole("button", { name: "Phát hành hóa đơn", exact: true }),
  );
  assert.equal(
    calls.some((call) => call.path.endsWith("/publish")),
    false,
  );
  fireEvent.click(view.getByRole("button", { name: "Xác nhận phát hành" }));
  await waitFor(() => assert.equal(published, 1));
  assert.equal(
    view.getByLabelText("Chỉ số mới công tơ M-1, căn 601: 0,000 kWh")
      .textContent,
    "0,000",
  );
});

test("switching utility types reuses one period request and retains saved draft readings", async () => {
  const calls = [];
  const batches = ["ELECTRICITY", "WATER"].map((type, index) => ({
    batch: {
      id: index + 1,
      type,
      period: "2027-01",
      tariffId: 1,
      dueDate: "2027-01-28",
      status: "DRAFT",
    },
    tariff: { ...tariff, type },
    readings: [
      {
        id: index + 1,
        meterId: index + 1,
        apartmentId: 1,
        apartmentCode: "601",
        serial: type,
        previousValue: 0,
        currentValue: 0,
        usage: 0,
        amount: 0,
        warning: null,
      },
    ],
    total: 0,
    missingCount: 0,
    warnings: [],
    previewToken: "draft",
    canPublish: true,
  }));
  globalThis.fetch = async (path, options) => {
    calls.push(path);
    if (path.endsWith("/setup"))
      return reply({
        tariffs: [tariff],
        meters: [],
        internetPlans: [],
        internetSubscriptions: [],
      });
    if (path.includes("utility-batches?")) return reply(batches);
    if (path.endsWith("/1/readings"))
      return reply({
        ...batches[0],
        readings: [
          {
            ...batches[0].readings[0],
            currentValue: JSON.parse(options.body).readings[0].currentValue,
          },
        ],
      });
    throw new Error(`Unexpected ${path}`);
  };
  const view = render(
    createElement(
      StrictMode,
      {},
      createElement(UtilityBilling, {
        apartments,
        period: "2027-01",
        onPublished: async () => {},
      }),
    ),
  );
  fireEvent.change(
    await view.findByLabelText("Chỉ số mới công tơ ELECTRICITY, căn 601"),
    { target: { value: "5" } },
  );
  fireEvent.click(view.getByRole("button", { name: "Lưu nháp" }));
  await view.findByText(/Đã lưu nháp chỉ số/);
  fireEvent.click(view.getByRole("button", { name: "Tiền nước" }));
  await view.findByLabelText("Chỉ số mới công tơ WATER, căn 601");
  fireEvent.click(view.getByRole("button", { name: "Tiền điện" }));
  assert.equal(
    (await view.findByLabelText("Chỉ số mới công tơ ELECTRICITY, căn 601"))
      .value,
    "5,000",
  );
  assert.equal(calls.filter((path) => path.endsWith("/setup")).length, 1);
  assert.equal(
    calls.filter((path) => path.includes("utility-batches?")).length,
    1,
  );
});

test("internet changing the deadline invalidates preview and publication sends the latest confirmed inputs", async () => {
  const calls = [];
  let published = 0;
  globalThis.fetch = async (path, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, body });
    if (path.endsWith("/setup"))
      return reply({
        tariffs: [],
        meters: [],
        internetPlans: [
          {
            id: 1,
            name: "Cơ bản",
            provider: "FPT",
            termMonths: 1,
            monthlyPrice: 310000,
            active: true,
          },
        ],
        internetSubscriptions: [
          {
            id: 1,
            apartmentId: 1,
            planId: 1,
            planName: "Cơ bản",
            provider: "FPT",
            termMonths: 1,
            monthlyPrice: 310000,
            startDate: "2027-01-16",
            endDate: null,
          },
        ],
      });
    const dueDate =
      body?.dueDate ??
      new URL(path, "http://localhost").searchParams.get("dueDate");
    return reply({
      period: "2027-01",
      dueDate,
      rows: [
        {
          apartmentId: 1,
          apartmentCode: "601",
          planNames: "Cơ bản",
          providers: "FPT",
          cycles: 1,
          days: 30,
          amount: 310000,
          issuedAmount: 0,
          pendingAmount: 310000,
        },
      ],
      total: 310000,
      issuedTotal: 0,
      pendingTotal: 310000,
      previewToken: `preview-${dueDate}`,
      published: path.endsWith("internet-publish"),
    });
  };
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {
        published++;
      },
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getAllByRole("button", { name: "Xem trước kỳ cước" })[0].disabled,
      false,
    ),
  );
  fireEvent.click(
    view.getAllByRole("button", { name: "Xem trước kỳ cước" })[0],
  );
  await view.findByRole("button", { name: "Phát hành hóa đơn", exact: true });
  fireEvent.change(view.getByLabelText("Hạn thanh toán"), {
    target: { value: "2027-02-05" },
  });
  assert.equal(
    view.queryByRole("button", { name: "Phát hành hóa đơn", exact: true }),
    null,
  );
  fireEvent.click(
    view.getAllByRole("button", { name: "Xem trước kỳ cước" })[0],
  );
  fireEvent.click(
    await view.findByRole("button", { name: "Phát hành hóa đơn", exact: true }),
  );
  fireEvent.click(view.getByRole("button", { name: "Xác nhận phát hành" }));
  await waitFor(() => assert.equal(published, 1));
  assert.deepEqual(
    calls.find((call) => call.path.endsWith("internet-publish")).body,
    {
      period: "2027-01",
      dueDate: "2027-02-05",
      previewToken: "preview-2027-02-05",
    },
  );
});

const annualInternetSetup = {
  tariffs: [],
  meters: [],
  internetPlans: [
    {
      id: 1,
      name: "Tên mới trong danh mục",
      provider: "Viettel",
      termMonths: 1,
      monthlyPrice: 999000,
      description: "",
      active: true,
    },
  ],
  internetSubscriptions: [
    {
      id: 1,
      apartmentId: 1,
      planId: 1,
      planName: "Gói năm đã đăng ký",
      provider: "FPT",
      termMonths: 12,
      monthlyPrice: 200000,
      startDate: "2027-01-01",
      endDate: null,
    },
  ],
};

test("an annual subscription stays registered between cycles without a zero invoice or monthly collection", async () => {
  globalThis.fetch = async (path) =>
    path.endsWith("/setup")
      ? reply(annualInternetSetup)
      : reply({
          period: "2027-02",
          dueDate: "2027-02-28",
          rows: [],
          total: 0,
          issuedTotal: 0,
          pendingTotal: 0,
          previewToken: "empty",
          published: false,
        });
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-02",
      onPublished: async () => {},
    }),
  );
  const preview = await view.findAllByRole("button", {
    name: "Xem trước kỳ cước",
  });
  await waitFor(() => assert.equal(preview[0].disabled, false));
  fireEvent.click(preview[0]);
  await view.findByText("Không có chu kỳ đến hạn");
  assert.equal(
    view.queryByRole("button", { name: "Phát hành hóa đơn", exact: true }),
    null,
  );
  assert.equal(view.queryByText(/Chưa có căn hộ đăng ký/), null);
  assert.equal(view.queryByText("Cách tính cước"), null);
});

test("internet preview distinguishes old issued liability from new supplemental charges", async () => {
  globalThis.fetch = async (path) =>
    path.endsWith("/setup")
      ? reply(annualInternetSetup)
      : reply({
          period: "2027-01",
          dueDate: "2027-01-31",
          rows: [
            {
              apartmentId: 1,
              apartmentCode: "601",
              planNames: "Gói cũ, Gói mới",
              providers: "FPT, Viettel",
              cycles: 2,
              days: 390,
              amount: 2700000,
              issuedAmount: 2400000,
              pendingAmount: 300000,
            },
          ],
          total: 2700000,
          issuedTotal: 2400000,
          pendingTotal: 300000,
          previewToken: "supplement",
          published: false,
        });
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {},
    }),
  );
  const preview = await view.findAllByRole("button", {
    name: "Xem trước kỳ cước",
  });
  await waitFor(() => assert.equal(preview[0].disabled, false));
  fireEvent.click(preview[0]);
  const publish = await view.findByRole("button", {
    name: "Phát hành hóa đơn",
    exact: true,
  });
  assert.match(
    view.container.querySelector(".billing-action-bar").textContent,
    /1 hóa đơn mới · 300.000/,
  );
  assert.equal(
    view.getAllByRole("columnheader", { name: "Đã phát hành" }).length,
    1,
  );
  assert.equal(
    view.getAllByRole("columnheader", { name: "Chờ phát hành" }).length,
    1,
  );
  fireEvent.click(publish);
  assert.match(
    view.container.querySelector(".billing-publish-total").textContent,
    /300.000/,
  );
  assert.ok(view.getByText(/Chỉ phát hành phần cước chưa có hóa đơn/));
});

test("subscription settings show frozen annual terms and the full-cycle liability on termination", async () => {
  globalThis.fetch = async () => reply(annualInternetSetup);
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-02",
      onPublished: async () => {},
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Gói cước & đăng ký" }).disabled,
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Gói cước & đăng ký" }));
  assert.ok(view.getByText("Gói năm đã đăng ký"));
  assert.equal(view.queryByText("Tên mới trong danh mục"), null);
  assert.ok(view.getByText(/FPT · 12 tháng/));
  assert.ok(view.getByText(/2.400.000/));
  assert.equal(view.queryByText(/200.000.*tháng/), null);
  fireEvent.click(view.getByRole("button", { name: "Kết thúc", exact: true }));
  assert.match(
    view.getByText(/Chu kỳ đã bắt đầu vẫn thu đủ/).textContent,
    /2.400.000/,
  );
  assert.match(
    view.getByText(/Chu kỳ đã bắt đầu vẫn thu đủ/).textContent,
    /kể cả khi ngừng hoặc đổi gói/,
  );
});

test("internet settings paginate inside one compact frame and hide legacy plans and crossed-out descriptions", async () => {
  const homes = Array.from({ length: 12 }, (_, index) => ({
    id: index + 1,
    code: String(601 + index),
    ownerName: `Chủ hộ ${index + 1}`,
  }));
  const setup = {
    ...annualInternetSetup,
    internetSubscriptions: homes.map((home) => ({
      ...annualInternetSetup.internetSubscriptions[0],
      id: home.id,
      apartmentId: home.id,
    })),
    internetPlans: [
      {
        ...annualInternetSetup.internetPlans[0],
        description: "Dữ liệu minh họa đã bị gạch đỏ",
      },
      {
        id: 99,
        name: "BlueMoon Cơ bản",
        provider: "Chưa xác định",
        active: false,
        termMonths: 1,
        monthlyPrice: 220000,
        description: "Gói cũ",
      },
    ],
  };
  globalThis.fetch = async () => reply(setup);
  const view = render(
    createElement(InternetBilling, {
      apartments: homes,
      period: "2027-02",
      onPublished: async () => {},
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Gói cước & đăng ký" }).disabled,
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Gói cước & đăng ký" }));
  const dialog = view.getByRole("dialog", {
    name: "Gói internet và đăng ký sử dụng",
  });
  const content = within(dialog);
  assert.equal(content.getAllByRole("columnheader").length, 5);
  assert.equal(dialog.querySelectorAll("tbody tr").length, 5);
  fireEvent.click(content.getByRole("button", { name: "Trang sau" }));
  fireEvent.click(content.getByRole("button", { name: "Trang sau" }));
  assert.equal(dialog.querySelectorAll("tbody tr").length, 2);
  assert.ok(content.getByText("611"));
  assert.ok(content.getByText("612"));
  assert.equal(content.queryByText(/Mỗi căn chỉ sử dụng một gói/), null);
  fireEvent.click(
    content.getByRole("button", { name: "Gói cước", exact: true }),
  );
  assert.equal(content.queryByText("BlueMoon Cơ bản"), null);
  assert.equal(content.queryByText("Dữ liệu minh họa đã bị gạch đỏ"), null);
  assert.equal(content.queryByText(/Mỗi đăng ký giữ nguyên giá/), null);
  assert.ok(content.getByText("Tên mới trong danh mục"));
  fireEvent.change(content.getByLabelText("Tìm gói cước internet"), {
    target: { value: "Không có gói này" },
  });
  assert.equal(content.queryByText("Tên mới trong danh mục"), null);
});

test("plan creation submits the exact whole-package price without a monthly average", async () => {
  const calls = [];
  globalThis.fetch = async (path, options) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, body });
    return reply(
      path.endsWith("/setup") ? annualInternetSetup : { id: 2, ...body },
    );
  };
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-02",
      onPublished: async () => {},
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Gói cước & đăng ký" }).disabled,
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Gói cước & đăng ký" }));
  fireEvent.click(view.getByRole("button", { name: "Gói cước", exact: true }));
  fireEvent.click(
    view.getByRole("button", { name: "Thêm gói cước", exact: true }),
  );
  fireEvent.change(view.getByLabelText("Tên gói cước"), {
    target: { value: "Gói ba tháng" },
  });
  fireEvent.focus(view.getByRole("combobox", { name: "Nhà cung cấp" }));
  fireEvent.click(view.getByRole("option", { name: "VNPT", exact: true }));
  fireEvent.focus(view.getByRole("combobox", { name: "Thời hạn chu kỳ" }));
  fireEvent.click(view.getByRole("option", { name: "3 tháng", exact: true }));
  fireEvent.change(view.getByLabelText("Giá trọn gói (đ)"), {
    target: { value: "1000000" },
  });
  assert.equal(
    view.queryByText(/Bình quân|Cước thu mỗi|1 tháng quy ước/),
    null,
  );
  fireEvent.click(view.getByRole("button", { name: "Lưu gói cước" }));
  await waitFor(() =>
    assert.ok(
      calls.find((call) => call.path === "/api/billing/internet-plans"),
    ),
  );
  assert.deepEqual(
    calls.find((call) => call.path === "/api/billing/internet-plans").body,
    {
      name: "Gói ba tháng",
      provider: "VNPT",
      termMonths: 3,
      cyclePrice: 1000000,
      description: "",
      active: true,
    },
  );
});

test("invoice details use frozen calculation snapshots and malformed legacy details remain viewable", () => {
  assert.deepEqual(billingSections(""), []);
  assert.deepEqual(billingSections("{broken"), []);
  assert.deepEqual(billingSections("null"), []);
  const snapshot = JSON.stringify({
    kind: "METERED",
    type: "ELECTRICITY",
    usage: 70,
    net: 90000,
    vat: 9000,
    other: 4500,
    total: 103500,
    tariff: {
      name: "Giá tại ngày chốt",
      tiers: [
        { upperLimit: 50, unitPrice: 1000 },
        { upperLimit: null, unitPrice: 2000 },
      ],
      vatPercent: 10,
      otherFeePercent: 5,
    },
    readings: [
      { serial: "E-601", previousValue: 100, currentValue: 170, usage: 70 },
    ],
  });
  const sections = billingSections(snapshot);
  assert.equal(sections.length, 2);
  assert.match(sections[0].rows[0].value, /100 → 170/);
  assert.match(sections[1].title, /Giá tại ngày chốt/);
  assert.match(sections[1].rows[0].value, /50 kWh/);
  assert.match(sections[1].rows[1].value, /20 kWh/);
  assert.match(sections[1].rows.at(-1).value, /103.500/);
});

test("printed Internet breakdown escapes snapshot text", () => {
  let html = "";
  const originalOpen = window.open;
  window.open = () => ({
    opener: null,
    document: {
      write: (value) => {
        html = value;
      },
      close() {},
    },
    focus() {},
  });
  try {
    const snapshot = JSON.stringify({
      kind: "SUBSCRIPTION",
      total: 160000,
      segments: [
        {
          planName: '<img src=x onerror="alert(1)">',
          monthlyPrice: 310000,
          startDate: "2027-01-16",
          endDate: "2027-02-01",
          days: 16,
          amount: 160000,
        },
      ],
    });
    printNotice(
      {
        id: 1,
        apartmentId: 1,
        feeId: 1,
        amount: 160000,
        paidAmount: 0,
        billingDetails: snapshot,
      },
      {
        apartments,
        fees: [
          {
            id: 1,
            name: "Internet",
            mandatory: true,
            calculation: "SUBSCRIPTION",
            period: "2027-01",
            dueDate: "2027-01-28",
            description: "",
          },
        ],
      },
    );
    assert.match(html, /Cước internet đã chốt/);
    assert.match(html, /16 ngày/);
    assert.ok(html.includes("&lt;img"));
    assert.ok(!html.includes("<img"));
  } finally {
    window.open = originalOpen;
  }
});

test("prepaid Internet invoice details retain provider, full 360-day cycle and frozen annual price", () => {
  const details = billingSections(
    JSON.stringify({
      kind: "SUBSCRIPTION",
      billingMode: "PREPAID_CYCLE",
      total: 2400000,
      segments: [
        {
          subscriptionId: 7,
          planId: 2,
          planName: "Gói năm",
          provider: "FPT",
          termMonths: 12,
          monthlyPrice: 200000,
          days: 360,
          amount: 2400000,
          startDate: "2027-01-01",
          endDate: "2027-12-27",
        },
      ],
    }),
  );
  assert.equal(details[0].title, "Cước internet thu hộ đã chốt");
  assert.match(details[0].rows[0].label, /FPT · Gói năm · 12 tháng/);
  assert.doesNotMatch(details[0].rows[0].label, /tháng · 200.000/);
  assert.match(details[0].rows[0].value, /360 ngày · 2.400.000/);
  assert.match(details[0].rows[0].value, /27\/12\/2027/);
  assert.match(details[1].rows[0].value, /2.400.000/);
});

test("electricity and water readings use one locale and preserve decimal values on save", async () => {
  const calls = [];
  const batches = ["ELECTRICITY", "WATER"].map((type, index) => ({
    batch: {
      id: index + 1,
      type,
      period: "2027-01",
      tariffId: 1,
      dueDate: "2027-01-28",
      status: index ? "PUBLISHED" : "DRAFT",
    },
    tariff: { ...tariff, type },
    readings: [
      {
        meterId: index + 1,
        apartmentId: 1,
        apartmentCode: "601",
        serial: type,
        previousValue: 1575.125,
        currentValue: 1628.161,
        usage: 53.036,
        amount: 100000,
        warning: null,
      },
    ],
    total: 100000,
    missingCount: 0,
    warnings: [],
    previewToken: "x",
    canPublish: true,
  }));
  globalThis.fetch = async (path, options) => {
    if (path.endsWith("/setup"))
      return reply({
        tariffs: [tariff],
        meters: [],
        internetPlans: [],
        internetSubscriptions: [],
      });
    if (path.includes("utility-batches?")) return reply(batches);
    if (path.endsWith("/readings")) {
      const body = JSON.parse(options.body);
      calls.push(body);
      return reply({
        ...batches[0],
        readings: [
          {
            ...batches[0].readings[0],
            currentValue: body.readings[0].currentValue,
          },
        ],
      });
    }
    throw new Error(path);
  };
  const view = render(
    createElement(UtilityBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {},
    }),
  );
  const input = await view.findByLabelText(
    "Chỉ số mới công tơ ELECTRICITY, căn 601",
  );
  assert.equal(input.value, "1.628,161");
  assert.ok(view.getByText("1.575,125"));
  assert.ok(view.getByText("53,036"));
  fireEvent.change(input, { target: { value: "1.630,375" } });
  fireEvent.blur(input);
  assert.ok(view.getByText("55,250"));
  fireEvent.click(view.getByRole("button", { name: "Lưu nháp" }));
  await view.findByText(/Đã lưu nháp/);
  assert.equal(calls[0].readings[0].currentValue, 1630.375);
  fireEvent.change(
    view.getByLabelText("Chỉ số mới công tơ ELECTRICITY, căn 601"),
    { target: { value: "1630.37" } },
  );
  fireEvent.click(view.getByRole("button", { name: "Lưu nháp" }));
  await view.findByText(/Kiểm tra lại chỉ số mới/);
  assert.equal(calls.length, 1);
  fireEvent.change(
    view.getByLabelText("Chỉ số mới công tơ ELECTRICITY, căn 601"),
    { target: { value: "1.630,375" } },
  );
  fireEvent.click(view.getByRole("button", { name: "Tiền nước" }));
  const published = await view.findByLabelText(
    "Chỉ số mới công tơ WATER, căn 601: 1.628,161 m³",
  );
  assert.equal(published.tagName, "SPAN");
  assert.equal(published.textContent, "1.628,161");
  assert.equal(view.queryByRole("textbox", { name: /Chỉ số mới/ }), null);
});

test("utility settings paginate lists and open compact creation forms separately", async () => {
  const calls = [];
  const setup = {
    tariffs: [tariff],
    meters: Array.from({ length: 12 }, (_, index) => ({
      id: index + 1,
      apartmentId: 1,
      type: "ELECTRICITY",
      serial: `M-${String(index + 1).padStart(2, "0")}`,
      initialReading: 1234.125,
      installedOn: "2027-01-01",
      retiredOn: null,
    })),
    internetPlans: [],
    internetSubscriptions: [],
  };
  globalThis.fetch = async (path, options) => {
    if (path.endsWith("/setup")) return reply(setup);
    if (path.includes("utility-batches?")) return reply([]);
    if (options.method === "POST") {
      calls.push({ path, body: JSON.parse(options.body) });
      return reply({ id: 99 });
    }
    throw new Error(path);
  };
  const view = render(
    createElement(UtilityBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {},
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Biểu giá & công tơ" }).disabled,
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Biểu giá & công tơ" }));
  const settings = within(
    view.getByRole("dialog", { name: "Thiết lập tiền điện" }),
  );
  assert.equal(settings.queryByLabelText("Tên biểu giá"), null);
  fireEvent.click(settings.getByRole("button", { name: "Thêm biểu giá" }));
  const editor = within(
    view.getByRole("dialog", { name: "Thêm biểu giá tiền điện" }),
  );
  fireEvent.change(editor.getByLabelText("Tên biểu giá"), {
    target: { value: "Giá thử" },
  });
  fireEvent.click(editor.getByRole("button", { name: "Thêm bậc giá" }));
  fireEvent.change(editor.getByLabelText("Đơn giá bậc 2"), {
    target: { value: "3000" },
  });
  fireEvent.click(editor.getByRole("button", { name: "Bậc 1", exact: true }));
  fireEvent.change(editor.getByLabelText("Giới hạn bậc 1 (kWh)"), {
    target: { value: "50,125" },
  });
  fireEvent.change(editor.getByLabelText("Đơn giá bậc 1"), {
    target: { value: "2000" },
  });
  fireEvent.click(editor.getByRole("button", { name: "Lưu biểu giá mới" }));
  await waitFor(() => assert.equal(calls.length, 1));
  assert.deepEqual(calls[0].body.tiers, [
    { upperLimit: 50.125, unitPrice: 2000 },
    { upperLimit: null, unitPrice: 3000 },
  ]);
  await waitFor(() =>
    assert.equal(
      view.queryByRole("dialog", { name: "Thêm biểu giá tiền điện" }),
      null,
    ),
  );
  fireEvent.click(settings.getByRole("button", { name: "Công tơ (12)" }));
  assert.ok(settings.getAllByText(/Chỉ số gốc: 1.234,125/).length);
  assert.equal(settings.getAllByRole("row").length, 5);
  fireEvent.click(settings.getByRole("button", { name: "Trang sau" }));
  assert.ok(settings.getByText("M-05"));
  fireEvent.click(
    settings.getByRole("button", { name: "Đăng ký công tơ", exact: true }),
  );
  const meter = within(
    view.getByRole("dialog", { name: "Đăng ký công tơ điện" }),
  );
  fireEvent.change(meter.getByLabelText("Mã / số công tơ"), {
    target: { value: "NEW" },
  });
  fireEvent.change(meter.getByLabelText("Chỉ số khi lắp (kWh)"), {
    target: { value: "1.234,567" },
  });
  fireEvent.click(
    meter.getByRole("button", { name: "Đăng ký công tơ", exact: true }),
  );
  await waitFor(() => assert.equal(calls.length, 2));
  assert.equal(calls[1].body.initialReading, 1234.567);
});

test("registration shows one total fee and editing preserves an exact non-divisible package price", async () => {
  const calls = [];
  const plan = {
    id: 1,
    name: "Giga · 3 tháng",
    provider: "FPT",
    termMonths: 3,
    monthlyPrice: null,
    cyclePrice: 1000000,
    description: "Old description preserved",
    active: true,
  };
  const setup = {
    tariffs: [],
    meters: [],
    internetPlans: [plan],
    internetSubscriptions: [],
  };
  globalThis.fetch = async (path, options) => {
    if (path.endsWith("/setup")) return reply(setup);
    calls.push({ path, body: JSON.parse(options.body) });
    return reply({ id: 1 });
  };
  const view = render(
    createElement(InternetBilling, {
      apartments,
      period: "2027-01",
      onPublished: async () => {},
    }),
  );
  await waitFor(() =>
    assert.equal(
      view.getByRole("button", { name: "Gói cước & đăng ký" }).disabled,
      false,
    ),
  );
  fireEvent.click(view.getByRole("button", { name: "Gói cước & đăng ký" }));
  fireEvent.click(
    view.getByRole("button", { name: "Đăng ký gói", exact: true }),
  );
  const registration = within(
    view.getByRole("dialog", { name: "Đăng ký internet cho căn hộ" }),
  );
  assert.ok(registration.getByText("Số tiền phải đóng"));
  assert.match(registration.getByText(/1.000.000/).textContent, /1.000.000/);
  assert.equal(registration.getAllByText(/1.000.000/).length, 1);
  assert.equal(
    registration.queryByText(/Bình quân|30 ngày|trọn chu kỳ|1 tháng =/),
    null,
  );
  assert.equal(
    registration.getByRole("combobox", { name: "Gói cước" }).value,
    "FPT · Giga · 3 tháng",
  );
  fireEvent.click(registration.getByRole("button", { name: "Hủy" }));
  fireEvent.click(view.getByRole("button", { name: "Gói cước", exact: true }));
  fireEvent.click(view.getByRole("button", { name: "Sửa gói Giga · 3 tháng" }));
  const editor = within(
    view.getByRole("dialog", { name: "Chỉnh sửa gói internet" }),
  );
  assert.equal(editor.getByLabelText("Giá trọn gói (đ)").value, "1000000");
  assert.equal(editor.queryByLabelText("Bình quân mỗi tháng (đ)"), null);
  fireEvent.click(editor.getByRole("button", { name: "Lưu gói cước" }));
  await waitFor(() => assert.equal(calls.length, 1));
  assert.equal(calls[0].body.cyclePrice, 1000000);
  assert.equal(calls[0].body.description, "Old description preserved");
  assert.equal(Object.hasOwn(calls[0].body, "monthlyPrice"), false);
  const details = billingSections(
    JSON.stringify({
      kind: "SUBSCRIPTION",
      billingMode: "PREPAID_CYCLE",
      total: 1000000,
      segments: [
        {
          ...plan,
          planName: plan.name,
          amount: 1000000,
          days: 90,
          startDate: "2027-01-01",
          endDate: "2027-04-01",
        },
      ],
    }),
  );
  assert.equal(details[0].rows.length, 1);
  assert.match(details[0].rows[0].value, /1.000.000/);
});
