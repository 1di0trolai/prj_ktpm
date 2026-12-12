/* Cung cấp các thành phần giao diện dùng chung như nút, bảng, phân trang và hộp thoại. */
import {
  type ReactNode,
  type ButtonHTMLAttributes,
  useState,
  useEffect,
  useRef,
  useId,
} from "react";
import {
  type LucideIcon,
  LoaderCircle,
  FileText,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import type { Invoice, Fee } from "../types";
import { due, today, num } from "../lib/format";

export type Column<T> = {
  key: string;
  title: string;
  render: (row: T) => ReactNode;
  className?: string;
};

export function Button({
  children,
  icon: Icon,
  kind = "primary",
  loading,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children?: ReactNode;
  icon?: LucideIcon;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  loading?: boolean;
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={props.disabled || loading}
      className={`button ${kind} ${props.className || ""}`}
    >
      {loading ? (
        <LoaderCircle size={17} className="spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon size={17} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

export function IconButton({
  icon: Icon,
  label,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  label: string;
}) {
  return (
    <button
      {...props}
      type="button"
      title={label}
      aria-label={label}
      className={`icon-button ${props.className || ""}`}
    >
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "green" | "orange" | "blue" | "neutral" | "red";
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function InvoiceStatus({
  invoice: i,
  fee: f,
}: {
  invoice: Invoice;
  fee?: Fee;
}) {
  if (!f?.mandatory) return <span className="muted">-</span>;
  if (i.amount === 0)
    return (
      <Badge tone="neutral">
        {f.calculation === "MANUAL" ? "Kỳ cũ chờ nhập tiền" : "Không phát sinh"}
      </Badge>
    );
  if (due(i) <= 0) return <Badge tone="green">Đã thanh toán</Badge>;
  if (i.paidAmount > 0) return <Badge tone="blue">Thu một phần</Badge>;
  return (
    <Badge tone={f.dueDate < today() ? "red" : "orange"}>
      {f.dueDate < today() ? "Quá hạn" : "Chưa thanh toán"}
    </Badge>
  );
}

export function Empty({
  title = "Chưa có dữ liệu",
  description = "Thông tin sẽ xuất hiện tại đây sau khi được cập nhật.",
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <FileText size={29} aria-hidden="true" />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Table<T extends { id: number }>({
  columns,
  rows,
  emptyTitle,
  emptyDescription,
  pageSize = 8,
}: {
  columns: Column<T>[];
  rows: T[];
  emptyTitle?: string;
  emptyDescription?: string;
  pageSize?: number;
}) {
  const [page, setPage] = useState(1),
    size = Math.max(1, Math.floor(pageSize)),
    totalPages = Math.max(1, Math.ceil(rows.length / size)),
    current = Math.min(page, totalPages);
  useEffect(() => setPage(1), [rows.length, size]);
  return (
    <div className="table-wrap">
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Bảng dữ liệu"
      >
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={c.className}>
                  {c.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice((current - 1) * size, current * size).map((row) => (
              <tr key={row.id}>
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length ? (
        <div className="pagination">
          <span>
            Hiển thị {(current - 1) * size + 1}–
            {Math.min(current * size, rows.length)} trong {num(rows.length)} kết
            quả
          </span>
          <div>
            <IconButton
              icon={ChevronLeft}
              label="Trang trước"
              disabled={current === 1}
              onClick={() => setPage(current - 1)}
            />
            <span>
              {current} / {totalPages}
            </span>
            <IconButton
              icon={ChevronRight}
              label="Trang sau"
              disabled={current === totalPages}
              onClick={() => setPage(current + 1)}
            />
          </div>
        </div>
      ) : (
        <Empty title={emptyTitle} description={emptyDescription} />
      )}
    </div>
  );
}

export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
  locked = false,
  className = "",
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  locked?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""} ${className}`}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(e) => {
        if (!locked && e.target === e.currentTarget) onClose();
      }}
    >
      <header className="dialog-header">
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          {description && <p id={`${id}-desc`}>{description}</p>}
        </div>
        <IconButton
          icon={X}
          label="Đóng hộp thoại"
          onClick={onClose}
          disabled={locked}
        />
      </header>
      {children}
    </dialog>
  );
}

export function Metric({
  title,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  title: string;
  value: ReactNode;
  detail: string;
  icon: LucideIcon;
  tone: string;
}) {
  return (
    <section className="card metric">
      <div className="metric-top">
        <span>{title}</span>
        <span className={`metric-icon ${tone}`}>
          <Icon size={21} aria-hidden="true" />
        </span>
      </div>
      <strong className="metric-value">{value}</strong>
      <div className="metric-detail">
        <i className={tone} />
        {detail}
      </div>
    </section>
  );
}

export function MiniStat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
}) {
  return (
    <div className="mini-stat">
      <span className="mini-stat-icon">
        <Icon size={21} aria-hidden="true" />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
