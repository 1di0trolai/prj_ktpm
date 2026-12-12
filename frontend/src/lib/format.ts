/* Định dạng tiền, số, ngày, kỳ báo cáo và cung cấp tiện ích lọc dữ liệu. */
import type { Invoice } from "../types";

const currencyFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});
const numberFormatter = new Intl.NumberFormat("vi-VN");
const displayDateFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
});
export const money = (n: number) => currencyFormatter.format(Number(n) || 0);

export const num = (n: number) => numberFormatter.format(Number(n) || 0);

const vietnamDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function localDate(value = new Date().toISOString()) {
  const parts = vietnamDate.formatToParts(new Date(value));
  return `${parts.find((p) => p.type === "year")!.value}-${parts.find((p) => p.type === "month")!.value}-${parts.find((p) => p.type === "day")!.value}`;
}

export const today = () => localDate();

export const monthNow = () => today().slice(0, 7);

export const displayDate = (s?: string | null) =>
  s
    ? displayDateFormatter.format(
        new Date(s.length === 10 ? `${s}T12:00:00+07:00` : s),
      )
    : "—";

export const periodName = (p: string) =>
  `Kỳ ${Number(p.slice(5))}/${p.slice(0, 4)}`;

export const due = (i: Invoice) =>
  Math.max(0, Number(i.amount) - Number(i.paidAmount));

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Có lỗi xảy ra. Vui lòng thử lại.";

const normalized = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

export const matches = (q: string, ...v: unknown[]) =>
  normalized(v.join(" ")).includes(normalized(q));

export const options = (v: Record<string, string>) =>
  Object.entries(v).map(([value, label]) => ({ value, label }));

export const invoiceLabel = (i: Invoice) =>
  `HĐ #${String(i.id).padStart(5, "0")}`;

export function paymentMonth(value: string): string {
  return localDate(value).slice(0, 7);
}
