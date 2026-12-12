/* Gửi yêu cầu API, quản lý mã phiên đăng nhập và chuẩn hóa lỗi kết nối. */
const SESSION_KEY = "bluemoon.session";
export const API_REQUEST_TIMEOUT_MS = 30_000;
export const session = {
  token: () => sessionStorage.getItem(SESSION_KEY),
  set: (token: string) => sessionStorage.setItem(SESSION_KEY, token),
  clear: () => sessionStorage.removeItem(SESSION_KEY),
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const token = session.token();
  const controller = new AbortController();
  // Keep stalled connections and response bodies from leaving the workspace loading forever.
  const timeout = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`/api${path}`, {
      method,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const raw = await response.text();
    let payload: unknown;
    try {
      payload = raw ? JSON.parse(raw) : undefined;
    } catch {
      payload = undefined;
    }
    if (!response.ok) {
      if (response.status === 401 && token && token === session.token()) {
        session.clear();
        window.dispatchEvent(new Event("bluemoon:session-expired"));
      }
      throw new ApiError(
        (payload as { message?: string } | undefined)?.message ||
          `Yêu cầu thất bại (${response.status}). Vui lòng thử lại.`,
        response.status,
      );
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      controller.signal.aborted
        ? ["GET", "HEAD"].includes(method.toUpperCase())
          ? "Máy chủ phản hồi quá lâu. Vui lòng thử lại."
          : "Máy chủ phản hồi quá lâu. Chưa xác định thao tác đã hoàn tất hay chưa; hãy tải lại dữ liệu trước khi thực hiện lại."
        : "Không thể kết nối máy chủ. Hãy kiểm tra backend và thử lại.",
      0,
    );
  } finally {
    clearTimeout(timeout);
  }
}
export const api = {
  bootstrap: () => request<import("./types").Bootstrap>("/bootstrap"),
  login: (body: { username: string; password: string }) =>
    request<import("./types").AuthResponse>("/auth/login", "POST", body),
  register: (body: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    registrationCode: string;
  }) => request<import("./types").AuthResponse>("/auth/register", "POST", body),
  logout: () => request<void>("/auth/logout", "POST"),
  save: (resource: string, id: number | undefined, body: unknown) =>
    request(
      `/${resource}${id === undefined ? "" : `/${id}`}`,
      id === undefined ? "POST" : "PUT",
      body,
    ),
  remove: (resource: string, id: number, body?: unknown) =>
    request<void>(`/${resource}/${id}`, "DELETE", body),
  collect: (body: unknown) => request("/payments", "POST", body),
  profile: (body: unknown) => request("/auth/profile", "PUT", body),
  password: (body: unknown) => request("/auth/password", "PUT", body),
};
