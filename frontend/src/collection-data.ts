/* Gộp các khoản thanh toán thành phiếu thu và tổng hợp xếp hạng quyên góp theo hộ. */
import type { Bootstrap } from "./types";
import type { CollectionReceipt, Donation } from "./collection-types";
import { paymentMonth } from "./lib/format";

export function collectionReceipts(
  data: Bootstrap,
  period: string,
): CollectionReceipt[] {
  const invoices = new Map(
    data.invoices.map((invoice) => [invoice.id, invoice]),
  );
  const fees = new Map(data.fees.map((fee) => [fee.id, fee]));
  const groups = new Map<string, CollectionReceipt>();
  for (const payment of data.payments) {
    if (paymentMonth(payment.paidAt) !== period) continue;
    const invoice = invoices.get(payment.invoiceId);
    const fee = invoice && fees.get(invoice.feeId);
    if (!invoice || !fee?.mandatory || fee.type === "CONTRIBUTION") continue;
    // Một lần thu hóa đơn gộp tạo nhiều thanh toán nhưng chỉ trình bày một phiếu thu.
    const key = payment.collectionId || `payment-${payment.id}`;
    const group = groups.get(key);
    if (group) {
      group.amount += payment.amount;
      group.payments.push(payment);
    } else {
      groups.set(key, {
        id: payment.id,
        collectionId: key,
        receiptNumber: payment.receiptNumber,
        apartmentId: invoice.apartmentId,
        amount: payment.amount,
        method: payment.method,
        payerName: payment.payerName,
        paidAt: payment.paidAt,
        collectorName: payment.collectorName,
        note: payment.note,
        payments: [payment],
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.paidAt.localeCompare(a.paidAt) || b.id - a.id,
  );
}

export function donationRanking(donations: Donation[], campaignId: number) {
  const households = new Map<
    number,
    { id: number; apartmentId: number; amount: number; count: number }
  >();
  for (const donation of donations) {
    if (donation.campaignId !== campaignId) continue;
    const row = households.get(donation.apartmentId) ?? {
      id: donation.apartmentId,
      apartmentId: donation.apartmentId,
      amount: 0,
      count: 0,
    };
    row.amount += donation.amount;
    row.count += 1;
    households.set(donation.apartmentId, row);
  }
  return [...households.values()].sort(
    (a, b) => b.amount - a.amount || a.apartmentId - b.apartmentId,
  );
}
