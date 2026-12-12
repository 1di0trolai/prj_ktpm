/* Chuẩn hóa cách nhập và hiển thị chỉ số điện nước theo định dạng Việt Nam. */
const quantityFormatter = new Intl.NumberFormat("vi-VN", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

export const utilityQuantity = (value: number) =>
  quantityFormatter.format(value);

// Vietnamese notation: dots group thousands; a comma separates decimals.
export function parseUtilityQuantity(value: string): number {
  const text = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{0,3})?$/.test(text)) return NaN;
  const number = Number(text.replaceAll(".", "").replace(",", "."));
  return number <= 999999999999 ? number : NaN;
}
