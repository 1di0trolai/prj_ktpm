/* Kiểm tra biểu mẫu xác thực không giữ lại thông tin đăng nhập của phiên trước. */
import { JSDOM } from "jsdom";
import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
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

const { createElement } = await import("react");
const { render, fireEvent, cleanup, act } =
  await import("@testing-library/react");
const { Auth } = await import("../src/components/Auth.tsx");
const originalFetch = globalThis.fetch;

beforeEach(() => {
  sessionStorage.clear();
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ token: "new-session" }));
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  globalThis.fetch = originalFetch;
});

function credentials(view) {
  return {
    username: view.getByLabelText("Tên đăng nhập"),
    password: view.getByLabelText("Mật khẩu", { exact: true }),
  };
}

function enterCredentials(view) {
  const { username, password } = credentials(view);
  act(() => username.focus());
  fireEvent.change(username, { target: { value: "manager" } });
  act(() => password.focus());
  fireEvent.change(password, { target: { value: "password-123" } });
  return { username, password };
}

test("a fresh login is blank and does not invite automatic credential restoration", () => {
  const view = render(createElement(Auth, { onAuthenticated() {} }));
  const { username, password } = credentials(view);
  assert.equal(username.value, "");
  assert.equal(password.value, "");
  assert.equal(
    view.container.querySelector("form").getAttribute("autocomplete"),
    "off",
  );
  for (const input of [username, password]) {
    assert.equal(input.autocomplete, "off");
    assert.equal(input.readOnly, true);
    assert.equal(input.disabled, false);
    assert.equal(input.tabIndex, 0);
  }
});

test("keyboard focus unlocks each credential field without blocking paste or submission", async () => {
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ token: "new-session" }));
  };
  let authenticated = 0;
  const view = render(
    createElement(Auth, { onAuthenticated: () => authenticated++ }),
  );
  const { username, password } = credentials(view);
  act(() => username.focus());
  assert.equal(document.activeElement, username);
  assert.equal(username.readOnly, false);
  assert.equal(password.readOnly, true);
  fireEvent.change(username, { target: { value: "manager" } });
  act(() => password.focus());
  assert.equal(document.activeElement, password);
  assert.equal(password.readOnly, false);
  const paste = new window.Event("paste", { bubbles: true, cancelable: true });
  password.dispatchEvent(paste);
  assert.equal(paste.defaultPrevented, false);
  fireEvent.change(password, { target: { value: "password-123" } });
  assert.equal(view.container.querySelector("form").checkValidity(), true);
  await act(async () => fireEvent.submit(view.container.querySelector("form")));
  assert.deepEqual(requests, [
    {
      url: "/api/auth/login",
      body: { username: "manager", password: "password-123" },
    },
  ]);
  assert.equal(authenticated, 1);
});

test("submitting untouched fields requests input instead of sending blank credentials", () => {
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    return new Response(JSON.stringify({ token: "new-session" }));
  };
  const view = render(createElement(Auth, { onAuthenticated() {} }));
  const { username, password } = credentials(view);
  fireEvent.submit(view.container.querySelector("form"));
  assert.equal(requests, 0);
  assert.equal(document.activeElement, username);
  assert.equal(username.readOnly, false);
  assert.equal(
    view.getByRole("alert").textContent,
    "Vui lòng nhập tên đăng nhập.",
  );
  fireEvent.change(username, { target: { value: "manager" } });
  fireEvent.submit(view.container.querySelector("form"));
  assert.equal(requests, 0);
  assert.equal(document.activeElement, password);
  assert.equal(password.readOnly, false);
  assert.equal(view.getByRole("alert").textContent, "Vui lòng nhập mật khẩu.");
});

test("switching between login and registration clears every value and password visibility", () => {
  const view = render(createElement(Auth, { onAuthenticated() {} }));
  enterCredentials(view);
  fireEvent.click(view.getByRole("button", { name: "Hiện mật khẩu" }));
  assert.equal(credentials(view).password.type, "text");
  fireEvent.click(view.getByRole("button", { name: "Đăng ký", exact: true }));
  const registrationForm = view.container.querySelector("form");
  for (const input of registrationForm.querySelectorAll("input"))
    assert.equal(input.value, "");
  assert.equal(credentials(view).password.type, "password");
  assert.equal(credentials(view).password.autocomplete, "new-password");
  assert.equal(credentials(view).password.readOnly, false);
  for (const [label, value] of [
    ["Họ và tên", "Quản lý"],
    ["Email", "manager@example.com"],
    ["Tên đăng nhập", "another-manager"],
    ["Mật khẩu", "another-password"],
    ["Mã đăng ký", "private-code"],
  ])
    fireEvent.change(view.getByLabelText(label, { exact: true }), {
      target: { value },
    });
  fireEvent.click(view.getByRole("button", { name: "Đăng nhập", exact: true }));
  const { username, password } = credentials(view);
  assert.equal(username.value, "");
  assert.equal(password.value, "");
  assert.equal(username.readOnly, true);
  assert.equal(password.readOnly, true);
  assert.equal(view.queryByLabelText("Mã đăng ký"), null);
  fireEvent.click(view.getByRole("button", { name: "Đăng ký", exact: true }));
  for (const input of view.container.querySelectorAll("input"))
    assert.equal(input.value, "");
});

test("successful authentication discards credentials before opening the workspace", async () => {
  let callbackState;
  const view = render(
    createElement(Auth, {
      onAuthenticated() {
        callbackState = {
          token: sessionStorage.getItem("bluemoon.session"),
        };
      },
    }),
  );
  enterCredentials(view);
  fireEvent.click(view.getByRole("button", { name: "Hiện mật khẩu" }));
  await act(async () => fireEvent.submit(view.container.querySelector("form")));
  assert.deepEqual(callbackState, { token: "new-session" });
  assert.equal(credentials(view).username.value, "");
  assert.equal(credentials(view).password.value, "");
  assert.equal(credentials(view).password.type, "password");
});

test("a dismissed pending login cannot restore a session or fill the next form", async () => {
  let resolveLogin;
  globalThis.fetch = () =>
    new Promise((resolve) => {
      resolveLogin = resolve;
    });
  let authenticated = 0;
  const view = render(
    createElement(Auth, { onAuthenticated: () => authenticated++ }),
  );
  enterCredentials(view);
  fireEvent.submit(view.container.querySelector("form"));
  assert.ok(view.getByRole("button", { name: "Đang xử lý…" }).disabled);
  view.unmount();
  const fresh = render(createElement(Auth, { onAuthenticated() {} }));
  await act(async () => {
    resolveLogin(new Response(JSON.stringify({ token: "abandoned-session" })));
  });
  assert.equal(authenticated, 0);
  assert.equal(sessionStorage.getItem("bluemoon.session"), null);
  assert.equal(credentials(fresh).username.value, "");
  assert.equal(credentials(fresh).password.value, "");
});

test("reset clears credentials, visibility and a previous authentication error", async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ message: "Thông tin đăng nhập chưa đúng." }),
      {
        status: 401,
      },
    );
  const view = render(createElement(Auth, { onAuthenticated() {} }));
  enterCredentials(view);
  fireEvent.click(view.getByRole("button", { name: "Hiện mật khẩu" }));
  await act(async () => fireEvent.submit(view.container.querySelector("form")));
  assert.ok(view.getByRole("alert"));
  fireEvent.reset(view.container.querySelector("form"));
  assert.equal(view.queryByRole("alert"), null);
  assert.equal(credentials(view).username.value, "");
  assert.equal(credentials(view).password.value, "");
  assert.equal(credentials(view).password.type, "password");
});
