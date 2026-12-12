/* Cung cấp hộp thoại biểu mẫu và xác nhận thao tác dùng chung. */
import { errorMessage } from "../lib/format";
import { useState, useId, type FormEvent } from "react";
import { Modal, Button } from "./ui";
import { SearchSelect } from "./SearchSelect";
import { Check, Trash2 } from "lucide-react";

type Values = Record<string, string | number | boolean | null | undefined>;

export type Option = { value: string | number; label: string };

type Field = {
  name: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "date"
    | "email"
    | "password"
    | "select"
    | "textarea"
    | "checkbox";
  options?: Option[];
  required?: boolean;
  min?: number;
  maxLength?: number;
  step?: string;
  help?: string;
  full?: boolean;
};

export type Editor = {
  title: string;
  description?: string;
  values: Values;
  fields: Field[];
  submit: (values: Values) => Promise<unknown>;
};

export function FormDialog({
  editor,
  onClose,
  onSaved,
}: {
  editor: Editor;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [values, setValues] = useState(() => {
      const initial = { ...editor.values };
      for (const field of editor.fields) {
        if (
          field.type === "select" &&
          !field.options?.some(
            (option) =>
              String(option.value) === String(initial[field.name] ?? ""),
          )
        ) {
          initial[field.name] = field.options?.[0]?.value ?? "";
        }
      }
      return initial;
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId(),
    missingOptions = editor.fields.some(
      (field) =>
        field.type === "select" && field.required && !field.options?.length,
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || missingOptions) return;
    setBusy(true);
    setError("");
    try {
      await editor.submit(values);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      return;
    }
    // The mutation succeeded. Close before refreshing so a failed read cannot invite duplicate payment.
    onClose();
    try {
      await onSaved();
    } catch {
      /* The main view exposes the reload error. */
    }
  }
  return (
    <Modal
      title={editor.title}
      description={editor.description}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            {editor.fields.map((f) => {
              const fieldId = `${id}-${f.name}`,
                value = values[f.name] ?? "";
              const change = (next: string | boolean) =>
                setValues((v) => ({
                  ...v,
                  [f.name]:
                    f.type === "number"
                      ? next === ""
                        ? ""
                        : Number(next)
                      : next,
                }));
              return (
                <div
                  key={f.name}
                  className={`field ${f.full || f.type === "textarea" ? "full" : ""} ${f.type === "checkbox" ? "checkbox-field" : ""}`}
                >
                  <label htmlFor={fieldId}>
                    {f.label}
                    {f.required && <span className="required"> *</span>}
                  </label>
                  {f.type === "select" ? (
                    <SearchSelect
                      id={fieldId}
                      value={String(value)}
                      required={f.required}
                      disabled={!f.options?.length}
                      describedBy={
                        !f.options?.length ? `${fieldId}-empty` : undefined
                      }
                      options={(f.options ?? []).map((option) => ({
                        value: String(option.value),
                        label: option.label,
                      }))}
                      onChange={change}
                    />
                  ) : f.type === "textarea" ? (
                    <textarea
                      id={fieldId}
                      rows={3}
                      maxLength={f.maxLength}
                      value={String(value)}
                      onChange={(e) => change(e.target.value)}
                    />
                  ) : f.type === "checkbox" ? (
                    <input
                      id={fieldId}
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => change(e.target.checked)}
                    />
                  ) : (
                    <input
                      id={fieldId}
                      type={f.type || "text"}
                      required={f.required}
                      min={f.min}
                      maxLength={f.maxLength}
                      step={f.step}
                      value={String(value)}
                      autoComplete={
                        f.type === "password" ? "new-password" : undefined
                      }
                      onChange={(e) => change(e.target.value)}
                    />
                  )}{" "}
                  {f.help && <small>{f.help}</small>}
                  {f.type === "select" && !f.options?.length && (
                    <small id={`${fieldId}-empty`}>
                      Chưa có dữ liệu {f.label.toLowerCase()}.
                    </small>
                  )}
                </div>
              );
            })}
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button
            type="submit"
            icon={Check}
            loading={busy}
            disabled={missingOptions}
          >
            Lưu thông tin
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

export function ConfirmDialog({
  title,
  description,
  reasonLabel,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  reasonLabel?: string;
  onClose: () => void;
  onConfirm: (reason?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reason, setReason] = useState(""),
    id = useId();
  return (
    <Modal title={title} onClose={onClose} locked={busy}>
      <div className="form-body">
        <p className="body-copy">{description}</p>
        {reasonLabel && (
          <div className="field confirmation-reason">
            <label htmlFor={`${id}-reason`}>{reasonLabel}</label>
            <textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={500}
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
      </div>
      <footer className="dialog-footer">
        <Button kind="secondary" onClick={onClose} disabled={busy}>
          Hủy
        </Button>
        <Button
          kind="danger"
          icon={Trash2}
          loading={busy}
          onClick={async () => {
            if (busy) return;
            setBusy(true);
            try {
              await onConfirm(reason);
              onClose();
            } catch (e) {
              setError(errorMessage(e));
              setBusy(false);
            }
          }}
        >
          Xác nhận
        </Button>
      </footer>
    </Modal>
  );
}
