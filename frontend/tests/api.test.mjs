/* Kiểm tra giới hạn chờ API, hủy kết nối và giữ đúng trạng thái phiên đăng nhập. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { JSDOM } from "jsdom";
import {
  API_REQUEST_TIMEOUT_MS,
  ApiError,
  request,
  session,
} from "../src/api.ts";

const dom = new JSDOM("", { url: "http://localhost" });
Object.assign(globalThis, {
  window: dom.window,
  sessionStorage: dom.window.sessionStorage,
  Event: dom.window.Event,
});
const originalFetch = globalThis.fetch;
beforeEach(() => session.set("active-session"));
afterEach(() => {
  globalThis.fetch = originalFetch;
  session.clear();
});

function pendingUntilAborted(signal) {
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });
}

test("a stalled GET is aborted without expiring the session or retrying", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  let calls = 0;
  globalThis.fetch = (url, options) => {
    calls++;
    signal = options.signal;
    return pendingUntilAborted(signal);
  };
  const result = assert.rejects(request("/bootstrap"), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 0);
    assert.match(error.message, /phản hồi quá lâu.*thử lại/);
    return true;
  });
  context.mock.timers.tick(API_REQUEST_TIMEOUT_MS - 1);
  assert.equal(signal.aborted, false);
  context.mock.timers.tick(1);
  await result;
  assert.equal(signal.aborted, true);
  assert.equal(session.token(), "active-session");
  assert.equal(calls, 1);
});

test("the deadline includes reading a stalled response body", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  let bodyStarted = false;
  globalThis.fetch = async (url, options) => {
    signal = options.signal;
    return {
      ok: true,
      status: 200,
      text: () => {
        bodyStarted = true;
        return pendingUntilAborted(signal);
      },
    };
  };
  const result = assert.rejects(request("/bootstrap"), /phản hồi quá lâu/);
  await Promise.resolve();
  assert.equal(bodyStarted, true);
  context.mock.timers.tick(API_REQUEST_TIMEOUT_MS);
  await result;
  assert.equal(signal.aborted, true);
});

test("a write timeout warns that its result is uncertain without retrying", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  globalThis.fetch = (url, options) => {
    calls++;
    return pendingUntilAborted(options.signal);
  };
  const result = assert.rejects(
    request("/payments", "POST", { amount: 100000 }),
    /Chưa xác định thao tác đã hoàn tất hay chưa; hãy tải lại dữ liệu/,
  );
  context.mock.timers.tick(API_REQUEST_TIMEOUT_MS);
  await result;
  assert.equal(calls, 1);
  assert.equal(session.token(), "active-session");
});

test("a completed response clears its deadline and sends the existing token", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  let options;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, "/api/bootstrap");
    options = init;
    return new Response(JSON.stringify({ ready: true }));
  };
  assert.deepEqual(await request("/bootstrap"), { ready: true });
  context.mock.timers.tick(API_REQUEST_TIMEOUT_MS * 2);
  assert.equal(options.signal.aborted, false);
  assert.equal(options.headers.Authorization, "Bearer active-session");
});

test("401 still clears the token and emits the session-expired event", async () => {
  let expired = 0;
  const onExpired = () => expired++;
  window.addEventListener("bluemoon:session-expired", onExpired);
  try {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ message: "Phiên đã hết hạn" }), {
        status: 401,
      });
    await assert.rejects(request("/bootstrap"), (error) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 401);
      assert.equal(error.message, "Phiên đã hết hạn");
      return true;
    });
    assert.equal(session.token(), null);
    assert.equal(expired, 1);
  } finally {
    window.removeEventListener("bluemoon:session-expired", onExpired);
  }
});

test("a late 401 from an old session cannot sign out a newer login", async () => {
  let respond;
  let expired = 0;
  const onExpired = () => expired++;
  window.addEventListener("bluemoon:session-expired", onExpired);
  try {
    globalThis.fetch = () => new Promise((resolve) => (respond = resolve));
    const oldRequest = assert.rejects(request("/auth/logout", "POST"), {
      status: 401,
    });
    session.clear();
    session.set("new-session");
    respond(new Response("{}", { status: 401 }));
    await oldRequest;
    assert.equal(session.token(), "new-session");
    assert.equal(expired, 0);
  } finally {
    window.removeEventListener("bluemoon:session-expired", onExpired);
  }
});
