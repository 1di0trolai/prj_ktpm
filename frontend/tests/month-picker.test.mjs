/* Kiểm tra lựa chọn kỳ, giới hạn ngày và thao tác bàn phím của bộ chọn kỳ. */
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
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  return {
    left: 100,
    right: 340,
    top: 100,
    bottom: 142,
    width: 240,
    height: 42,
  };
};
const { createElement, useState } = await import("react");
const { render, fireEvent, cleanup } = await import("@testing-library/react");
const { MonthPicker } = await import("../src/components/MonthPicker.tsx");
afterEach(cleanup);

function Harness({ initial = "2026-12", ...props } = {}) {
  const [value, setValue] = useState(initial);
  return createElement(
    "div",
    null,
    createElement(MonthPicker, {
      label: "Kỳ thu phí",
      value,
      onChange: setValue,
      ...props,
    }),
    createElement("output", { "data-testid": "period" }, value),
    createElement("button", { type: "button" }, "Ngoài lịch"),
  );
}

test("month picker chooses a year and month without Clear or This month actions", () => {
  const view = render(createElement(Harness));
  const trigger = view.getByRole("button", { name: "Kỳ thu phí" });
  assert.equal(trigger.textContent, "Kỳ 12/2026");
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  fireEvent.click(trigger);
  assert.ok(view.getByRole("dialog", { name: "Chọn kỳ · Kỳ thu phí" }));
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 12" }),
  );
  assert.equal(view.queryByRole("button", { name: /Clear|This month/i }), null);
  assert.equal(view.container.querySelector('input[type="month"]'), null);
  fireEvent.click(view.getByRole("button", { name: "Năm sau" }));
  assert.ok(view.getByRole("group", { name: "Các kỳ năm 2027" }));
  fireEvent.click(view.getByRole("button", { name: "Kỳ 2" }));
  assert.equal(view.getByTestId("period").textContent, "2027-02");
  assert.equal(trigger.textContent, "Kỳ 2/2027");
  assert.equal(view.queryByRole("dialog"), null);
  assert.equal(document.activeElement, trigger);
});

test("Escape cancels browsing, returns focus, and reopening starts from the selected year", () => {
  const view = render(createElement(Harness));
  const trigger = view.getByRole("button", { name: "Kỳ thu phí" });
  fireEvent.click(trigger);
  fireEvent.click(view.getByRole("button", { name: "Năm trước" }));
  assert.ok(view.getByRole("group", { name: "Các kỳ năm 2025" }));
  fireEvent.keyDown(view.getByRole("button", { name: "Kỳ 1" }), {
    key: "Escape",
  });
  assert.equal(view.queryByRole("dialog"), null);
  assert.equal(document.activeElement, trigger);
  assert.equal(view.getByTestId("period").textContent, "2026-12");
  fireEvent.click(trigger);
  assert.ok(view.getByRole("group", { name: "Các kỳ năm 2026" }));
});

test("outside pointer and keyboard focus close the popup without changing the selected month", () => {
  const view = render(createElement(Harness));
  const trigger = view.getByRole("button", { name: "Kỳ thu phí" });
  fireEvent.click(trigger);
  fireEvent.pointerDown(view.getByRole("dialog"));
  assert.ok(view.getByRole("dialog"));
  fireEvent.pointerDown(view.getByRole("button", { name: "Ngoài lịch" }));
  assert.equal(view.queryByRole("dialog"), null);
  fireEvent.click(trigger);
  fireEvent.focusIn(view.getByRole("button", { name: "Ngoài lịch" }));
  assert.equal(view.queryByRole("dialog"), null);
  assert.equal(view.getByTestId("period").textContent, "2026-12");
});

test("arrow keys, Home and End move within enabled months and respect the month grid", () => {
  const view = render(
    createElement(Harness, {
      initial: "2026-07",
      min: "2026-07",
      max: "2026-11",
    }),
  );
  fireEvent.click(view.getByRole("button", { name: "Kỳ thu phí" }));
  const july = view.getByRole("button", { name: "Kỳ 7" });
  assert.equal(document.activeElement, july);
  fireEvent.keyDown(july, { key: "ArrowLeft" });
  assert.equal(document.activeElement, july);
  fireEvent.keyDown(july, { key: "ArrowRight" });
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 8" }),
  );
  fireEvent.keyDown(document.activeElement, { key: "ArrowDown" });
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 11" }),
  );
  fireEvent.keyDown(document.activeElement, { key: "Home" });
  assert.equal(document.activeElement, july);
  fireEvent.keyDown(document.activeElement, { key: "End" });
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 11" }),
  );
  fireEvent.keyDown(document.activeElement, { key: "ArrowUp" });
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 8" }),
  );
  assert.equal(view.getByTestId("period").textContent, "2026-07");
});

test("date bounds disable out-of-range months and year navigation", () => {
  const view = render(
    createElement(Harness, {
      initial: "2026-07",
      min: "2026-07",
      max: "2027-07",
    }),
  );
  fireEvent.click(view.getByRole("button", { name: "Kỳ thu phí" }));
  assert.equal(view.getByRole("button", { name: "Năm trước" }).disabled, true);
  assert.equal(view.getByRole("button", { name: "Kỳ 6" }).disabled, true);
  fireEvent.click(view.getByRole("button", { name: "Kỳ 6" }));
  assert.ok(view.getByRole("dialog"));
  assert.equal(view.getByTestId("period").textContent, "2026-07");
  fireEvent.click(view.getByRole("button", { name: "Năm sau" }));
  assert.equal(view.getByRole("button", { name: "Năm sau" }).disabled, true);
  assert.equal(view.getByRole("button", { name: "Kỳ 7" }).disabled, false);
  assert.equal(view.getByRole("button", { name: "Kỳ 8" }).disabled, true);
  fireEvent.click(view.getByRole("button", { name: "Kỳ 7" }));
  assert.equal(view.getByTestId("period").textContent, "2027-07");
});

test("a disabled picker cannot open and disabling an open picker closes it", () => {
  const props = {
    label: "Kỳ",
    value: "2026-12",
    onChange: () => assert.fail("disabled"),
    disabled: true,
  };
  const view = render(createElement(MonthPicker, props));
  fireEvent.click(view.getByRole("button", { name: "Kỳ" }));
  assert.equal(view.queryByRole("dialog"), null);
  view.rerender(createElement(MonthPicker, { ...props, disabled: false }));
  fireEvent.click(view.getByRole("button", { name: "Kỳ" }));
  assert.ok(view.getByRole("dialog"));
  view.rerender(createElement(MonthPicker, props));
  assert.equal(view.queryByRole("dialog"), null);
});

test("opening an out-of-range value shows an available year without silently changing the value", () => {
  const view = render(
    createElement(Harness, {
      initial: "2020-12",
      min: "2026-07",
      max: "2027-07",
    }),
  );
  fireEvent.click(view.getByRole("button", { name: "Kỳ thu phí" }));
  assert.ok(view.getByRole("group", { name: "Các kỳ năm 2026" }));
  assert.equal(
    document.activeElement,
    view.getByRole("button", { name: "Kỳ 12" }),
  );
  assert.equal(view.getByTestId("period").textContent, "2020-12");
});
