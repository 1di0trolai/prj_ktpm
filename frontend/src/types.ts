/* Khai báo dữ liệu nghiệp vụ trao đổi giữa giao diện và API của hệ thống. */
export interface User {
  id: number;
  username: string;
  fullName: string;
  email: string;
  role: string;
}
export interface Apartment {
  id: number;
  code: string;
  floor: number;
  apartmentType: "STANDARD" | "PRESIDENTIAL";
  area: number;
  ownerName: string;
  phone: string;
  status: "OCCUPIED" | "VACANT";
}
export interface Resident {
  id: number;
  apartmentId: number;
  fullName: string;
  dateOfBirth: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  identityNumber: string | null;
  phone: string;
  relationship: string;
  hometown: string;
  hometownCountryCode: string;
  hometownProvince: string;
  hometownWard: string;
  hometownDetail: string;
  isHouseholder: boolean;
  status: "PERMANENT" | "TEMPORARY";
}
export interface ResidencyEvent {
  id: number;
  residentId: number;
  type: "MOVE_IN" | "MOVE_OUT";
  occurredOn: string;
  residentName: string;
  apartmentId: number;
  apartmentCode: string;
  reason: string;
}
export interface Vehicle {
  id: number;
  apartmentId: number;
  type: "MOTORBIKE" | "CAR";
  plate: string;
  ownerName: string;
  brand: string;
}
export interface Fee {
  id: number;
  name: string;
  type:
    | "SERVICE"
    | "MANAGEMENT"
    | "CONTRIBUTION"
    | "PARKING"
    | "ELECTRICITY"
    | "WATER"
    | "INTERNET";
  calculation:
    "AREA" | "FIXED" | "VEHICLE" | "MANUAL" | "METERED" | "SUBSCRIPTION";
  unitPrice: number;
  period: string;
  dueDate: string;
  mandatory: boolean;
  description: string;
  active: boolean;
}
export interface Invoice {
  id: number;
  feeId: number;
  apartmentId: number;
  amount: number;
  paidAmount: number;
  status: "UNPAID" | "PARTIAL" | "PAID";
  billingDetails?: string;
}
export interface Payment {
  id: number;
  invoiceId: number;
  amount: number;
  method: "CASH" | "BANK_TRANSFER";
  payerName: string;
  paidAt: string;
  note: string;
  receiptNumber: string;
  collectorName: string;
  collectionId?: string;
}
export interface Bootstrap {
  user: User;
  apartments: Apartment[];
  residents: Resident[];
  residencyEvents: ResidencyEvent[];
  vehicles: Vehicle[];
  fees: Fee[];
  invoices: Invoice[];
  payments: Payment[];
  campaigns?: import("./collection-types").DonationCampaign[];
  donations?: import("./collection-types").Donation[];
}
export interface AuthResponse {
  token: string;
  user: User;
}
