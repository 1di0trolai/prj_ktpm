/* Kiểm tra hiển thị, tương tác và cập nhật dữ liệu biểu đồ tiền thực nhận. */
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
const observers = [];
globalThis.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback;
    observers.push(this);
  }
  observe(element) {
    this.element = element;
  }
  disconnect() {
    this.disconnected = true;
  }
  resize(width, height) {
    this.callback([{ target: this.element, contentRect: { width, height } }]);
  }
};

const { createElement, act } = await import("react");
const { render, fireEvent, cleanup, within } =
  await import("@testing-library/react");
const { CashChart } = await import("../src/components/CashChart.tsx");
const { money } = await import("../src/lib/format.ts");

afterEach(() => {
  cleanup();
  observers.length = 0;
});

const payments = [
  { id: 1, amount: 50000, paidAt: "2026-07-12T12:00:00+07:00" },
  { id: 2, amount: 20000, paidAt: "2027-01-26T12:00:00+07:00" },
  { id: 3, amount: 310000, paidAt: "2027-01-31T12:00:00+07:00" },
  { id: 4, amount: 10000, paidAt: "2027-02-01T12:00:00+07:00" },
  // Future cash must not appear in the current report or its drill-downs.
  { id: 5, amount: 9000000, paidAt: "2027-03-01T12:00:00+07:00" },
];
const props = { payments, period: "2027-01", today: "2027-02-15" };

const point = (view, name) => view.getByRole("button", { name });
const plot = (view) =>
  view.getByRole("group", { name: "Vùng biểu đồ tiền thực nhận" });
function wheel(
  view,
  deltaY,
  { ctrlKey = true, clientX = 790, deltaMode = 0 } = {},
) {
  const target = plot(view);
  target.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 800,
    height: 400,
    right: 800,
    bottom: 400,
  });
  const event = new dom.window.WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ctrlKey,
    clientX,
    deltaY,
    deltaMode,
  });
  fireEvent(target, event);
  return event;
}

test("Ctrl wheel changes the time window continuously and cancels browser zoom only inside the chart", () => {
  const view = render(createElement(CashChart, props));
  const target = plot(view);
  const initial = target.getAttribute("data-range-start");
  const originalLine = view.container
    .querySelector("polyline")
    .getAttribute("points");
  assert.equal(view.queryByRole("button", { name: "Phóng to biểu đồ" }), null);
  assert.equal(view.queryByRole("button", { name: "Thu nhỏ biểu đồ" }), null);
  assert.equal(wheel(view, -100, { ctrlKey: false }).defaultPrevented, false);
  assert.equal(target.getAttribute("data-range-start"), initial);
  const event = wheel(view, -40, { clientX: 400 });
  assert.equal(event.defaultPrevented, true);
  assert.equal(target.getAttribute("data-scale"), "MONTH");
  assert.notEqual(target.getAttribute("data-range-start"), initial);
  assert.notEqual(
    view.container.querySelector("polyline").getAttribute("points"),
    originalLine,
  );
  view.unmount();
  const detached = new dom.window.WheelEvent("wheel", {
    cancelable: true,
    ctrlKey: true,
    deltaY: -100,
  });
  target.dispatchEvent(detached);
  assert.equal(detached.defaultPrevented, false);
});

test("Ctrl wheel reaches year and five-day levels within the service dates", () => {
  const view = render(createElement(CashChart, props));
  wheel(view, 10000);
  assert.equal(plot(view).getAttribute("data-scale"), "YEAR");
  assert.equal(plot(view).getAttribute("data-range-start"), "2026-07-01");
  assert.equal(plot(view).getAttribute("data-range-end"), "2027-02-28");
  assert.equal(
    point(view, /^Năm 2027:/).getAttribute("aria-label"),
    `Năm 2027: ${money(340000)}. Xem chi tiết`,
  );
  assert.equal(view.queryByRole("button", { name: /^Năm 2028:/ }), null);
  wheel(view, -10000);
  assert.equal(plot(view).getAttribute("data-scale"), "DAY");
  assert.equal(plot(view).getAttribute("data-range-end"), "2027-02-28");
  assert.equal(wheel(view, -10000).defaultPrevented, true);
  assert.ok(view.getAllByRole("img").length >= 6);
});

test("year and month points support click and keyboard drill-down", () => {
  const view = render(createElement(CashChart, props));
  wheel(view, 10000);
  fireEvent.click(point(view, /^Năm 2027:/));
  assert.equal(plot(view).getAttribute("data-scale"), "MONTH");
  fireEvent.keyDown(point(view, /^Kỳ 1\/2027:/), { key: "Enter" });
  assert.equal(plot(view).getAttribute("data-scale"), "DAY");
  assert.equal(plot(view).getAttribute("data-range-start"), "2027-01-01");
  assert.equal(plot(view).getAttribute("data-range-end"), "2027-01-31");
  assert.equal(view.getAllByRole("img").length, 6);
});

test("changing the reporting period resets the zoom and selected calendar range", () => {
  const view = render(createElement(CashChart, props));
  fireEvent.click(point(view, /^Kỳ 1\/2027:/));
  assert.equal(plot(view).getAttribute("data-scale"), "DAY");
  view.rerender(createElement(CashChart, { ...props, period: "2026-08" }));
  assert.equal(plot(view).getAttribute("data-scale"), "MONTH");
  assert.equal(plot(view).getAttribute("data-range-start"), "2026-07-01");
  assert.equal(plot(view).getAttribute("data-range-end"), "2026-08-31");
  assert.equal(view.queryByRole("button", { name: /^Kỳ 1\/2027:/ }), null);
});

test("the last five-day bucket includes days 26 through 31 and reveals the combined cash", () => {
  const view = render(createElement(CashChart, props));
  fireEvent.click(point(view, /^Kỳ 1\/2027:/));
  const last = view.getByRole("img", { name: /^Ngày 26–31, kỳ 1\/2027:/ });
  assert.equal(
    last.getAttribute("aria-label"),
    `Ngày 26–31, kỳ 1/2027: ${money(330000)}`,
  );
  fireEvent.mouseEnter(last);
  const tooltip = within(view.getByRole("status"));
  assert.ok(tooltip.getByText(money(330000).replaceAll("\u00a0", " ")));
  fireEvent.mouseLeave(last);
  assert.equal(view.queryByRole("status"), null);
});

test("keyboard Ctrl plus and minus provide the same zoom without consuming ordinary keys", () => {
  const view = render(createElement(CashChart, props));
  const target = plot(view);
  const initial = target.getAttribute("data-range-start");
  fireEvent.keyDown(target, { key: "+" });
  assert.equal(target.getAttribute("data-range-start"), initial);
  for (let i = 0; i < 6; i++)
    fireEvent.keyDown(target, { key: "+", ctrlKey: true });
  assert.equal(target.getAttribute("data-scale"), "DAY");
  for (let i = 0; i < 10; i++)
    fireEvent.keyDown(target, { key: "-", ctrlKey: true });
  assert.equal(target.getAttribute("data-scale"), "YEAR");
});

test("the SVG fills its remaining frame and keeps the selected cash period when resized", () => {
  const view = render(createElement(CashChart, props));
  const observer = observers.at(-1);
  fireEvent.click(point(view, /^Kỳ 1\/2027:/));
  for (const [width, height] of [
    [980, 480],
    [360, 230],
    [220, 210],
  ]) {
    act(() => observer.resize(width, height));
    const [vertical, horizontal] = view.container.querySelectorAll(
      "line.cash-chart-axis",
    );
    const plotHeight =
      Number(vertical.getAttribute("y2")) - Number(vertical.getAttribute("y1"));
    const plotWidth =
      Number(horizontal.getAttribute("x2")) -
      Number(horizontal.getAttribute("x1"));
    assert.equal(plotHeight, height - 22 - 36);
    assert.equal(plotWidth, width - (width < 420 ? 66 : 78) - 24);
    const dots = view.container.querySelectorAll(".cash-chart-dot");
    assert.equal(dots[0].getAttribute("cx"), vertical.getAttribute("x1"));
    assert.equal(
      dots[dots.length - 1].getAttribute("cx"),
      horizontal.getAttribute("x2"),
    );
    assert.equal(
      view.container
        .querySelector(".cash-chart-plot > svg")
        .getAttribute("viewBox"),
      `0 0 ${width} ${height}`,
    );
    assert.equal(plot(view).getAttribute("data-scale"), "DAY");
    assert.equal(
      view
        .getByRole("img", { name: /^Ngày 26–31, kỳ 1\/2027:/ })
        .getAttribute("aria-label"),
      `Ngày 26–31, kỳ 1/2027: ${money(330000)}`,
    );
  }
  view.unmount();
  assert.equal(observer.disconnected, true);
});

test("the money axis keeps a 283 million peak near the top instead of rounding up to 500 million", () => {
  const view = render(
    createElement(CashChart, {
      ...props,
      payments: [{ amount: 283491000, paidAt: "2027-01-15T12:00:00+07:00" }],
    }),
  );
  assert.ok(view.getByText("300 tr"));
  assert.equal(view.queryByText("500 tr"), null);
  const vertical = view.container.querySelector("line.cash-chart-axis");
  const top = Number(vertical.getAttribute("y1"));
  const height = Number(vertical.getAttribute("y2")) - top;
  const peak = Math.min(
    ...[...view.container.querySelectorAll(".cash-chart-dot")].map((circle) =>
      Number(circle.getAttribute("cy")),
    ),
  );
  assert.ok((peak - top) / height < 0.1);
});
