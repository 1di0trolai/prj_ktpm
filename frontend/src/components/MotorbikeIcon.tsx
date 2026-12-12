/* Vẽ biểu tượng xe máy dùng trong danh sách và số liệu phương tiện. */
import { createLucideIcon } from "lucide-react";

export const MotorbikeIcon = createLucideIcon("Motorbike", [
  ["circle", { cx: "5", cy: "17", r: "3", key: "rear-wheel" }],
  ["circle", { cx: "19", cy: "17", r: "3", key: "front-wheel" }],
  ["path", { d: "M5 17h8l3-7h-6l-2 3H5", key: "body" }],
  ["path", { d: "m15 6 1 4 3 7M15 6h3M6 10h4", key: "handlebar-seat" }],
]);
