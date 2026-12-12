/* Thêm hoặc chỉnh sửa khoản thu và các thông tin áp dụng theo kỳ. */
import { MonthPicker } from "./MonthPicker";
import type { Fee } from "../types";
import { useState, useId, type FormEvent } from "react";
import { calculationFor, feeTypes } from "../constants";
import { api } from "../api";
import { errorMessage, options } from "../lib/format";
import { Modal, Button } from "./ui";
import { SearchSelect } from "./SearchSelect";
import { ShieldCheck, Check } from "lucide-react";

export function FeeEditor({
  fee,
  period,
  onClose,
  onSaved,
}: {
  fee?: Fee;
  period: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [type, setType] = useState<Fee["type"]>(fee?.type || "SERVICE"),
    [name, setName] = useState(fee?.name || ""),
    [unitPrice, setPrice] = useState(String(fee?.unitPrice ?? 5000)),
    [billingPeriod, setPeriod] = useState(fee?.period || period),
    [dueDate, setDueDate] = useState(fee?.dueDate || `${period}-28`),
    [description, setDescription] = useState(fee?.description || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId();
  const calculation = calculationFor[type];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.save("fees", fee?.id, {
        name,
        type,
        calculation,
        unitPrice:
          calculation === "MANUAL" || calculation === "VEHICLE"
            ? 0
            : Number(unitPrice),
        period: billingPeriod,
        dueDate,
        mandatory: true,
        description,
        active: true,
      });
    } catch (f) {
      setError(errorMessage(f));
      setBusy(false);
      return;
    }
    onClose();
    try {
      await onSaved();
    } catch {
      /* main view offers retry */
    }
  }
  return (
    <Modal
      title={fee ? "Chỉnh sửa khoản thu" : "Tạo khoản thu"}
      description={
        fee
          ? "Lưu sẽ tính lại hóa đơn chưa thu và xóa số tiền thu hộ đã nhập."
          : "Hệ thống lập hóa đơn cho các căn hộ đang sử dụng khi lưu khoản thu."
      }
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <div className="field full">
              <label htmlFor={`${id}-name`}>
                Tên khoản thu <span className="required">*</span>
              </label>
              <input
                id={`${id}-name`}
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-type`}>Nhóm khoản thu</label>
              <SearchSelect
                id={`${id}-type`}
                value={type}
                options={options(feeTypes).filter((option) =>
                  fee && ["ELECTRICITY", "WATER", "INTERNET"].includes(fee.type)
                    ? option.value === fee.type
                    : ![
                        "ELECTRICITY",
                        "WATER",
                        "INTERNET",
                        "CONTRIBUTION",
                      ].includes(option.value),
                )}
                onChange={(next) => {
                  setType(next as Fee["type"]);
                  if (!fee) setPrice(next === "MANAGEMENT" ? "7000" : "5000");
                }}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-period`}>Kỳ áp dụng</label>
              <MonthPicker
                id={`${id}-period`}
                label="Kỳ áp dụng"
                required
                value={billingPeriod}
                onChange={setPeriod}
                disabled={busy}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-due`}>Hạn thanh toán</label>
              <input
                id={`${id}-due`}
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
            {(calculation === "AREA" || calculation === "FIXED") && (
              <div className="field">
                <label htmlFor={`${id}-price`}>
                  {calculation === "AREA"
                    ? "Đơn giá (VNĐ / m²)"
                    : "Mức thu (VNĐ)"}
                </label>
                <input
                  id={`${id}-price`}
                  type="number"
                  min="0"
                  max="999999999999"
                  step="1"
                  required
                  value={unitPrice}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
            )}
            <div className="field full">
              <label htmlFor={`${id}-desc`}>Mô tả</label>
              <textarea
                id={`${id}-desc`}
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <div className="form-info">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              {calculation === "AREA"
                ? "Tiền phí = diện tích căn hộ × đơn giá. Dịch vụ: 2.500–16.500 ₫/m²; quản lý: từ 7.000 ₫/m²."
                : calculation === "VEHICLE"
                  ? "Xe máy 70.000 ₫/tháng; ô tô 1.200.000 ₫/tháng, tính theo phương tiện đang đăng ký."
                  : calculation === "MANUAL"
                    ? "Hóa đơn khởi tạo số tiền 0. Nhập số tiền nhà cung cấp thông báo cho từng căn hộ tại màn hình Thu phí."
                    : "Số tiền hóa đơn được tính theo đơn giá đã khai báo."}
            </span>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" icon={Check} loading={busy}>
            {fee ? "Lưu thay đổi" : "Tạo khoản thu"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
