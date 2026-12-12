/* Tổng hợp tiền phải thu, đã thu, công nợ và quyên góp của căn hộ theo kỳ. */
import type { Bootstrap } from "./types";
import { paymentDate } from "./chart-data";

export function apartmentFinancialRows(
  data: Pick<Bootstrap, "apartments" | "fees" | "invoices" | "donations">,
  period: string,
) {
  const fees = new Map(data.fees.map((fee) => [fee.id, fee]));
  const amounts = new Map<
    number,
    {
      total: number;
      paid: number;
      debt: number;
      contributions: number;
    }
  >();
  for (const invoice of data.invoices) {
    const fee = fees.get(invoice.feeId);
    if (!fee || fee.period !== period) continue;
    const row = amounts.get(invoice.apartmentId) ?? {
      total: 0,
      paid: 0,
      debt: 0,
      contributions: 0,
    };
    if (fee.mandatory) {
      row.total += invoice.amount;
      row.paid += Math.min(invoice.amount, invoice.paidAmount);
      row.debt += Math.max(0, invoice.amount - invoice.paidAmount);
    } else if (!data.donations) row.contributions += invoice.paidAmount;
    amounts.set(invoice.apartmentId, row);
  }
  for (const donation of data.donations ?? []) {
    if (paymentDate(donation.paidAt)?.slice(0, 7) !== period) continue;
    const row = amounts.get(donation.apartmentId) ?? {
      total: 0,
      paid: 0,
      debt: 0,
      contributions: 0,
    };
    row.contributions += donation.amount;
    amounts.set(donation.apartmentId, row);
  }
  return data.apartments
    .flatMap((apartment) => {
      const row = amounts.get(apartment.id);
      return row ? [{ ...apartment, ...row }] : [];
    })
    .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }));
}
