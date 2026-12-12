/* Cung cấp biểu mẫu đăng nhập và đăng ký tài khoản quản lý. */
import { useState, useId, useEffect, useRef, type FormEvent } from "react";
import { api, session } from "../api";
import { errorMessage } from "../lib/format";
import BrandLogo from "../BrandLogo";
import { LoaderCircle } from "lucide-react";

const usernamePattern = "[^\\s\\u0085]{3,108}";

const usernameRules =
  "Từ 3 đến 108 ký tự.\nKhông chứa khoảng trắng, kể cả ở đầu và cuối.\nChấp nhận chữ có dấu, số, email và ký tự đặc biệt.";

const emptyValues = () => ({
  username: "",
  password: "",
  fullName: "",
  email: "",
  registrationCode: "",
});

export function Auth({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [register, setRegister] = useState(false);
  const [values, setValues] = useState(emptyValues);
  const [editable, setEditable] = useState({
    username: false,
    password: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const mounted = useRef(true);
  const id = useId();
  const errorId = `${id}-error`;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function resetCredentials() {
    setValues(emptyValues());
    setEditable({ username: false, password: false });
    setShowPassword(false);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    // Untouched read-only fields are excluded from native required validation.
    if (!values.username || !values.password) {
      const name = !values.username ? "username" : "password";
      setError(
        name === "username"
          ? "Vui lòng nhập tên đăng nhập."
          : "Vui lòng nhập mật khẩu.",
      );
      const input = event.currentTarget.elements.namedItem(
        name,
      ) as HTMLInputElement | null;
      input?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = register
        ? await api.register({
            ...values,
            fullName: values.fullName.trim(),
            email: values.email.trim(),
            registrationCode: values.registrationCode.trim(),
          })
        : await api.login({
            username: values.username,
            password: values.password,
          });
      // A response from a dismissed form must not restore an abandoned session.
      if (!mounted.current) return;
      session.set(result.token);
      resetCredentials();
      onAuthenticated();
    } catch (failure) {
      if (mounted.current) setError(errorMessage(failure));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  function update(name: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    if (error) setError("");
  }

  function field(
    name: Exclude<keyof typeof values, "password">,
    label: string,
    type = "text",
    autoComplete = "off",
    full = false,
  ) {
    return (
      <div className={`field auth-field ${full ? "auth-field--full" : ""}`}>
        <label htmlFor={`${id}-${name}`}>{label}</label>
        <input
          id={`${id}-${name}`}
          name={name}
          type={type}
          value={values[name]}
          // Keep a fresh login empty until deliberate pointer or keyboard focus.
          readOnly={name === "username" && !register && !editable.username}
          onFocus={() => {
            if (name === "username")
              setEditable((current) => ({ ...current, username: true }));
          }}
          onChange={(event) => {
            event.currentTarget.setCustomValidity("");
            update(name, event.target.value);
          }}
          onInvalid={(event) => {
            if (name === "username")
              event.currentTarget.setCustomValidity(
                `Tên đăng nhập chưa đúng định dạng.\n${usernameRules}`,
              );
          }}
          autoComplete={autoComplete}
          autoCapitalize={name === "fullName" ? "words" : "none"}
          spellCheck={false}
          required
          disabled={busy}
          maxLength={
            name === "username"
              ? undefined
              : name === "fullName"
                ? 120
                : name === "email"
                  ? 160
                  : 200
          }
          pattern={name === "username" ? usernamePattern : undefined}
          title={name === "username" ? usernameRules : undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
    );
  }

  return (
    <main className={`auth ${register ? "auth--register" : ""}`}>
      <section className="auth-story" aria-label="BlueMoon">
        <a className="auth-logo" href="/" aria-label="BlueMoon — Trang chủ">
          <BrandLogo />
        </a>
        <p className="auth-quote">Vững niềm tin, an tâm tổ ấm.</p>
      </section>
      <section className="auth-panel" aria-labelledby={`${id}-title`}>
        <div className="auth-card">
          <header className="auth-card-header">
            <h1 id={`${id}-title`}>{register ? "Đăng ký" : "Đăng nhập"}</h1>
          </header>
          <form
            key={register ? "register" : "login"}
            onSubmit={submit}
            onReset={resetCredentials}
            autoComplete="off"
            aria-busy={busy}
            aria-describedby={error ? errorId : undefined}
          >
            <div className="auth-field-grid">
              {register && (
                <>
                  {field("fullName", "Họ và tên", "text", "name")}
                  {field("email", "Email", "email", "email")}
                </>
              )}
              {field("username", "Tên đăng nhập", "text", "off", !register)}
              <div
                className={`field auth-field ${!register ? "auth-field--full" : ""}`}
              >
                <label htmlFor={`${id}-password`}>Mật khẩu</label>
                <div className="auth-password-wrap">
                  <input
                    id={`${id}-password`}
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={values.password}
                    readOnly={!register && !editable.password}
                    onFocus={() =>
                      setEditable((current) => ({ ...current, password: true }))
                    }
                    onChange={(event) => update("password", event.target.value)}
                    autoComplete={register ? "new-password" : "off"}
                    autoCapitalize="none"
                    spellCheck={false}
                    minLength={register ? 8 : undefined}
                    maxLength={register ? 72 : 100}
                    required
                    disabled={busy}
                    aria-describedby={error ? errorId : undefined}
                  />
                  <button
                    className="auth-password-toggle"
                    type="button"
                    disabled={busy}
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    aria-pressed={showPassword}
                    aria-controls={`${id}-password`}
                  >
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M2 12S5.5 5 12 5s10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                      {showPassword && <path d="m3 3 18 18" />}
                    </svg>
                  </button>
                </div>
              </div>
              {register &&
                field("registrationCode", "Mã đăng ký", "text", "off", true)}
            </div>
            {error && (
              <div id={errorId} className="form-error auth-error" role="alert">
                {error}
              </div>
            )}
            <button
              className="button primary auth-submit"
              type="submit"
              disabled={busy}
            >
              {busy && (
                <LoaderCircle size={18} className="spin" aria-hidden="true" />
              )}
              {busy ? "Đang xử lý…" : register ? "Đăng ký" : "Đăng nhập"}
            </button>
          </form>
          <div className="auth-switch">
            <span>{register ? "Đã có tài khoản?" : "Chưa có tài khoản?"}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRegister((current) => !current);
                resetCredentials();
              }}
            >
              {register ? "Đăng nhập" : "Đăng ký"}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
