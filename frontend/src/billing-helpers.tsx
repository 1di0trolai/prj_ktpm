/* Cung cấp trường nhập, thông báo và tiện ích chung cho nghiệp vụ điện nước và internet. */
import type { ReactNode } from "react";
import { AlertCircle, Info, LoaderCircle } from "lucide-react";
import type { Apartment, Fee } from "./types";
import type { UtilityType } from "./billing-types";

export interface BillingProps {
  apartments: Apartment[];
  period: string;
  onPublished: () => Promise<void>;
  fees?: Fee[];
}
export const utilityLabel = (type: UtilityType) =>
  type === "ELECTRICITY" ? "điện" : "nước";
export const utilityUnit = (type: UtilityType) =>
  type === "ELECTRICITY" ? "kWh" : "m³";
export const nextPeriod = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}`;
};
export const lastDay = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return `${period}-${new Date(year, month, 0).getDate()}`;
};
export const apartmentOptions = (apartments: Apartment[]) =>
  [...apartments]
    .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
    .map((apartment) => ({
      value: String(apartment.id),
      label: `${apartment.code} · ${apartment.ownerName}`,
    }));
export function BillingField({
  label,
  htmlFor,
  children,
  hint,
  full = false,
}: {
  label: string;
  htmlFor?: string;
  children: ReactNode;
  hint?: string;
  full?: boolean;
}) {
  return (
    <div className={`field ${full ? "full" : ""}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <small>{hint}</small>}
    </div>
  );
}
export function BillingNotice({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "warning" | "error" | "success";
}) {
  const Icon = tone === "info" || tone === "success" ? Info : AlertCircle;
  return (
    <div
      className={`billing-notice ${tone}`}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
export function BillingLoading() {
  return (
    <div className="billing-loading" role="status">
      <LoaderCircle className="spin" size={21} aria-hidden="true" />
      Đang tải dữ liệu…
    </div>
  );
}
