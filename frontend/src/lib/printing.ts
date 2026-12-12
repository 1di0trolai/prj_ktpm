/* Tạo cửa sổ chứng từ in và thông báo thu phí với nội dung được mã hóa an toàn. */
import { billingSections } from "./billing-details";
import {
  displayDate,
  today,
  periodName,
  invoiceLabel,
  money,
  due,
} from "./format";
import type { Bootstrap, Invoice } from "../types";

export const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export function printDocument(title: string, body: string) {
  const win = window.open("", "_blank", "width=900,height=1000");
  if (!win)
    throw new Error(
      "Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên.",
    );
  win.opener = null;
  win.document.write(
    `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:15px/1.8 Arial,sans-serif;color:#172b45;margin:45px}header{display:flex;justify-content:space-between;border-bottom:2px solid #172b45;padding-bottom:20px;margin-bottom:28px}h1{text-align:center;font-size:25px;letter-spacing:1px;margin:35px 0 20px}h2{margin:0;font-size:21px}p{margin:8px 0}.right{text-align:right}.muted{color:#65758b}table{width:100%;border-collapse:collapse;margin:25px 0}td,th{padding:12px 10px;border-bottom:1px solid #dce3ee;text-align:left}th{background:#f5f7fb}tfoot{font-weight:bold}footer{display:flex;justify-content:space-around;text-align:center;margin-top:55px;min-height:120px}.stamp{text-align:center;font-size:12px;color:#65758b;margin-top:25px}button{background:#2764e7;color:white;border:0;padding:11px 18px;border-radius:6px;cursor:pointer}@media print{body{margin:12mm}button{display:none}}</style></head><body><button onclick="window.print()">In chứng từ</button><header><div><h2>BlueMoon</h2><span>Ban quản lý chung cư BlueMoon</span></div><div class="right muted">Quản lý cư dân & thu phí<br>Ngày lập: ${escapeHtml(displayDate(today()))}</div></header>${body}<div class="stamp">Chứng từ xuất từ hệ thống quản lý BlueMoon.</div></body></html>`,
  );
  win.document.close();
  win.focus();
}

export function printNotice(i: Invoice, d: Bootstrap) {
  const a = d.apartments.find((x) => x.id === i.apartmentId),
    f = d.fees.find((x) => x.id === i.feeId)!;
  const details = billingSections(i.billingDetails)
    .map(
      (section) =>
        `<h3>${escapeHtml(section.title)}</h3><table><tbody>${section.rows.map((row) => `<tr><td>${escapeHtml(row.label)}</td><td class="right">${escapeHtml(row.value)}</td></tr>`).join("")}</tbody></table>`,
    )
    .join("");
  printDocument(
    `Thông báo ${invoiceLabel(i)}`,
    `<h1>THÔNG BÁO ${f.mandatory ? "THU PHÍ" : "ĐÓNG GÓP"}</h1><p class="right">${escapeHtml(invoiceLabel(i))}</p><p>Kính gửi: <b>${escapeHtml(a?.ownerName || "Cư dân")}</b> — Căn hộ <b>${escapeHtml(a?.code)}</b></p><p>Kỳ áp dụng: <b>${escapeHtml(periodName(f.period))}</b></p><p>Hạn thanh toán: <b>${escapeHtml(displayDate(f.dueDate))}</b></p><table><thead><tr><th>Khoản thu</th><th class="right">${f.mandatory ? "Số tiền" : "Mức đề xuất"}</th></tr></thead><tbody><tr><td>${escapeHtml(f.name)}</td><td class="right">${escapeHtml(money(i.amount))}</td></tr></tbody><tfoot><tr><td>Đã thanh toán / đóng góp</td><td class="right">${escapeHtml(money(i.paidAmount))}</td></tr>${f.mandatory ? `<tr><td>Còn phải thu</td><td class="right">${escapeHtml(money(due(i)))}</td></tr>` : ""}</tfoot></table>${details}<p>${escapeHtml(f.description)}</p><p>${f.mandatory ? (i.amount === 0 && f.calculation === "MANUAL" ? "Hóa đơn kỳ cũ đang chờ cập nhật số tiền thực tế." : "Trân trọng cảm ơn quý cư dân đã phối hợp thanh toán.") : "Đây là khoản đóng góp tự nguyện. Cư dân chủ động lựa chọn số tiền đóng góp."}</p><footer><div></div><div><b>BAN QUẢN LÝ CHUNG CƯ</b></div></footer>`,
  );
}
