/* Tổng hợp thu phí và quyên góp theo ngày nhận tiền, kỳ hóa đơn và năm báo cáo. */
import type { Bootstrap, Fee, Invoice, Payment } from "./types";

export type CashReceipt = Pick<Payment, "amount" | "paidAt">;

export function cashReceipts(
  data: Pick<Bootstrap, "payments" | "donations">,
): CashReceipt[] {
  return [...data.payments, ...(data.donations ?? [])];
}

export function mandatoryBillKey(invoice: Invoice, fee: Fee): string {
  return fee.type === "INTERNET"
    ? `internet-${invoice.id}`
    : `${fee.period}-${invoice.apartmentId}`;
}

export const SERVICE_START = "2026-07-01";

export type CashScale = "YEAR" | "MONTH" | "DAY";

export interface FinancialValues {
  assessed: number;
  collected: number;
  debt: number;
  contributions: number;
  cash: number;
  mandatoryCount: number;
  pendingCount: number;
}

export interface FinancialPeriodRow extends FinancialValues {
  id: number;
  period: string;
}

export interface FinancialYear {
  rows: FinancialPeriodRow[];
  totals: FinancialValues;
  rate: number;
}

const vietnamDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const emptyValues = (): FinancialValues => ({
  assessed: 0,
  collected: 0,
  debt: 0,
  contributions: 0,
  cash: 0,
  mandatoryCount: 0,
  pendingCount: 0,
});

export function paymentDate(value: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = vietnamDate.formatToParts(date);
  return `${parts.find((part) => part.type === "year")!.value}-${parts.find((part) => part.type === "month")!.value}-${parts.find((part) => part.type === "day")!.value}`;
}

function datedPayments(payments: CashReceipt[], today: string) {
  return payments.flatMap((payment) => {
    const date = paymentDate(payment.paidAt);
    return date && date >= SERVICE_START && date <= today
      ? [{ date, amount: payment.amount }]
      : [];
  });
}

export function availableYears(today: string): number[] {
  const first = Number(SERVICE_START.slice(0, 4));
  const last = Number(today.slice(0, 4));
  return today < SERVICE_START || !Number.isInteger(last)
    ? []
    : Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function yearPeriods(year: number, today: string): string[] {
  if (!Number.isInteger(year) || !availableYears(today).includes(year))
    return [];
  return Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  ).filter(
    (period) =>
      period >= SERVICE_START.slice(0, 7) && period <= today.slice(0, 7),
  );
}

export function getFinancialYear(
  data: Pick<Bootstrap, "fees" | "invoices" | "payments" | "donations">,
  year: number,
  today: string,
): FinancialYear {
  const fees = new Map(data.fees.map((fee) => [fee.id, fee]));
  const rows: FinancialPeriodRow[] = yearPeriods(year, today).map(
    (period, id) => ({ id, period, ...emptyValues() }),
  );
  const byPeriod = new Map(rows.map((row) => [row.period, row]));
  // Nghĩa vụ và công nợ theo kỳ của hóa đơn, dù tiền được nhận ở kỳ khác.
  const countedBills = new Set<string>();
  for (const invoice of data.invoices) {
    const fee = fees.get(invoice.feeId);
    const row = fee && byPeriod.get(fee.period);
    if (!fee || !row) continue;
    if (fee.mandatory) {
      row.assessed += invoice.amount;
      row.collected += Math.min(invoice.amount, invoice.paidAmount);
      row.debt += Math.max(0, invoice.amount - invoice.paidAmount);
      const key = mandatoryBillKey(invoice, fee);
      if (!countedBills.has(key)) {
        countedBills.add(key);
        row.mandatoryCount++;
      }
      if (fee.calculation === "MANUAL" && invoice.amount === 0)
        row.pendingCount++;
    } else if (!data.donations) row.contributions += invoice.paidAmount;
  }
  for (const receipt of datedPayments(data.donations ?? [], today)) {
    const row = byPeriod.get(receipt.date.slice(0, 7));
    if (row) row.contributions += receipt.amount;
  }
  // Dòng tiền gồm hóa đơn và quyên góp, được ghi vào kỳ của ngày thực nhận.
  for (const receipt of datedPayments(cashReceipts(data), today)) {
    const row = byPeriod.get(receipt.date.slice(0, 7));
    if (row) row.cash += receipt.amount;
  }
  const totals = rows.reduce<FinancialValues>(
    (sum, row) => ({
      assessed: sum.assessed + row.assessed,
      collected: sum.collected + row.collected,
      debt: sum.debt + row.debt,
      contributions: sum.contributions + row.contributions,
      cash: sum.cash + row.cash,
      mandatoryCount: sum.mandatoryCount + row.mandatoryCount,
      pendingCount: sum.pendingCount + row.pendingCount,
    }),
    emptyValues(),
  );
  return {
    rows,
    totals,
    rate: totals.assessed ? (totals.collected / totals.assessed) * 100 : 0,
  };
}
