/* Tạo bản in thông báo hóa đơn căn hộ và phiếu thu gồm nhiều khoản thanh toán. */
import type { Bootstrap } from "../types";
import type { CollectionReceipt, HouseholdBill } from "../collection-types";
import { billingSections } from "./billing-details";
import { displayDate, money, periodName } from "./format";
import { escapeHtml as html, printDocument } from "./printing";

export function printHouseholdNotice(bill: HouseholdBill, data: Bootstrap) {
  const apartment = data.apartments.find(
    (item) => item.id === bill.apartmentId,
  );
  const rows = bill.items
    .map(
      (item) =>
        `<tr><td>${html(item.name)}</td><td class="right">${html(money(item.amount))}</td><td class="right">${html(money(item.paidAmount))}</td><td class="right">${html(money(item.remaining))}</td></tr>`,
    )
    .join("");
  const details = bill.items
    .map((item) => {
      const sections = billingSections(item.billingDetails);
      if (!sections.length) return "";
      return `<h2>${html(item.name)}</h2>${sections.map((section) => `<h3>${html(section.title)}</h3><table><tbody>${section.rows.map((row) => `<tr><td>${html(row.label)}</td><td class="right">${html(row.value)}</td></tr>`).join("")}</tbody></table>`).join("")}`;
    })
    .join("");
  printDocument(
    `Thông báo ${bill.billNumber}`,
    `<h1>THÔNG BÁO THU PHÍ CĂN HỘ</h1><p class="right">Số: <b>${html(bill.billNumber)}</b></p><p>Căn hộ: <b>${html(bill.apartmentCode)}</b> — Chủ sở hữu: <b>${html(apartment?.ownerName || "—")}</b></p><p>Kỳ áp dụng: <b>${html(periodName(bill.period))}</b> — Hạn thanh toán: <b>${html(displayDate(bill.dueDate))}</b></p><table><thead><tr><th>Khoản thu</th><th class="right">Phải thu</th><th class="right">Đã thu</th><th class="right">Còn phải thu</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td>Tổng cộng</td><td class="right">${html(money(bill.amount))}</td><td class="right">${html(money(bill.paidAmount))}</td><td class="right">${html(money(bill.remaining))}</td></tr></tfoot></table>${details}<p>Trân trọng cảm ơn quý cư dân đã phối hợp thanh toán.</p><footer><div></div><div><b>BAN QUẢN LÝ CHUNG CƯ</b></div></footer>`,
  );
}

export function printCollectionReceipt(
  receipt: CollectionReceipt,
  data: Bootstrap,
) {
  const apartment = data.apartments.find(
    (item) => item.id === receipt.apartmentId,
  );
  const rows = receipt.payments
    .map((payment) => {
      const invoice = data.invoices.find(
        (item) => item.id === payment.invoiceId,
      );
      const fee = data.fees.find((item) => item.id === invoice?.feeId);
      return `<tr><td>${html(fee?.name || "Khoản thu")}${fee ? ` — ${html(periodName(fee.period))}` : ""}</td><td class="right">${html(money(payment.amount))}</td></tr>`;
    })
    .join("");
  printDocument(
    `Phiếu thu ${receipt.receiptNumber}`,
    `<h1>PHIẾU THU</h1><p class="right">Số: <b>${html(receipt.receiptNumber)}</b></p><p>Căn hộ: <b>${html(apartment?.code || "—")}</b></p><p>Người nộp tiền: <b>${html(receipt.payerName)}</b></p><p>Ngày thu: <b>${html(displayDate(receipt.paidAt))}</b> — Hình thức: <b>${receipt.method === "CASH" ? "Tiền mặt" : "Chuyển khoản"}</b></p><table><thead><tr><th>Nội dung thanh toán</th><th class="right">Số tiền thực nhận</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td>Tổng tiền đã nhận</td><td class="right">${html(money(receipt.amount))}</td></tr></tfoot></table><p>Ghi chú: ${html(receipt.note || "—")}</p><footer><div><b>Người nộp tiền</b><br><span class="muted">(Ký, ghi rõ họ tên)</span><p>${html(receipt.payerName)}</p></div><div><b>Người thu tiền</b><br><span class="muted">(Ký, ghi rõ họ tên)</span><p>${html(receipt.collectorName)}</p></div></footer>`,
  );
}
