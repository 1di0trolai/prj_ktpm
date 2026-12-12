/* Kiểm tra tìm kiếm, lựa chọn và thao tác bàn phím của danh sách lựa chọn. */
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
dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
  return {
    left: 100,
    right: 340,
    top: 100,
    bottom: 143,
    width: 240,
    height: 43,
  };
};
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const { createElement, useState } = await import("react");
const { render, fireEvent, cleanup } = await import("@testing-library/react");
const { SearchSelect } = await import("../src/components/SearchSelect.tsx");
const { VehicleTable } = await import("../src/components/VehicleTable.tsx");
const { ConfirmDialog, FormDialog } =
  await import("../src/components/dialogs.tsx");
afterEach(cleanup);
test("vehicle register shows owner and brand in six columns, distinct motorbike icons and correct row actions", () => {
  const vehicles = [
    {
      id: 1,
      apartmentId: 10,
      type: "MOTORBIKE",
      plate: "29-M1-900.01",
      ownerName: "Trần Ngọc Ánh",
      brand: "Honda",
    },
    {
      id: 2,
      apartmentId: 11,
      type: "CAR",
      plate: "30A-90001",
      ownerName: "Nguyễn Minh Anh",
      brand: "Toyota",
    },
  ];
  const edits = [],
    deletes = [];
  const view = render(
    createElement(VehicleTable, {
      vehicles,
      apartmentName: (id) => (id === 10 ? "601" : "602"),
      onEdit: (vehicle) => edits.push(vehicle.id),
      onDelete: (vehicle) => deletes.push(vehicle.id),
    }),
  );
  assert.equal(view.getAllByRole("columnheader").length, 6);
  for (const value of [
    "Trần Ngọc Ánh",
    "Nguyễn Minh Anh",
    "Honda",
    "Toyota",
    "601",
    "602",
  ])
    assert.ok(view.getByText(value));
  const rows = view.getAllByRole("row");
  assert.equal(rows[1].querySelectorAll("td").length, 6);
  assert.ok(rows[1].querySelector("svg.lucide-motorbike"));
  assert.ok(rows[2].querySelector("svg.lucide-car-front"));
  fireEvent.click(
    view.getAllByRole("button", { name: "Chỉnh sửa phương tiện" })[0],
  );
  fireEvent.click(view.getAllByRole("button", { name: "Xóa phương tiện" })[1]);
  assert.deepEqual(edits, [1]);
  assert.deepEqual(deletes, [2]);
});
const countries = [
  { value: "VN", label: "Việt Nam" },
  { value: "JP", label: "Nhật Bản" },
  { value: "US", label: "Hoa Kỳ" },
];
function Harness({
  initial = "VN",
  allowCustom = false,
  required = false,
  onCommit = () => {},
} = {}) {
  const [value, setValue] = useState(initial);
  return createElement(
    "div",
    null,
    createElement("label", { htmlFor: "location" }, "Địa phương"),
    createElement(SearchSelect, {
      id: "location",
      value,
      options: countries,
      allowCustom,
      required,
      onChange: (next) => {
        setValue(next);
        onCommit(next);
      },
    }),
    createElement("output", { "data-testid": "stored-value" }, value),
  );
}

test("reopening a selected dropdown shows every option and keeps its popup compact", () => {
  const view = render(createElement(Harness));
  const input = view.getByRole("combobox", { name: "Địa phương" });
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "nhat" } });
  assert.equal(view.getAllByRole("option").length, 1);
  fireEvent.click(view.getByRole("option", { name: "Nhật Bản" }));
  assert.equal(view.getByTestId("stored-value").textContent, "JP");
  fireEvent.click(input);
  assert.equal(view.getAllByRole("option").length, 3);
  assert.ok(parseFloat(view.getByRole("listbox").style.maxHeight) <= 208);
  assert.equal(view.getByRole("listbox").style.width, "240px");
  fireEvent.click(view.getByRole("button", { name: "Đóng danh sách" }));
  assert.equal(input.value, "Nhật Bản");
});

for (const allowCustom of [false, true]) {
  test(`dragging the popup scrollbar keeps the dropdown open (custom values: ${allowCustom})`, () => {
    const commits = [];
    const view = render(
      createElement(Harness, {
        allowCustom,
        onCommit: (value) => commits.push(value),
      }),
    );
    const input = view.getByRole("combobox");
    fireEvent.focus(input);
    const popup = view.getByRole("listbox");
    popup.scrollTop = 72;
    // Native scrollbars target their scroll container and can blur to body.
    // The pointer gesture must stay uncancelled so the browser can drag it.
    assert.equal(
      fireEvent.pointerDown(popup, { pointerType: "mouse", button: 0 }),
      true,
    );
    fireEvent.blur(input, { relatedTarget: null });
    fireEvent.focusIn(document.body);
    fireEvent.pointerMove(document.body, { pointerType: "mouse", buttons: 1 });
    fireEvent.scroll(popup);
    assert.equal(view.getByRole("listbox"), popup);
    fireEvent.pointerUp(document.body, { pointerType: "mouse", button: 0 });
    assert.equal(view.getByRole("listbox"), popup);
    assert.equal(popup.scrollTop, 72);
    assert.equal(document.activeElement, input);
    assert.deepEqual(commits, []);
    fireEvent.click(view.getByRole("option", { name: "Nhật Bản" }));
    assert.equal(view.queryByRole("listbox"), null);
    assert.deepEqual(commits, ["JP"]);
  });
}

test("scrollbar refocus preserves the search and outside pointer commits a custom value once", () => {
  const commits = [];
  const view = render(
    createElement(Harness, {
      allowCustom: true,
      onCommit: (value) => commits.push(value),
    }),
  );
  const input = view.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Địa danh mới" } });
  fireEvent.pointerDown(view.getByRole("listbox"), { pointerType: "mouse" });
  fireEvent.blur(input, { relatedTarget: null });
  fireEvent.pointerUp(document.body, { pointerType: "mouse" });
  assert.equal(input.value, "Địa danh mới");
  assert.equal(view.getAllByRole("option").length, 1);
  assert.deepEqual(commits, []);
  fireEvent.pointerDown(document.body, { pointerType: "mouse" });
  fireEvent.blur(input, { relatedTarget: null });
  assert.equal(view.queryByRole("listbox"), null);
  assert.deepEqual(commits, ["Địa danh mới"]);
});

test("touch scrolling remains native, and focus leaving the component still closes the popup", () => {
  const view = render(createElement(Harness));
  const input = view.getByRole("combobox");
  fireEvent.focus(input);
  const popup = view.getByRole("listbox");
  assert.equal(fireEvent.pointerDown(popup, { pointerType: "touch" }), true);
  fireEvent.blur(input, { relatedTarget: popup });
  fireEvent.pointerUp(popup, { pointerType: "touch" });
  assert.equal(view.getByRole("listbox"), popup);
  assert.notEqual(document.activeElement, input);
  fireEvent.focusIn(document.body);
  assert.equal(view.queryByRole("listbox"), null);
  assert.equal(view.getByTestId("stored-value").textContent, "VN");
});

test("opening and closing preserves a custom address; typing and clearing commit explicitly", () => {
  const view = render(
    createElement(Harness, { initial: "Thôn cũ, xã cũ", allowCustom: true }),
  );
  const input = view.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.blur(input);
  assert.equal(view.getByTestId("stored-value").textContent, "Thôn cũ, xã cũ");
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "Địa phương nước ngoài" } });
  fireEvent.blur(input);
  assert.equal(
    view.getByTestId("stored-value").textContent,
    "Địa phương nước ngoài",
  );
  fireEvent.click(view.getByRole("button", { name: "Xóa giá trị" }));
  assert.equal(view.getByTestId("stored-value").textContent, "");
});

test("arrow keys and Enter select; Escape cancels search without changing the value", () => {
  const view = render(createElement(Harness));
  const input = view.getByRole("combobox");
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  assert.equal(view.getByTestId("stored-value").textContent, "JP");
  fireEvent.click(input);
  fireEvent.change(input, { target: { value: "Hoa" } });
  assert.equal(fireEvent.keyDown(input, { key: "Escape" }), false);
  assert.equal(view.queryByRole("listbox"), null);
  assert.equal(view.getByTestId("stored-value").textContent, "JP");
});

test("reselecting the same option does not reset dependent address fields", () => {
  const commits = [];
  const view = render(
    createElement(Harness, { onCommit: (value) => commits.push(value) }),
  );
  fireEvent.focus(view.getByRole("combobox"));
  fireEvent.click(view.getByRole("option", { name: "Việt Nam" }));
  assert.deepEqual(commits, []);
  fireEvent.click(view.getByRole("combobox"));
  fireEvent.click(view.getByRole("option", { name: "Hoa Kỳ" }));
  assert.deepEqual(commits, ["US"]);
});

test("resident departure confirmation submits the entered reason", async () => {
  let submitted;
  const view = render(
    createElement(ConfirmDialog, {
      title: "Xóa cư dân?",
      description: "Giữ lịch sử.",
      reasonLabel: "Lý do / ghi chú chuyển đi",
      onClose: () => {},
      onConfirm: async (reason) => {
        submitted = reason;
      },
    }),
  );
  const reason = view.getByRole("textbox", {
    name: "Lý do / ghi chú chuyển đi",
  });
  assert.equal(reason.maxLength, 500);
  fireEvent.change(reason, { target: { value: "Chuyển nơi sinh sống." } });
  fireEvent.click(view.getByRole("button", { name: "Xác nhận" }));
  assert.equal(submitted, "Chuyển nơi sinh sống.");
});

test("vehicle form searches apartment IDs, reopens the full register and submits the chosen vehicle type", async () => {
  let submitted;
  const apartments = Array.from({ length: 194 }, (_, index) => ({
    value: index + 1,
    label: `${601 + index} · Chủ căn hộ ${index + 1}`,
  }));
  const view = render(
    createElement(FormDialog, {
      editor: {
        title: "Chỉnh sửa phương tiện",
        values: { apartmentId: 2, type: "MOTORBIKE", plate: "29-M1-100.32" },
        fields: [
          {
            name: "apartmentId",
            label: "Căn hộ",
            type: "select",
            required: true,
            options: apartments,
          },
          {
            name: "type",
            label: "Loại phương tiện",
            type: "select",
            required: true,
            options: [
              { value: "MOTORBIKE", label: "Xe máy" },
              { value: "CAR", label: "Ô tô" },
            ],
          },
          { name: "plate", label: "Biển số", required: true },
        ],
        submit: async (values) => {
          submitted = { ...values, apartmentId: Number(values.apartmentId) };
        },
      },
      onClose: () => {},
      onSaved: async () => {},
    }),
  );
  const apartment = view.getByRole("combobox", { name: /^Căn hộ/ });
  assert.equal(apartment.value, apartments[1].label);
  fireEvent.focus(apartment);
  assert.equal(view.getAllByRole("option").length, 194);
  assert.ok(parseFloat(view.getByRole("listbox").style.maxHeight) <= 208);
  assert.equal(view.getByRole("listbox").style.width, "240px");
  fireEvent.change(apartment, { target: { value: "chu can ho 194" } });
  fireEvent.click(view.getByRole("option", { name: apartments[193].label }));
  fireEvent.click(apartment);
  assert.equal(view.getAllByRole("option").length, 194);
  fireEvent.keyDown(apartment, { key: "Escape" });
  const type = view.getByRole("combobox", { name: /^Loại phương tiện/ });
  fireEvent.focus(type);
  fireEvent.click(view.getByRole("option", { name: "Ô tô" }));
  fireEvent.click(view.getByRole("button", { name: "Lưu thông tin" }));
  assert.deepEqual(submitted, {
    apartmentId: 194,
    type: "CAR",
    plate: "29-M1-100.32",
  });
});

test("required dialog selectors without options remain disabled and explain the missing data", () => {
  const view = render(
    createElement(FormDialog, {
      editor: {
        title: "Đăng ký phương tiện",
        values: { apartmentId: "" },
        fields: [
          {
            name: "apartmentId",
            label: "Căn hộ",
            type: "select",
            required: true,
            options: [],
          },
        ],
        submit: async () => assert.fail("Must not submit without an apartment"),
      },
      onClose: () => {},
      onSaved: async () => {},
    }),
  );
  const apartment = view.getByRole("combobox");
  assert.equal(apartment.disabled, true);
  assert.equal(
    view.getByRole("button", { name: "Lưu thông tin" }).disabled,
    true,
  );
  assert.equal(
    document.getElementById(apartment.getAttribute("aria-describedby"))
      .textContent,
    "Chưa có dữ liệu căn hộ.",
  );
});
