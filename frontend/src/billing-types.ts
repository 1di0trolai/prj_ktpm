/* Khai báo kiểu dữ liệu cho biểu giá, công tơ, kỳ ghi số và đăng ký internet. */
export type UtilityType = "ELECTRICITY" | "WATER";
export interface TariffTier {
  upperLimit: number | null;
  unitPrice: number;
}
export interface UtilityTariff {
  id: number;
  type: UtilityType;
  name: string;
  effectiveFrom: string;
  tiersJson: string;
  vatPercent: number;
  otherFeePercent: number;
}
export interface UtilityMeter {
  id: number;
  apartmentId: number;
  type: UtilityType;
  serial: string;
  initialReading: number;
  installedOn: string;
  retiredOn: string | null;
}
export interface UtilityBatch {
  id: number;
  type: UtilityType;
  period: string;
  tariffId: number;
  dueDate: string;
  status: "DRAFT" | "PUBLISHED";
  feeId: number | null;
}
export interface ReadingView {
  id: number;
  meterId: number;
  apartmentId: number;
  apartmentCode: string;
  serial: string;
  previousValue: number;
  currentValue: number | null;
  usage: number | null;
  previousUsage: number | null;
  amount: number | null;
  apartmentTotal?: number;
  warning: string | null;
}
export interface BatchView {
  batch: UtilityBatch;
  tariff: UtilityTariff;
  readings: ReadingView[];
  total: number;
  missingCount: number;
  warnings: string[];
  previewToken: string;
  canPublish: boolean;
}
export interface InternetPlan {
  id: number;
  name: string;
  provider: string;
  termMonths: number;
  monthlyPrice?: number | null;
  cyclePrice?: number | null;
  description: string;
  active: boolean;
}
export interface InternetSubscription {
  id: number;
  apartmentId: number;
  planId: number;
  planName: string;
  provider: string;
  termMonths: number;
  monthlyPrice?: number | null;
  cyclePrice?: number | null;
  startDate: string;
  endDate: string | null;
}
export interface BillingSetup {
  tariffs: UtilityTariff[];
  meters: UtilityMeter[];
  internetPlans: InternetPlan[];
  internetSubscriptions: InternetSubscription[];
}
export interface InternetPreview {
  period: string;
  dueDate: string;
  rows: {
    apartmentId: number;
    apartmentCode: string;
    planNames: string;
    providers: string;
    cycles: number;
    days: number;
    amount: number;
    issuedAmount: number;
    pendingAmount: number;
  }[];
  total: number;
  issuedTotal: number;
  pendingTotal: number;
  previewToken: string;
  published: boolean;
  feeId: number | null;
}
