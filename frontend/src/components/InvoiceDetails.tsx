/* Hiển thị số tiền hóa đơn và các chi tiết cách tính đã được chốt. */
import type { Fee, Invoice } from "../types";
import { billingSections } from "../lib/billing-details";
import {
  due,
  invoiceLabel,
  money,
  periodName,
  displayDate,
} from "../lib/format";
import { Button, Modal } from "./ui";

export function InvoiceDetails({
  invoice,
  fee,
  apartmentCode,
  onClose,
}: {
  invoice: Invoice;
  fee?: Fee;
  apartmentCode: string;
  onClose: () => void;
}) {
  const sections = billingSections(invoice.billingDetails);
  return (
    <Modal
      title={invoiceLabel(invoice)}
      description={`Căn ${apartmentCode} · ${fee?.name ?? "Khoản thu"}${fee ? ` · ${periodName(fee.period)}` : ""}`}
      onClose={onClose}
      wide
    >
      <div className="form-body invoice-breakdown">
        {fee && (
          <p>
            Hạn thanh toán: <strong>{displayDate(fee.dueDate)}</strong>
          </p>
        )}
        {sections.length ? (
          sections.map((section) => (
            <section key={section.title}>
              <h3>{section.title}</h3>
              <dl>
                {section.rows.map((row, index) => (
                  <div key={index}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))
        ) : (
          <p>
            {fee?.calculation === "MANUAL"
              ? "Hóa đơn kỳ cũ được lập theo số tiền thông báo; không có bản ghi chỉ số hoặc gói cước."
              : "Hóa đơn được tính theo cấu hình khoản thu của kỳ."}
          </p>
        )}
        <dl className="invoice-breakdown-totals">
          <div>
            <dt>
              {fee?.mandatory ? "Số tiền phải thu" : "Mức đóng góp đề xuất"}
            </dt>
            <dd>{money(invoice.amount)}</dd>
          </div>
          <div>
            <dt>Đã thu</dt>
            <dd>{money(invoice.paidAmount)}</dd>
          </div>
          {fee?.mandatory && (
            <div>
              <dt>Còn phải thu</dt>
              <dd>{money(due(invoice))}</dd>
            </div>
          )}
        </dl>
      </div>
      <footer className="dialog-footer">
        <Button kind="secondary" onClick={onClose}>
          Đóng
        </Button>
      </footer>
    </Modal>
  );
}
