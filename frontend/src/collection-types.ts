/* Khai báo kiểu dữ liệu hóa đơn gộp, phiếu thu, mục quyên góp và lượt đóng góp. */
import type { Payment } from "./types";

export interface HouseholdBillItem {
  invoiceId: number;
  feeId: number;
  name: string;
  type: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  billingDetails: string;
  dueDate: string;
}

export interface HouseholdBill {
  billNumber: string;
  apartmentId: number;
  apartmentCode: string;
  period: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  remaining: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  items: HouseholdBillItem[];
}

export interface DonationCampaign {
  id: number;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
}

export interface Donation {
  id: number;
  campaignId: number;
  apartmentId: number;
  amount: number;
  method: "CASH" | "BANK_TRANSFER";
  payerName: string;
  paidAt: string;
  note: string;
  receiptNumber: string;
  collectorName: string;
}

export interface CollectionReceipt {
  id: number;
  collectionId: string;
  receiptNumber: string;
  apartmentId: number;
  amount: number;
  method: Payment["method"];
  payerName: string;
  paidAt: string;
  collectorName: string;
  note: string;
  payments: Payment[];
}
