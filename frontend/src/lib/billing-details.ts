/* Đọc dữ liệu cách tính đã chốt để trình bày chi tiết điện nước và internet. */
import { displayDate, money, num } from "./format";

export interface BillingSection {
  title: string;
  rows: { label: string; value: string }[];
}

// Đọc bản chốt trên hóa đơn để việc đổi biểu giá hoặc gói hiện tại không sửa lịch sử.
export function billingSections(raw?: string): BillingSection[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    const finite = (value: unknown): value is number =>
      typeof value === "number" && Number.isFinite(value);
    if (
      data.kind === "METERED" &&
      Array.isArray(data.readings) &&
      data.tariff &&
      Array.isArray(data.tariff.tiers) &&
      finite(data.usage) &&
      finite(data.net) &&
      finite(data.vat) &&
      finite(data.other) &&
      finite(data.total)
    ) {
      const unit = data.type === "WATER" ? "m³" : "kWh";
      const readings = data.readings.filter(
        (row: Record<string, unknown>) =>
          row &&
          finite(row.previousValue) &&
          finite(row.currentValue) &&
          finite(row.usage),
      );
      let previous = 0;
      let remaining = data.usage;
      const tiers = data.tariff.tiers.flatMap(
        (tier: { upperLimit: number | null; unitPrice: number }) => {
          if (
            !finite(tier.unitPrice) ||
            (tier.upperLimit !== null && !finite(tier.upperLimit))
          )
            return [];
          const quantity = Math.max(
            0,
            tier.upperLimit === null
              ? remaining
              : Math.min(remaining, tier.upperLimit - previous),
          );
          const label =
            tier.upperLimit === null
              ? `Trên ${num(previous)} ${unit}`
              : `${num(previous)}–${num(tier.upperLimit)} ${unit}`;
          previous = tier.upperLimit ?? previous;
          remaining -= quantity;
          return quantity > 0
            ? [
                {
                  label,
                  value: `${num(quantity)} ${unit} × ${money(tier.unitPrice)}`,
                },
              ]
            : [];
        },
      );
      return [
        {
          title: "Chỉ số đã chốt",
          rows: readings.map(
            (row: {
              serial: string;
              previousValue: number;
              currentValue: number;
              usage: number;
            }) => ({
              label: String(row.serial),
              value: `${num(row.previousValue)} → ${num(row.currentValue)} · ${num(row.usage)} ${unit}`,
            }),
          ),
        },
        {
          title: `Biểu giá: ${String(data.tariff.name)}`,
          rows: [
            ...tiers,
            { label: "Tiền sử dụng", value: money(data.net) },
            {
              label: `VAT (${num(data.tariff.vatPercent)}%)`,
              value: money(data.vat),
            },
            {
              label: `Phụ phí (${num(data.tariff.otherFeePercent)}%)`,
              value: money(data.other),
            },
            { label: "Tổng cộng", value: money(data.total) },
          ],
        },
      ];
    }
    if (
      data.kind === "SUBSCRIPTION" &&
      Array.isArray(data.segments) &&
      finite(data.total)
    ) {
      const prepaid = data.billingMode === "PREPAID_CYCLE";
      return [
        {
          title: prepaid
            ? "Cước internet thu hộ đã chốt"
            : "Cước internet đã chốt",
          rows: data.segments
            .filter(
              (row: Record<string, unknown>) =>
                row &&
                (prepaid || finite(row.monthlyPrice)) &&
                finite(row.days) &&
                finite(row.amount),
            )
            .map(
              (row: {
                planName: string;
                provider?: string;
                termMonths?: number;
                monthlyPrice: number;
                startDate: string;
                endDate: string;
                days: number;
                amount: number;
              }) => ({
                label: prepaid
                  ? `${row.provider ? `${String(row.provider)} · ` : ""}${String(row.planName)}${finite(row.termMonths) ? ` · ${num(row.termMonths)} tháng` : ""}`
                  : `${String(row.planName)} · ${money(row.monthlyPrice)}/tháng`,
                value: `${displayDate(row.startDate)} đến trước ${displayDate(row.endDate)} · ${num(row.days)} ngày · ${money(row.amount)}`,
              }),
            ),
        },
        {
          title: "Tổng cước internet",
          rows: [{ label: "Tổng cộng", value: money(data.total) }],
        },
      ];
    }
  } catch {
    /* A legacy or invalid snapshot still allows viewing the invoice. */
  }
  return [];
}
