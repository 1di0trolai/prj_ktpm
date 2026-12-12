/* Kiểm tra điều hướng, phiên đăng nhập và khả năng truy cập các trang quản lý. */
import { register } from "node:module";
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

// App imports its styles; jsdom exercises routing and controls without a CSS renderer.
register(
  `data:text/javascript,${encodeURIComponent(`
  export async function load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "", shortCircuit: true };
    return nextLoad(url, context);
  }
`)}`,
);
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/#overview",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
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
const { createElement } = await import("react");
const { render, fireEvent, cleanup, waitFor, within, act } =
  await import("@testing-library/react");
const { default: App } = await import("../src/App.tsx");
const { API_REQUEST_TIMEOUT_MS } = await import("../src/api.ts");
const originalFetch = globalThis.fetch;
const data = {
  user: { id: 1, fullName: "Quản lý", username: "manager", role: "ADMIN" },
  apartments: [],
  residents: [],
  residencyEvents: [],
  vehicles: [],
  fees: [],
  invoices: [],
  payments: [],
};
beforeEach((context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-12-05T12:00:00+07:00"),
  });
  window.history.replaceState(null, "", "#overview");
  sessionStorage.setItem("bluemoon.session", "test-session");
  globalThis.fetch = async () =>
    new Response(JSON.stringify(data), { status: 200 });
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  globalThis.fetch = originalFetch;
});
function chooseMay(view) {
  fireEvent.click(view.getByRole("button", { name: "Kỳ báo cáo" }));
  fireEvent.click(
    within(
      view.getByRole("dialog", { name: "Chọn kỳ · Kỳ báo cáo" }),
    ).getByRole("button", { name: "Kỳ 5", exact: true }),
  );
  assert.match(
    view.getByRole("button", { name: "Kỳ báo cáo" }).textContent,
    /Kỳ 5\/2026/,
  );
}
function currentMonth(view) {
  assert.match(
    view.getByRole("button", { name: "Kỳ báo cáo" }).textContent,
    /Kỳ 12\/2026/,
  );
}

async function signIn(view) {
  const username = view.getByLabelText("Tên đăng nhập");
  const password = view.getByLabelText("Mật khẩu", { exact: true });
  act(() => username.focus());
  fireEvent.change(username, { target: { value: "manager" } });
  act(() => password.focus());
  fireEvent.change(password, { target: { value: "password-123" } });
  await act(async () => fireEvent.submit(view.container.querySelector("form")));
}

function assertBlankLogin(view) {
  assert.ok(view.getByRole("heading", { level: 1, name: "Đăng nhập" }));
  assert.equal(view.getByLabelText("Tên đăng nhập").value, "");
  assert.equal(view.getByLabelText("Mật khẩu", { exact: true }).value, "");
  assert.equal(window.location.hash, "");
  assert.equal(window.location.search, "");
  assert.equal(sessionStorage.getItem("bluemoon.session"), null);
}

test("a stalled bootstrap stops loading and the user can retry successfully", async (context) => {
  context.mock.timers.reset();
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  globalThis.fetch = (url, options) => {
    signal = options.signal;
    return new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    });
  };
  const view = render(createElement(App));
  assert.ok(view.getByText("Đang tải không gian làm việc…"));
  await act(async () => context.mock.timers.tick(API_REQUEST_TIMEOUT_MS));
  assert.equal(signal.aborted, true);
  assert.ok(view.getByText("Chưa tải được dữ liệu"));
  assert.match(view.container.textContent, /Máy chủ phản hồi quá lâu/);
  assert.equal(view.queryByText("Đang tải không gian làm việc…"), null);
  assert.equal(sessionStorage.getItem("bluemoon.session"), "test-session");
  globalThis.fetch = async () => new Response(JSON.stringify(data));
  await act(async () =>
    fireEvent.click(view.getByRole("button", { name: "Thử lại" })),
  );
  assert.ok(view.getByRole("region", { name: "Hiện trạng tòa nhà hiện tại" }));
});

test("sidebar navigation and browser back reset a previously selected reporting month", async () => {
  const view = render(createElement(App));
  await waitFor(() =>
    assert.ok(
      view.getByRole("region", { name: "Hiện trạng tòa nhà hiện tại" }),
    ),
  );
  const nav = within(
    view.getByRole("navigation", { name: "Điều hướng chính" }),
  );
  chooseMay(view);
  fireEvent.click(nav.getByRole("button", { name: "Thu phí", exact: true }));
  currentMonth(view);
  chooseMay(view);
  fireEvent.click(nav.getByRole("button", { name: "Tổng quan", exact: true }));
  currentMonth(view);
  chooseMay(view);
  window.history.back();
  await waitFor(() =>
    assert.ok(view.getByRole("heading", { level: 1, name: "Thu phí" })),
  );
  currentMonth(view);
});

test("hash routes including the old report link reset to the current month", async () => {
  const view = render(createElement(App));
  await waitFor(() =>
    assert.ok(
      view.getByRole("region", { name: "Hiện trạng tòa nhà hiện tại" }),
    ),
  );
  chooseMay(view);
  window.location.hash = "#payments";
  await waitFor(() =>
    assert.ok(view.getByRole("heading", { level: 1, name: "Thu phí" })),
  );
  currentMonth(view);
  chooseMay(view);
  window.location.hash = "#reports";
  await waitFor(() =>
    assert.ok(
      view.getByRole("region", { name: "Hiện trạng tòa nhà hiện tại" }),
    ),
  );
  assert.equal(window.location.hash, "#overview");
  currentMonth(view);
});

test("donations live below bills on the collection page and old donation links reach that same page", async () => {
  window.history.replaceState(null, "", "#donations");
  const fixture = {
    ...data,
    apartments: [{ id: 1, code: "601", ownerName: "Nguyễn Minh Anh" }],
    campaigns: [{ id: 1, name: "Quỹ Tết", description: "", active: true }],
    donations: [
      {
        id: 1,
        campaignId: 1,
        apartmentId: 1,
        amount: 150000,
        paidAt: "2026-12-03T10:00:00Z",
      },
    ],
  };
  globalThis.fetch = async (url) =>
    new Response(
      JSON.stringify(String(url).includes("household-invoices") ? [] : fixture),
      { status: 200 },
    );
  const view = render(createElement(App));
  const donations = await view.findByRole("region", {
    name: "Quyên góp tự nguyện",
  });
  assert.equal(window.location.hash, "#payments");
  assert.ok(view.getByRole("heading", { level: 1, name: "Thu phí" }));
  assert.equal(
    within(
      view.getByRole("navigation", { name: "Điều hướng chính" }),
    ).queryByRole("button", { name: "Quyên góp", exact: true }),
    null,
  );
  assert.ok(within(donations).getByRole("region", { name: "Quỹ Tết" }));
  assert.match(donations.textContent, /150\.000/);
  assert.ok(
    document
      .querySelector(".collections-card")
      .compareDocumentPosition(donations) & 4,
  );
});

test("logout immediately clears the route, editors and filters before a fresh login", async () => {
  window.history.replaceState(null, "", "/?previous=task#fees");
  let finishLogout;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/logout")
      return new Promise((resolve) => (finishLogout = resolve));
    return new Response(
      JSON.stringify(
        url === "/api/auth/login" ? { token: "new-session" } : data,
      ),
    );
  };
  const view = render(createElement(App));
  await view.findByPlaceholderText("Tìm khoản thu, kỳ áp dụng, mô tả…");
  fireEvent.change(
    view.getByPlaceholderText("Tìm khoản thu, kỳ áp dụng, mô tả…"),
    {
      target: { value: "previous task" },
    },
  );
  fireEvent.change(view.getByRole("combobox", { name: "Lọc nhóm khoản thu" }), {
    target: { value: "SERVICE" },
  });
  fireEvent.click(
    view.getByRole("button", { name: "Tạo khoản thu", exact: true }),
  );
  assert.ok(view.getByRole("dialog", { name: "Tạo khoản thu" }));
  fireEvent.click(view.getByRole("button", { name: "Đăng xuất", exact: true }));
  assertBlankLogin(view);
  assert.equal(view.queryByRole("dialog"), null);
  assert.ok(finishLogout);

  // A prior private route reached through Back must still show a clean login URL.
  window.history.replaceState(null, "", "/?previous=task#fees");
  act(() => window.dispatchEvent(new window.PopStateEvent("popstate")));
  assertBlankLogin(view);

  await signIn(view);
  await view.findByRole("region", { name: "Hiện trạng tòa nhà hiện tại" });
  assert.equal(window.location.hash, "#overview");
  currentMonth(view);
  assert.equal(view.queryByRole("dialog"), null);

  await act(async () => finishLogout(new Response("{}", { status: 401 })));
  assert.equal(sessionStorage.getItem("bluemoon.session"), "new-session");
  fireEvent.click(
    within(
      view.getByRole("navigation", { name: "Điều hướng chính" }),
    ).getByRole("button", { name: "Khoản thu", exact: true }),
  );
  assert.equal(
    view.getByPlaceholderText("Tìm khoản thu, kỳ áp dụng, mô tả…").value,
    "",
  );
  assert.equal(
    view.getByRole("combobox", { name: "Lọc nhóm khoản thu" }).value,
    "all",
  );
  assert.equal(view.queryByRole("dialog"), null);
});

test("a signed-out private deep link is removed, including later hash navigation", async () => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/?previous=task#fees");
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response(JSON.stringify(data));
  };
  const view = render(createElement(App));
  assertBlankLogin(view);
  assert.equal(requests, 0);
  await act(async () => {
    window.location.hash = "#payments";
  });
  await waitFor(() => assert.equal(window.location.hash, ""));
  assertBlankLogin(view);
});

test("session expiry clears an open task and the next login starts at overview", async () => {
  window.history.replaceState(null, "", "#fees");
  globalThis.fetch = async (url) =>
    new Response(
      JSON.stringify(
        url === "/api/auth/login" ? { token: "new-session" } : data,
      ),
    );
  const view = render(createElement(App));
  await view.findByPlaceholderText("Tìm khoản thu, kỳ áp dụng, mô tả…");
  fireEvent.click(
    view.getByRole("button", { name: "Tạo khoản thu", exact: true }),
  );
  act(() => window.dispatchEvent(new Event("bluemoon:session-expired")));
  assertBlankLogin(view);
  assert.equal(view.queryByRole("dialog"), null);
  assert.ok(
    view.getByText("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."),
  );
  await signIn(view);
  await view.findByRole("region", { name: "Hiện trạng tòa nhà hiện tại" });
  assert.equal(window.location.hash, "#overview");
  assert.equal(view.queryByRole("dialog"), null);
});

test("an old bootstrap cannot replace the next session's data", async () => {
  let finishOldBootstrap;
  globalThis.fetch = async (url, options) => {
    if (
      url === "/api/bootstrap" &&
      options.headers.Authorization === "Bearer test-session"
    )
      return new Promise((resolve) => (finishOldBootstrap = resolve));
    if (url === "/api/auth/login")
      return new Response(JSON.stringify({ token: "new-session" }));
    return new Response(
      JSON.stringify({
        ...data,
        user: { ...data.user, fullName: "Current manager" },
      }),
    );
  };
  const view = render(createElement(App));
  assert.ok(view.getByText("Đang tải không gian làm việc…"));
  fireEvent.click(view.getByRole("button", { name: "Đăng xuất", exact: true }));
  assertBlankLogin(view);
  await signIn(view);
  await view.findByRole("region", { name: "Hiện trạng tòa nhà hiện tại" });
  assert.ok(view.getByText("Current manager"));
  await act(async () => {
    finishOldBootstrap(
      new Response(
        JSON.stringify({
          ...data,
          user: { ...data.user, fullName: "Previous manager" },
        }),
      ),
    );
  });
  assert.ok(view.getByText("Current manager"));
  assert.equal(view.queryByText("Previous manager"), null);
  assert.equal(sessionStorage.getItem("bluemoon.session"), "new-session");
  assert.equal(window.location.hash, "#overview");
});

test("a pending save from the old workspace cannot close a new editor or show a notice", async () => {
  window.history.replaceState(null, "", "#fees");
  let finishSave;
  let bootstraps = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/fees")
      return new Promise((resolve) => (finishSave = resolve));
    if (url === "/api/bootstrap") bootstraps++;
    return new Response(
      JSON.stringify(
        url === "/api/auth/login" ? { token: "new-session" } : data,
      ),
    );
  };
  const view = render(createElement(App));
  await view.findByPlaceholderText("Tìm khoản thu, kỳ áp dụng, mô tả…");
  fireEvent.click(
    view.getByRole("button", { name: "Tạo khoản thu", exact: true }),
  );
  const oldEditor = view.getByRole("dialog", { name: "Tạo khoản thu" });
  fireEvent.submit(oldEditor.querySelector("form"));
  assert.ok(finishSave);
  fireEvent.click(view.getByRole("button", { name: "Đăng xuất", exact: true }));
  await signIn(view);
  await view.findByRole("region", { name: "Hiện trạng tòa nhà hiện tại" });
  fireEvent.click(
    within(
      view.getByRole("navigation", { name: "Điều hướng chính" }),
    ).getByRole("button", { name: "Khoản thu", exact: true }),
  );
  fireEvent.click(
    view.getByRole("button", { name: "Tạo khoản thu", exact: true }),
  );
  const newEditor = view.getByRole("dialog", { name: "Tạo khoản thu" });
  const previousBootstraps = bootstraps;
  await act(async () => finishSave(new Response("{}")));
  assert.equal(view.getByRole("dialog", { name: "Tạo khoản thu" }), newEditor);
  assert.equal(view.queryByText("Đã lưu thông tin thành công."), null);
  assert.equal(bootstraps, previousBootstraps);
});
