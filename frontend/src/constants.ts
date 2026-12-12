/* Định nghĩa điều hướng, nhãn trạng thái và quy tắc lựa chọn loại khoản thu. */
import {
  type LucideIcon,
  LayoutDashboard,
  Building2,
  Users,
  Wallet,
  CreditCard,
  CarFront,
} from "lucide-react";
import type { Fee, Resident } from "./types";

export type Page =
  | "overview"
  | "apartments"
  | "residents"
  | "fees"
  | "payments"
  | "vehicles"
  | "account";

export const navigation: {
  id: Page;
  label: string;
  icon: LucideIcon;
  caption: string;
}[] = [
  {
    id: "overview",
    label: "Tổng quan",
    icon: LayoutDashboard,
    caption: "Hiện trạng tòa nhà, thu phí và công nợ",
  },
  {
    id: "apartments",
    label: "Căn hộ",
    icon: Building2,
    caption: "Thông tin căn hộ, chủ sở hữu và tình trạng sử dụng",
  },
  {
    id: "residents",
    label: "Cư dân",
    icon: Users,
    caption: "Hồ sơ cư dân và lịch sử biến động cư trú",
  },
  {
    id: "fees",
    label: "Khoản thu",
    icon: Wallet,
    caption: "Thiết lập khoản thu, đơn giá và kỳ áp dụng",
  },
  {
    id: "payments",
    label: "Thu phí",
    icon: CreditCard,
    caption: "Theo dõi hóa đơn, thu tiền và công nợ",
  },
  {
    id: "vehicles",
    label: "Phương tiện",
    icon: CarFront,
    caption: "Đăng ký và quản lý phương tiện của cư dân",
  },
];

export const feeTypes: Record<Fee["type"], string> = {
  SERVICE: "Phí dịch vụ",
  MANAGEMENT: "Phí quản lý",
  CONTRIBUTION: "Đóng góp tự nguyện",
  PARKING: "Phí gửi xe",
  ELECTRICITY: "Tiền điện",
  WATER: "Tiền nước",
  INTERNET: "Internet",
};

export const calculations: Record<Fee["calculation"], string> = {
  AREA: "Theo diện tích (m²)",
  FIXED: "Mức đề xuất",
  VEHICLE: "Theo phương tiện",
  MANUAL: "Theo hóa đơn thực tế",
  METERED: "Theo chỉ số công tơ",
  SUBSCRIPTION: "Theo gói internet đã đăng ký",
};

export const calculationFor: Record<Fee["type"], Fee["calculation"]> = {
  SERVICE: "AREA",
  MANAGEMENT: "AREA",
  CONTRIBUTION: "FIXED",
  PARKING: "VEHICLE",
  ELECTRICITY: "MANUAL",
  WATER: "MANUAL",
  INTERNET: "MANUAL",
};

export const residentStatuses: Record<Resident["status"], string> = {
  PERMANENT: "Thường trú",
  TEMPORARY: "Tạm trú",
};

export const eventTypes: Record<string, string> = {
  MOVE_IN: "Chuyển đến",
  MOVE_OUT: "Chuyển đi",
};
