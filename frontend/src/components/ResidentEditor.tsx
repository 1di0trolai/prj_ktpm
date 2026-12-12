/* Thêm hoặc cập nhật cư dân, tình trạng cư trú và thông tin quê quán. */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import type { Apartment, Resident } from "../types";
import { api } from "../api";
import { errorMessage, today } from "../lib/format";
import countryCodes from "../data/country-codes.json";
import { Button, Modal } from "./ui";
import { SearchSelect } from "./SearchSelect";

type Province = {
  code: string;
  name: string;
  wards: { code: string; name: string }[];
};
const countryNames = new Intl.DisplayNames(["vi"], { type: "region" });
const countries = countryCodes
  .map((code) => ({ code, name: countryNames.of(code) || code }))
  .sort((a, b) =>
    a.code === "VN"
      ? -1
      : b.code === "VN"
        ? 1
        : a.name.localeCompare(b.name, "vi"),
  );

export function ResidentEditor({
  resident,
  apartments,
  onClose,
  onSaved,
}: {
  resident?: Resident;
  apartments: Apartment[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [values, setValues] = useState({
      fullName: resident?.fullName ?? "",
      apartmentId: resident?.apartmentId ?? apartments[0]?.id ?? "",
      dateOfBirth: resident?.dateOfBirth ?? "",
      gender: resident?.gender ?? "MALE",
      identityNumber: resident?.identityNumber ?? "",
      phone: resident?.phone ?? "",
      relationship: resident?.relationship ?? "",
      isHouseholder: resident?.isHouseholder ?? false,
      status: resident?.status ?? "PERMANENT",
      hometownCountryCode: resident?.hometownCountryCode || "VN",
      hometownProvince: resident?.hometownProvince ?? "",
      hometownWard: resident?.hometownWard ?? "",
      hometownDetail: resident?.hometownDetail ?? "",
      reason: "",
    }),
    [editHometown, setEditHometown] = useState(
      !resident || Boolean(resident.hometownCountryCode),
    ),
    [provinces, setProvinces] = useState<Province[]>([]),
    [geographyError, setGeographyError] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.BASE_URL}geography/vietnam.json`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then((rows: Province[]) => setProvinces(rows))
      .catch(() => {
        if (!controller.signal.aborted) setGeographyError(true);
      });
    return () => controller.abort();
  }, []);
  const vietnam = values.hometownCountryCode === "VN",
    wards =
      provinces.find((province) => province.name === values.hometownProvince)
        ?.wards ?? [];
  const change = (name: keyof typeof values, value: string | boolean) =>
    setValues((current) => ({ ...current, [name]: value }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !apartments.length) return;
    setBusy(true);
    setError("");
    try {
      await api.save("residents", resident?.id, {
        ...values,
        apartmentId: Number(values.apartmentId),
        identityNumber: values.identityNumber || null,
        ...(editHometown
          ? {}
          : {
              hometown: resident?.hometown ?? "",
              hometownCountryCode: "",
              hometownProvince: "",
              hometownWard: "",
              hometownDetail: "",
            }),
      });
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      return;
    }
    onClose();
    try {
      await onSaved();
    } catch {
      /* Main view exposes reload errors. */
    }
  }
  return (
    <Modal
      title={resident ? "Chỉnh sửa cư dân" : "Thêm cư dân"}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`${id}-name`}>
                Họ và tên <span className="required">*</span>
              </label>
              <input
                id={`${id}-name`}
                required
                maxLength={120}
                autoComplete="name"
                value={values.fullName}
                onChange={(e) => change("fullName", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-apartment`}>
                Căn hộ <span className="required">*</span>
              </label>
              <SearchSelect
                id={`${id}-apartment`}
                required
                disabled={!apartments.length}
                value={String(values.apartmentId)}
                options={apartments.map((a) => ({
                  value: String(a.id),
                  label: `${a.code} · ${a.ownerName}`,
                }))}
                onChange={(value) => change("apartmentId", value)}
              />
              {!apartments.length && (
                <small>Chưa có căn hộ trong danh mục.</small>
              )}
            </div>
            <div className="field">
              <label htmlFor={`${id}-dob`}>
                Ngày sinh <span className="required">*</span>
              </label>
              <input
                id={`${id}-dob`}
                type="date"
                required
                max={today()}
                value={values.dateOfBirth}
                onChange={(e) => change("dateOfBirth", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-gender`}>
                Giới tính <span className="required">*</span>
              </label>
              <SearchSelect
                id={`${id}-gender`}
                value={values.gender}
                required
                options={[
                  { value: "MALE", label: "Nam" },
                  { value: "FEMALE", label: "Nữ" },
                  { value: "OTHER", label: "Khác" },
                ]}
                onChange={(value) => change("gender", value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-identity`}>
                Số CCCD / hộ chiếu / giấy tờ
              </label>
              <input
                id={`${id}-identity`}
                maxLength={30}
                value={values.identityNumber}
                onChange={(e) => change("identityNumber", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-phone`}>Số điện thoại</label>
              <input
                id={`${id}-phone`}
                type="tel"
                autoComplete="tel"
                maxLength={30}
                value={values.phone}
                onChange={(e) => change("phone", e.target.value)}
              />
            </div>
            <fieldset className="hometown-fields full">
              <legend>Quê quán</legend>
              {editHometown ? (
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor={`${id}-country`}>
                      Quốc gia / vùng lãnh thổ{" "}
                      <span className="required">*</span>
                    </label>
                    <SearchSelect
                      id={`${id}-country`}
                      value={values.hometownCountryCode}
                      required
                      options={countries.map((c) => ({
                        value: c.code,
                        label: c.name,
                      }))}
                      onChange={(value) =>
                        setValues((v) => ({
                          ...v,
                          hometownCountryCode: value,
                          hometownProvince: "",
                          hometownWard: "",
                          hometownDetail: "",
                        }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-province`}>
                      {vietnam ? "Tỉnh / thành phố" : "Thành phố / bang / vùng"}{" "}
                      <span className="required">*</span>
                    </label>
                    <SearchSelect
                      id={`${id}-province`}
                      required
                      allowCustom
                      options={
                        vietnam
                          ? provinces.map((p) => ({
                              value: p.name,
                              label: p.name,
                            }))
                          : []
                      }
                      value={values.hometownProvince}
                      onChange={(value) =>
                        setValues((v) => ({
                          ...v,
                          hometownProvince: value,
                          hometownWard: "",
                        }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-ward`}>
                      {vietnam ? "Xã / phường / đặc khu" : "Quận / địa phương"}
                    </label>
                    <SearchSelect
                      id={`${id}-ward`}
                      allowCustom
                      options={
                        vietnam
                          ? wards.map((w) => ({ value: w.name, label: w.name }))
                          : []
                      }
                      value={values.hometownWard}
                      onChange={(value) => change("hometownWard", value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${id}-detail`}>
                      Thôn / xóm / địa chỉ chi tiết
                    </label>
                    <input
                      id={`${id}-detail`}
                      maxLength={200}
                      value={values.hometownDetail}
                      onChange={(e) => change("hometownDetail", e.target.value)}
                    />
                  </div>
                  <small className="full">
                    {vietnam
                      ? "Chọn từ danh sách hoặc nhập địa danh đúng như trên giấy tờ. Thôn/xóm nhập trực tiếp."
                      : "Nhập địa danh theo giấy tờ của quốc gia đã chọn."}
                  </small>
                  {vietnam && geographyError && (
                    <small className="full">
                      Chưa tải được danh mục địa phương. Bạn vẫn có thể nhập đầy
                      đủ địa chỉ.
                    </small>
                  )}
                </div>
              ) : (
                <div className="legacy-hometown">
                  <p>{resident?.hometown || "Chưa có thông tin quê quán."}</p>
                  <Button
                    kind="secondary"
                    onClick={() => setEditHometown(true)}
                  >
                    Cập nhật quê quán
                  </Button>
                </div>
              )}
            </fieldset>
            <div className="field">
              <label htmlFor={`${id}-relationship`}>
                Quan hệ với chủ hộ <span className="required">*</span>
              </label>
              <input
                id={`${id}-relationship`}
                required
                maxLength={60}
                value={values.relationship}
                onChange={(e) => change("relationship", e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-status`}>
                Tình trạng cư trú <span className="required">*</span>
              </label>
              <SearchSelect
                id={`${id}-status`}
                value={values.status}
                required
                options={[
                  { value: "PERMANENT", label: "Thường trú" },
                  { value: "TEMPORARY", label: "Tạm trú" },
                ]}
                onChange={(value) => change("status", value)}
              />
            </div>
            <div className="field checkbox-field full">
              <label htmlFor={`${id}-head`}>Là chủ hộ</label>
              <input
                id={`${id}-head`}
                type="checkbox"
                checked={values.isHouseholder}
                onChange={(e) => change("isHouseholder", e.target.checked)}
              />
              <small>Mỗi căn hộ có tối đa một chủ hộ đang cư trú.</small>
            </div>
            {(!resident ||
              Number(values.apartmentId) !== resident.apartmentId) && (
              <div className="field full">
                <label htmlFor={`${id}-reason`}>
                  Lý do / ghi chú {resident ? "chuyển căn" : "chuyển đến"}
                </label>
                <textarea
                  id={`${id}-reason`}
                  rows={2}
                  maxLength={500}
                  value={values.reason}
                  disabled={busy}
                  onChange={(e) => change("reason", e.target.value)}
                />
              </div>
            )}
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
          <Button
            type="submit"
            icon={Check}
            loading={busy}
            disabled={!apartments.length}
          >
            Lưu thông tin
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
