/* Ghi chỉ số điện nước, quản lý công tơ và biểu giá, phát hành phí theo kỳ. */
import { MonthPicker } from "./components/MonthPicker";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  Droplets,
  Eye,
  Gauge,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Trash2,
  Zap,
} from "lucide-react";
import { request } from "./api";
import type { Apartment } from "./types";
import type {
  BatchView,
  BillingSetup,
  UtilityMeter,
  UtilityTariff,
  UtilityType,
} from "./billing-types";
import {
  apartmentOptions,
  BillingField,
  BillingLoading,
  BillingNotice,
  lastDay,
  nextPeriod,
  utilityLabel,
  utilityUnit,
  type BillingProps,
} from "./billing-helpers";
import {
  displayDate,
  errorMessage,
  matches,
  money,
  num,
  periodName,
} from "./lib/format";
import { SearchSelect } from "./components/SearchSelect";
import { parseUtilityQuantity, utilityQuantity } from "./lib/utility-quantity";
import {
  Badge,
  Button,
  Empty,
  IconButton,
  Modal,
  Table,
} from "./components/ui";

export function UtilityBilling({
  apartments,
  period,
  onPublished,
  fees = [],
}: BillingProps) {
  const [type, setType] = useState<UtilityType>("ELECTRICITY"),
    [billingPeriod, setPeriod] = useState(period),
    [setup, setSetup] = useState<BillingSetup | null>(null),
    [view, setView] = useState<BatchView | null>(null),
    [values, setValues] = useState<Record<number, string>>({}),
    [tariffId, setTariffId] = useState(""),
    [dueDate, setDueDate] = useState(lastDay(period)),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [reload, setReload] = useState(0),
    [settings, setSettings] = useState(false),
    [editingBatch, setEditingBatch] = useState(false),
    [query, setQuery] = useState(""),
    [floor, setFloor] = useState("ALL"),
    [onlyMissing, setOnlyMissing] = useState(false),
    [previewed, setPreviewed] = useState(false),
    [confirmPublish, setConfirmPublish] = useState(false),
    [acknowledged, setAcknowledged] = useState(false),
    id = useId();
  const cache = useRef<{
    reload: number;
    setup: Promise<BillingSetup> | null;
    batches: Map<string, Promise<BatchView[]>>;
  }>({ reload, setup: null, batches: new Map() });

  const published = view?.batch.status === "PUBLISHED";
  const dirty = Boolean(
    view?.readings.some(
      (row) =>
        ((values[row.meterId] ?? "") === ""
          ? null
          : parseUtilityQuantity(values[row.meterId])) !== row.currentValue,
    ),
  );
  function accept(next: BatchView) {
    const previous = cache.current.batches.get(next.batch.period);
    if (previous)
      cache.current.batches.set(
        next.batch.period,
        previous.then((batches) => [
          ...batches.filter((batch) => batch.batch.type !== next.batch.type),
          next,
        ]),
      );
    setView(next);
    setValues(
      Object.fromEntries(
        next.readings.map((row) => [
          row.meterId,
          row.currentValue == null ? "" : utilityQuantity(row.currentValue),
        ]),
      ),
    );
    setDueDate(next.batch.dueDate);
    setTariffId(String(next.batch.tariffId));
  }
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setSuccess("");
    setPreviewed(false);
    setConfirmPublish(false);
    if (cache.current.reload !== reload)
      cache.current = { reload, setup: null, batches: new Map() };
    const cached = cache.current;
    const setupRequest = (cached.setup ??=
      request<BillingSetup>("/billing/setup"));
    let batchesRequest = cached.batches.get(billingPeriod);
    if (!batchesRequest) {
      batchesRequest = request<BatchView[]>(
        `/billing/utility-batches?period=${encodeURIComponent(billingPeriod)}`,
      );
      cached.batches.set(billingPeriod, batchesRequest);
    }
    Promise.all([setupRequest, batchesRequest])
      .then(([nextSetup, batches]) => {
        if (!active) return;
        setSetup(nextSetup);
        const current = batches.find((batch) => batch.batch.type === type);
        if (current) accept(current);
        else {
          setView(null);
          setValues({});
          setDueDate(lastDay(billingPeriod));
          const tariffs = nextSetup.tariffs
            .filter(
              (tariff) =>
                tariff.type === type &&
                tariff.effectiveFrom <= `${billingPeriod}-01`,
            )
            .sort(
              (a, b) =>
                b.effectiveFrom.localeCompare(a.effectiveFrom) || b.id - a.id,
            );
          setTariffId(tariffs[0] ? String(tariffs[0].id) : "");
        }
      })
      .catch((failure: unknown) => {
        cached.setup = null;
        cached.batches.delete(billingPeriod);
        if (active) setError(errorMessage(failure));
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [type, billingPeriod, reload]);

  const tariffs = (setup?.tariffs ?? [])
    .filter(
      (tariff) =>
        tariff.type === type && tariff.effectiveFrom <= `${billingPeriod}-01`,
    )
    .sort(
      (a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom) || b.id - a.id,
    );
  const eligibleMeters = (setup?.meters ?? []).filter(
    (meter) =>
      meter.type === type &&
      meter.installedOn < `${nextPeriod(billingPeriod)}-01` &&
      (!meter.retiredOn || meter.retiredOn > `${billingPeriod}-01`),
  );
  const firstMeterPeriod = (setup?.meters ?? [])
    .filter((meter) => meter.type === type)
    .map((meter) => meter.installedOn.slice(0, 7))
    .sort()[0];
  const legacyFee = fees.find(
    (fee) =>
      fee.type === type &&
      fee.period === billingPeriod &&
      fee.calculation === "MANUAL",
  );
  const apartmentMap = useMemo(
    () => new Map(apartments.map((apartment) => [apartment.id, apartment])),
    [apartments],
  );
  const filteredRows = (view?.readings ?? [])
    .filter(
      (row) =>
        matches(
          query,
          row.apartmentCode,
          row.serial,
          apartmentMap.get(row.apartmentId)?.ownerName,
        ) &&
        (floor === "ALL" ||
          String(apartmentMap.get(row.apartmentId)?.floor) === floor) &&
        (!onlyMissing || (values[row.meterId] ?? "") === ""),
    )
    .sort(
      (a, b) =>
        a.apartmentCode.localeCompare(b.apartmentCode, "vi", {
          numeric: true,
        }) || a.meterId - b.meterId,
    );
  const missing = (view?.readings ?? []).filter(
    (row) => (values[row.meterId] ?? "") === "",
  ).length;
  const floors = [
    ...new Set(apartments.map((apartment) => apartment.floor)),
  ].sort((a, b) => a - b);
  const unit = utilityUnit(type);
  const label = utilityLabel(type);

  async function createBatch(event: FormEvent) {
    event.preventDefault();
    setBusy("create");
    setError("");
    try {
      const next = await request<BatchView>(
        "/billing/utility-batches",
        "POST",
        {
          type,
          period: billingPeriod,
          tariffId: Number(tariffId),
          dueDate,
        },
      );
      accept(next);
      setSuccess(
        "Đã mở kỳ ghi số. Chỉ số đầu kỳ được lấy từ dữ liệu công tơ đã chốt.",
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy("");
    }
  }
  async function updateBatch(event: FormEvent) {
    event.preventDefault();
    if (!view) return;
    setBusy("settings");
    setError("");
    try {
      accept(
        await request<BatchView>(
          `/billing/utility-batches/${view.batch.id}`,
          "PUT",
          { tariffId: Number(tariffId), dueDate },
        ),
      );
      setEditingBatch(false);
      setPreviewed(false);
      setSuccess("Đã cập nhật kỳ nháp. Xem trước lại trước khi phát hành.");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy("");
    }
  }
  async function persist() {
    if (!view) throw new Error("Chưa mở kỳ ghi số.");
    if (!dirty) return view;
    if (
      view.readings.some((row) => {
        const text = values[row.meterId] ?? "";
        const value = parseUtilityQuantity(text);
        return (
          text !== "" && (!Number.isFinite(value) || value < row.previousValue)
        );
      })
    )
      throw new Error(
        "Kiểm tra lại chỉ số mới. Dùng dấu phẩy cho phần thập phân và không nhập thấp hơn chỉ số đầu.",
      );
    const next = await request<BatchView>(
      `/billing/utility-batches/${view.batch.id}/readings`,
      "PUT",
      {
        readings: view.readings.map((row) => ({
          meterId: row.meterId,
          currentValue:
            (values[row.meterId] ?? "") === ""
              ? null
              : parseUtilityQuantity(values[row.meterId]),
        })),
      },
    );
    accept(next);
    return next;
  }
  async function save(preview: boolean) {
    if (!view) return;
    setBusy(preview ? "preview" : "save");
    setError("");
    setSuccess("");
    setPreviewed(false);
    try {
      await persist();
      if (preview) {
        const next = await request<BatchView>(
          `/billing/utility-batches/${view.batch.id}/preview`,
          "POST",
          {},
        );
        accept(next);
        setPreviewed(true);
        setAcknowledged(false);
        setSuccess(
          next.missingCount
            ? `Đã xem trước. Còn ${next.missingCount} công tơ chưa nhập chỉ số mới.`
            : "Đã tính tiền theo biểu giá. Kiểm tra kết quả trước khi phát hành hóa đơn.",
        );
      } else
        setSuccess(
          "Đã lưu nháp chỉ số. Chưa phát hành hóa đơn hoặc ghi nhận tiền thu.",
        );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy("");
    }
  }
  async function publish() {
    if (!view) return;
    setBusy("publish");
    setError("");
    try {
      const next = await request<BatchView>(
        `/billing/utility-batches/${view.batch.id}/publish`,
        "POST",
        {
          previewToken: view.previewToken,
          acknowledgeWarnings: acknowledged,
        },
      );
      accept(next);
      setConfirmPublish(false);
      setPreviewed(false);
      setSuccess(
        "Đã phát hành hóa đơn. Bạn có thể theo dõi và thu tiền tại trang Thu phí.",
      );
      await onPublished();
    } catch (failure) {
      setError(errorMessage(failure));
      setConfirmPublish(false);
    } finally {
      setBusy("");
    }
  }
  function focusNext(index: number) {
    const next = filteredRows[index + 1];
    if (next) document.getElementById(`${id}-reading-${next.meterId}`)?.focus();
  }

  return (
    <div className="billing-workspace">
      <div className="billing-control-bar">
        <div className="billing-segmented" aria-label="Loại dịch vụ">
          {(["ELECTRICITY", "WATER"] as UtilityType[]).map((item) => {
            const Icon = item === "ELECTRICITY" ? Zap : Droplets;
            return (
              <button
                type="button"
                key={item}
                aria-pressed={type === item}
                disabled={Boolean(busy) || dirty}
                onClick={() => setType(item)}
              >
                <Icon size={17} aria-hidden="true" />
                {item === "ELECTRICITY" ? "Tiền điện" : "Tiền nước"}
              </button>
            );
          })}
        </div>
        <BillingField label="Kỳ ghi số" htmlFor={`${id}-period`}>
          <MonthPicker
            id={`${id}-period`}
            label="Kỳ ghi số"
            required
            value={billingPeriod}
            onChange={setPeriod}
            disabled={Boolean(busy) || dirty}
          />
        </BillingField>
        {dirty && <span className="billing-unsaved">Có thay đổi chưa lưu</span>}
        <Button
          className="billing-settings-button"
          kind="secondary"
          icon={Settings2}
          onClick={() => setSettings(true)}
          disabled={loading || Boolean(busy) || dirty}
          title={dirty ? "Lưu nháp chỉ số trước khi mở thiết lập" : undefined}
        >
          Biểu giá & công tơ
        </Button>
      </div>
      {error && <BillingNotice tone="error">{error}</BillingNotice>}
      {success && <BillingNotice tone="success">{success}</BillingNotice>}
      {loading ? (
        <BillingLoading />
      ) : !setup ? (
        <Empty
          action={
            <Button
              kind="secondary"
              icon={RefreshCw}
              onClick={() => setReload((value) => value + 1)}
            >
              Tải lại
            </Button>
          }
        />
      ) : legacyFee && !view ? (
        <BillingNotice>
          <p>
            {periodName(billingPeriod)} đã có khoản thu {label} theo cách nhập
            số tiền cũ. Hóa đơn và các lần thanh toán được giữ nguyên tại trang
            Thu phí.
          </p>
          <Button
            kind="secondary"
            onClick={() => setPeriod(nextPeriod(billingPeriod))}
          >
            Sang {periodName(nextPeriod(billingPeriod)).toLocaleLowerCase("vi")}
          </Button>
        </BillingNotice>
      ) : !view ? (
        <section className="card billing-start-card">
          <div className="billing-start-icon">
            <Gauge size={28} aria-hidden="true" />
          </div>
          <h3>Mở kỳ ghi số {label}</h3>
          <p>
            Hệ thống lấy chỉ số đã chốt kỳ trước, áp dụng cho tất cả công tơ
            trong kỳ, kể cả căn hộ đang trống.
          </p>
          {!eligibleMeters.length && (
            <BillingNotice tone="warning">
              Chưa có công tơ {label} hoạt động trong kỳ này.
              {firstMeterPeriod && firstMeterPeriod > billingPeriod && (
                <Button
                  kind="secondary"
                  onClick={() => setPeriod(firstMeterPeriod)}
                >
                  Đến {periodName(firstMeterPeriod).toLocaleLowerCase("vi")}
                </Button>
              )}
            </BillingNotice>
          )}
          {!tariffs.length && (
            <BillingNotice tone="warning">
              Chưa có biểu giá {label} áp dụng từ đầu kỳ. Mở “Biểu giá & công
              tơ” để khai báo biểu giá thực tế của tòa nhà.
            </BillingNotice>
          )}
          <form onSubmit={createBatch}>
            <div className="billing-create-grid">
              <BillingField label="Biểu giá áp dụng" htmlFor={`${id}-tariff`}>
                <SearchSelect
                  id={`${id}-tariff`}
                  required
                  value={tariffId}
                  disabled={!tariffs.length || Boolean(busy)}
                  options={tariffs.map((tariff) => ({
                    value: String(tariff.id),
                    label: `${tariff.name} · từ ${displayDate(tariff.effectiveFrom)}`,
                  }))}
                  onChange={setTariffId}
                />
              </BillingField>
              <BillingField label="Hạn thanh toán" htmlFor={`${id}-due`}>
                <input
                  id={`${id}-due`}
                  type="date"
                  required
                  min={`${billingPeriod}-01`}
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  disabled={Boolean(busy)}
                />
              </BillingField>
              <Button
                type="submit"
                icon={Plus}
                loading={busy === "create"}
                disabled={!tariffId || !eligibleMeters.length}
              >
                Mở kỳ ghi số
              </Button>
            </div>
          </form>
        </section>
      ) : (
        <>
          <div className="billing-batch-summary">
            <div>
              <small>Kỳ ghi số</small>
              <strong>{periodName(view.batch.period)}</strong>
            </div>
            <div>
              <small>Biểu giá</small>
              <strong>{view.tariff.name}</strong>
            </div>
            <div>
              <small>Hạn thanh toán</small>
              <strong>{displayDate(view.batch.dueDate)}</strong>
            </div>
            <Badge tone={published ? "green" : "blue"}>
              {published ? "Đã phát hành" : "Bản nháp"}
            </Badge>
            {!published && (
              <Button
                kind="ghost"
                icon={Settings2}
                disabled={dirty || Boolean(busy)}
                onClick={() => {
                  setTariffId(String(view.batch.tariffId));
                  setDueDate(view.batch.dueDate);
                  setEditingBatch(true);
                }}
              >
                Sửa kỳ nháp
              </Button>
            )}
          </div>
          {published && (
            <BillingNotice>
              Đã chốt chỉ số và phát hành hóa đơn. Dữ liệu kỳ này được khóa để
              giữ nguyên cách tính tiền và chỉ số chuyển sang kỳ tiếp theo.
            </BillingNotice>
          )}
          <div className="card billing-reading-card">
            <div className="billing-table-toolbar">
              <div className="billing-search">
                <Search size={17} aria-hidden="true" />
                <input
                  aria-label="Tìm căn hộ, chủ sở hữu, mã công tơ"
                  placeholder="Tìm căn hộ, chủ sở hữu, công tơ…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="field billing-floor-filter">
                <SearchSelect
                  id={`${id}-floor`}
                  value={floor}
                  options={[
                    { value: "ALL", label: "Tất cả tầng" },
                    ...floors.map((value) => ({
                      value: String(value),
                      label: `Tầng ${value}`,
                    })),
                  ]}
                  onChange={setFloor}
                />
              </div>
              {!published && (
                <label className="billing-check">
                  <input
                    type="checkbox"
                    checked={onlyMissing}
                    onChange={(event) => setOnlyMissing(event.target.checked)}
                  />
                  Chỉ hiện chưa nhập
                </label>
              )}
            </div>
            <div
              className="billing-readings-scroll"
              role="region"
              aria-label={`Bảng chỉ số ${label}`}
              tabIndex={0}
            >
              <table className="billing-readings-table">
                <colgroup>
                  <col className="meter-column" />
                  <col className="previous-column" />
                  <col className="current-column" />
                  <col className="usage-column" />
                  <col className="amount-column" />
                  <col className="validation-column" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Căn hộ / công tơ</th>
                    <th scope="col">Chỉ số đầu ({unit})</th>
                    <th scope="col">Chỉ số mới ({unit})</th>
                    <th scope="col">Tiêu thụ ({unit})</th>
                    <th scope="col">Tiền sau thuế, phí</th>
                    <th scope="col">Kiểm tra</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row, index) => {
                    const current = values[row.meterId] ?? "";
                    const usage =
                      current === ""
                        ? null
                        : parseUtilityQuantity(current) - row.previousValue;
                    const invalid =
                      usage !== null && (usage < 0 || !Number.isFinite(usage));
                    return (
                      <tr
                        key={row.meterId}
                        className={
                          invalid || row.warning ? "billing-row-warning" : ""
                        }
                      >
                        <td>
                          <strong>Căn {row.apartmentCode}</strong>
                          <small>{row.serial}</small>
                        </td>
                        <td className="numeric">
                          {utilityQuantity(row.previousValue)}
                        </td>
                        <td className="numeric">
                          {published ? (
                            <span
                              aria-label={`Chỉ số mới công tơ ${row.serial}, căn ${row.apartmentCode}: ${row.currentValue == null ? "chưa nhập" : utilityQuantity(row.currentValue)} ${unit}`}
                            >
                              {row.currentValue == null
                                ? "—"
                                : utilityQuantity(row.currentValue)}
                            </span>
                          ) : (
                            <input
                              id={`${id}-reading-${row.meterId}`}
                              className="billing-reading-input"
                              aria-label={`Chỉ số mới công tơ ${row.serial}, căn ${row.apartmentCode}`}
                              aria-invalid={invalid}
                              type="text"
                              inputMode="decimal"
                              value={current}
                              disabled={published || Boolean(busy)}
                              placeholder="Chưa nhập"
                              onBlur={() => {
                                const number = parseUtilityQuantity(current);
                                if (Number.isFinite(number))
                                  setValues((previous) => ({
                                    ...previous,
                                    [row.meterId]: utilityQuantity(number),
                                  }));
                              }}
                              onChange={(event) => {
                                setValues((previous) => ({
                                  ...previous,
                                  [row.meterId]: event.target.value,
                                }));
                                setPreviewed(false);
                                setSuccess("");
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  focusNext(index);
                                }
                              }}
                            />
                          )}
                        </td>
                        <td className="numeric">
                          {usage == null || !Number.isFinite(usage)
                            ? "—"
                            : utilityQuantity(Number(usage.toFixed(3)))}
                        </td>
                        <td className="numeric">
                          {published || (previewed && !dirty) ? (
                            row.amount == null ? (
                              <span title="Một căn có nhiều công tơ: hệ thống cộng sản lượng trước khi áp bậc giá.">
                                {row.apartmentTotal == null
                                  ? "—"
                                  : money(row.apartmentTotal)}
                                <small>Tổng căn</small>
                              </span>
                            ) : (
                              money(row.amount)
                            )
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="billing-validation-cell">
                          {invalid ? (
                            <span className="billing-invalid">
                              {Number.isFinite(usage)
                                ? "Thấp hơn chỉ số đầu"
                                : "Chỉ số không hợp lệ"}
                            </span>
                          ) : row.warning && !dirty ? (
                            <span className="billing-warning-text">
                              <AlertTriangle size={14} aria-hidden="true" />
                              {row.warning}
                            </span>
                          ) : current === "" ? (
                            <span className="muted">Chưa nhập</span>
                          ) : (
                            <span className="billing-valid">
                              <Check size={14} aria-hidden="true" />
                              {usage === 0 ? "Không sử dụng" : "Đã nhập"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!filteredRows.length && (
                <Empty
                  title="Không có công tơ phù hợp"
                  description="Thử đổi bộ lọc hoặc từ khóa tìm kiếm."
                />
              )}
            </div>
          </div>
          <div className="billing-action-bar">
            <div className="billing-progress">
              <strong>
                {num(view.readings.length - missing)}/
                {num(view.readings.length)} công tơ đã nhập
              </strong>
              <small>
                {published || (previewed && !dirty)
                  ? `Tổng tiền trong kỳ: ${money(view.total)}`
                  : "Xem trước để tính tiền theo biểu giá."}
              </small>
            </div>
            {!published && (
              <div className="billing-actions">
                <Button
                  kind="secondary"
                  icon={Save}
                  onClick={() => void save(false)}
                  disabled={!dirty || Boolean(busy)}
                  loading={busy === "save"}
                >
                  Lưu nháp
                </Button>
                <Button
                  kind="secondary"
                  icon={Eye}
                  onClick={() => void save(true)}
                  disabled={Boolean(busy)}
                  loading={busy === "preview"}
                >
                  Xem trước
                </Button>
                <Button
                  icon={ClipboardCheck}
                  disabled={
                    Boolean(busy) ||
                    dirty ||
                    !previewed ||
                    !view.canPublish ||
                    missing > 0
                  }
                  onClick={() => setConfirmPublish(true)}
                >
                  Phát hành hóa đơn
                </Button>
              </div>
            )}
          </div>
          {previewed && view.warnings.length > 0 && (
            <BillingNotice tone="warning">
              <strong>Cần kiểm tra trước khi phát hành</strong>
              <ul>
                {view.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </BillingNotice>
          )}
        </>
      )}
      {editingBatch && view && (
        <Modal
          title="Điều chỉnh kỳ nháp"
          onClose={() => setEditingBatch(false)}
          locked={Boolean(busy)}
        >
          <form onSubmit={updateBatch}>
            <div className="form-body">
              <div className="form-grid">
                <BillingField
                  label="Biểu giá áp dụng"
                  htmlFor={`${id}-edit-tariff`}
                  full
                >
                  <SearchSelect
                    id={`${id}-edit-tariff`}
                    required
                    value={tariffId}
                    options={tariffs.map((tariff) => ({
                      value: String(tariff.id),
                      label: `${tariff.name} · từ ${displayDate(tariff.effectiveFrom)}`,
                    }))}
                    onChange={setTariffId}
                    disabled={Boolean(busy)}
                  />
                </BillingField>
                <BillingField
                  label="Hạn thanh toán"
                  htmlFor={`${id}-edit-due`}
                  full
                >
                  <input
                    id={`${id}-edit-due`}
                    type="date"
                    required
                    min={`${billingPeriod}-01`}
                    value={dueDate}
                    onChange={(event) => setDueDate(event.target.value)}
                    disabled={Boolean(busy)}
                  />
                </BillingField>
              </div>
              {error && <BillingNotice tone="error">{error}</BillingNotice>}
            </div>
            <footer className="dialog-footer">
              <Button
                kind="secondary"
                onClick={() => setEditingBatch(false)}
                disabled={Boolean(busy)}
              >
                Hủy
              </Button>
              <Button type="submit" loading={busy === "settings"}>
                Lưu kỳ nháp
              </Button>
            </footer>
          </form>
        </Modal>
      )}
      {settings && setup && (
        <UtilitySettings
          type={type}
          period={billingPeriod}
          apartments={apartments}
          setup={setup}
          onClose={() => {
            setSettings(false);
            setReload((value) => value + 1);
          }}
          onChanged={async () => {
            const next = await request<BillingSetup>("/billing/setup");
            setSetup(next);
          }}
        />
      )}
      {confirmPublish && view && (
        <Modal
          title={`Phát hành hóa đơn tiền ${label}`}
          onClose={() => setConfirmPublish(false)}
          locked={Boolean(busy)}
        >
          <div className="form-body billing-publish-summary">
            <p>
              {periodName(view.batch.period)} ·{" "}
              {new Set(view.readings.map((row) => row.apartmentId)).size} căn hộ
            </p>
            <strong className="billing-publish-total">
              {money(view.total)}
            </strong>
            <p>
              Hệ thống chốt chỉ số và lập hóa đơn cho từng căn hộ. Sau khi phát
              hành, kỳ ghi số này không thể sửa.
            </p>
            {view.warnings.length > 0 && (
              <>
                <BillingNotice tone="warning">
                  <ul>
                    {view.warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </BillingNotice>
                <label className="billing-check">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                  />
                  Tôi đã kiểm tra và xác nhận các cảnh báo.
                </label>
              </>
            )}
          </div>
          <footer className="dialog-footer">
            <Button
              kind="secondary"
              onClick={() => setConfirmPublish(false)}
              disabled={Boolean(busy)}
            >
              Hủy
            </Button>
            <Button
              icon={ClipboardCheck}
              loading={busy === "publish"}
              disabled={view.warnings.length > 0 && !acknowledged}
              onClick={() => void publish()}
            >
              Xác nhận phát hành
            </Button>
          </footer>
        </Modal>
      )}
    </div>
  );
}

function UtilitySettings({
  type,
  period,
  apartments,
  setup,
  onClose,
  onChanged,
}: {
  type: UtilityType;
  period: string;
  apartments: Apartment[];
  setup: BillingSetup;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState("tariffs"),
    [editor, setEditor] = useState<"tariff" | "meter" | null>(null),
    [details, setDetails] = useState<UtilityTariff | null>(null),
    [tierIndex, setTierIndex] = useState(0),
    [pageSize, setPageSize] = useState(4),
    [name, setName] = useState(""),
    [effectiveFrom, setEffectiveFrom] = useState(`${period}-01`),
    [tiers, setTiers] = useState([{ upperLimit: "", unitPrice: "" }]),
    [vat, setVat] = useState("0"),
    [other, setOther] = useState("0"),
    [apartmentId, setApartmentId] = useState(
      String(apartmentOptions(apartments)[0]?.value ?? ""),
    ),
    [serial, setSerial] = useState(""),
    [initialReading, setInitialReading] = useState(""),
    [installedOn, setInstalledOn] = useState(`${period}-01`),
    [retiring, setRetiring] = useState<UtilityMeter | null>(null),
    [retiredOn, setRetiredOn] = useState(`${period}-01`),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [query, setQuery] = useState(""),
    id = useId();
  const label = utilityLabel(type),
    unit = utilityUnit(type);
  const tableSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = tableSlot.current;
    if (!element) return;
    const fit = () => {
      const height = element.getBoundingClientRect().height;
      const cards = window.innerWidth <= 620;
      if (height)
        setPageSize(
          Math.max(
            1,
            Math.min(
              8,
              Math.floor((height - (cards ? 56 : 100)) / (cards ? 156 : 68)),
            ),
          ),
        );
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tab, error, success]);
  const apartmentsById = new Map(
    apartments.map((apartment) => [apartment.id, apartment]),
  );
  const tariffs = setup.tariffs
    .filter((tariff) => tariff.type === type)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const meters = setup.meters
    .filter(
      (meter) =>
        meter.type === type &&
        matches(
          query,
          meter.serial,
          apartmentsById.get(meter.apartmentId)?.code,
        ),
    )
    .sort((a, b) =>
      (apartmentsById.get(a.apartmentId)?.code ?? "").localeCompare(
        apartmentsById.get(b.apartmentId)?.code ?? "",
        "vi",
        { numeric: true },
      ),
    );
  async function mutate(path: string, body: unknown, method = "POST") {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await request(path, method, body);
      await onChanged();
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function saveTariff(event: FormEvent) {
    event.preventDefault();
    const invalidTier = tiers.findIndex(
      (tier, index) =>
        tier.unitPrice.trim() === "" ||
        !Number.isInteger(Number(tier.unitPrice)) ||
        Number(tier.unitPrice) < 0 ||
        (index < tiers.length - 1 &&
          (!Number.isFinite(parseUtilityQuantity(tier.upperLimit)) ||
            parseUtilityQuantity(tier.upperLimit) <=
              (index ? parseUtilityQuantity(tiers[index - 1].upperLimit) : 0))),
    );
    if (invalidTier >= 0) {
      setTierIndex(invalidTier);
      setError(
        `Kiểm tra giới hạn và đơn giá bậc ${invalidTier + 1}. Giới hạn dùng dấu phẩy cho phần thập phân và phải tăng dần.`,
      );
      return;
    }
    if (
      await mutate("/billing/tariffs", {
        type,
        name,
        effectiveFrom,
        tiers: tiers.map((tier, index) => ({
          upperLimit:
            index === tiers.length - 1
              ? null
              : parseUtilityQuantity(tier.upperLimit),
          unitPrice: Number(tier.unitPrice),
        })),
        vatPercent: Number(vat),
        otherFeePercent: Number(other),
      })
    ) {
      setName("");
      setEditor(null);
      setSuccess(
        "Đã thêm phiên bản biểu giá. Hóa đơn và kỳ ghi số trước đó giữ nguyên biểu giá đã chốt.",
      );
    }
  }
  async function saveMeter(event: FormEvent) {
    event.preventDefault();
    if (!Number.isFinite(parseUtilityQuantity(initialReading))) {
      setError(
        "Chỉ số khi lắp không hợp lệ. Dùng dấu phẩy cho phần thập phân.",
      );
      return;
    }
    if (
      await mutate("/billing/meters", {
        type,
        apartmentId: Number(apartmentId),
        serial,
        initialReading: parseUtilityQuantity(initialReading),
        installedOn,
      })
    ) {
      setSerial("");
      setInitialReading("");
      setEditor(null);
      setSuccess("Đã đăng ký công tơ và chỉ số gốc.");
    }
  }
  return (
    <Modal
      title={`Thiết lập tiền ${label}`}
      onClose={onClose}
      wide
      locked={busy}
      className="utility-settings-dialog"
    >
      <div
        className="billing-settings-tabs"
        role="group"
        aria-label="Thiết lập điện nước"
      >
        <button
          type="button"
          aria-pressed={tab === "tariffs"}
          onClick={() => {
            setTab("tariffs");
            setQuery("");
            setError("");
            setSuccess("");
          }}
        >
          Biểu giá
        </button>
        <button
          type="button"
          aria-pressed={tab === "meters"}
          onClick={() => {
            setTab("meters");
            setQuery("");
            setError("");
            setSuccess("");
          }}
        >
          Công tơ ({setup.meters.filter((meter) => meter.type === type).length})
        </button>
      </div>
      <div className="utility-settings-body">
        {error && !editor && !retiring && (
          <BillingNotice tone="error">{error}</BillingNotice>
        )}
        {success && <BillingNotice tone="success">{success}</BillingNotice>}
        <div className="utility-settings-toolbar">
          <h3>
            {tab === "tariffs" ? "Biểu giá đã khai báo" : "Danh sách công tơ"}
          </h3>
          <Button
            icon={Plus}
            onClick={() => {
              setError("");
              setEditor(tab === "tariffs" ? "tariff" : "meter");
            }}
          >
            {tab === "tariffs" ? "Thêm biểu giá" : "Đăng ký công tơ"}
          </Button>
        </div>
        {tab === "meters" && (
          <div className="billing-search">
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Tìm công tơ"
              placeholder="Tìm căn hộ, mã công tơ…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        )}
        <div
          ref={tableSlot}
          className={`utility-settings-table ${tab === "tariffs" ? "utility-tariffs-table" : "utility-meters-table"}`}
        >
          {tab === "tariffs" ? (
            <Table
              key="tariffs"
              rows={tariffs}
              pageSize={pageSize}
              emptyTitle="Chưa có biểu giá"
              emptyDescription="Thêm biểu giá để mở kỳ ghi số."
              columns={[
                {
                  key: "name",
                  title: "Biểu giá",
                  render: (tariff) => (
                    <strong title={tariff.name}>{tariff.name}</strong>
                  ),
                },
                {
                  key: "effective",
                  title: "Có hiệu lực từ",
                  render: (tariff) => displayDate(tariff.effectiveFrom),
                },
                {
                  key: "vat",
                  title: "Thuế GTGT",
                  className: "numeric",
                  render: (tariff) => `${num(tariff.vatPercent)}%`,
                },
                {
                  key: "other",
                  title: "Phí khác",
                  className: "numeric",
                  render: (tariff) => `${num(tariff.otherFeePercent)}%`,
                },
                {
                  key: "action",
                  title: "Thao tác",
                  render: (tariff) => (
                    <Button
                      kind="ghost"
                      icon={Eye}
                      onClick={() => setDetails(tariff)}
                    >
                      Bậc giá
                    </Button>
                  ),
                },
              ]}
            />
          ) : (
            <Table
              key="meters"
              rows={meters}
              pageSize={pageSize}
              emptyTitle="Không có công tơ phù hợp"
              columns={[
                {
                  key: "apartment",
                  title: "Căn hộ",
                  render: (meter) =>
                    apartmentsById.get(meter.apartmentId)?.code ?? "—",
                },
                {
                  key: "serial",
                  title: "Công tơ",
                  render: (meter) => (
                    <>
                      <strong>{meter.serial}</strong>
                      <small>
                        Chỉ số gốc: {utilityQuantity(meter.initialReading)}{" "}
                        {unit}
                      </small>
                    </>
                  ),
                },
                {
                  key: "dates",
                  title: "Thời gian sử dụng",
                  render: (meter) => (
                    <>
                      {displayDate(meter.installedOn)}
                      <small>
                        {meter.retiredOn
                          ? `Ngừng từ ${displayDate(meter.retiredOn)}`
                          : "Chưa kết thúc"}
                      </small>
                    </>
                  ),
                },
                {
                  key: "action",
                  title: "Thao tác",
                  render: (meter) =>
                    !meter.retiredOn && (
                      <Button
                        kind="ghost"
                        disabled={busy}
                        onClick={() => {
                          setRetiring(meter);
                          setRetiredOn(`${period}-01`);
                          setError("");
                        }}
                      >
                        Kết thúc
                      </Button>
                    ),
                },
              ]}
            />
          )}
        </div>
      </div>
      <footer className="dialog-footer">
        <Button kind="secondary" onClick={onClose} disabled={busy}>
          Đóng thiết lập
        </Button>
      </footer>
      {editor && (
        <Modal
          title={
            editor === "tariff"
              ? `Thêm biểu giá tiền ${label}`
              : `Đăng ký công tơ ${label}`
          }
          onClose={() => setEditor(null)}
          locked={busy}
          wide
          className="utility-editor-dialog"
        >
          {editor === "tariff" ? (
            <form onSubmit={saveTariff}>
              <div className="form-body utility-editor-body">
                <div className="form-grid">
                  <BillingField label="Tên biểu giá" htmlFor={`${id}-name`}>
                    <input
                      id={`${id}-name`}
                      required
                      maxLength={120}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                  <BillingField
                    label="Có hiệu lực từ"
                    htmlFor={`${id}-effective`}
                    hint="Biểu giá phải có hiệu lực từ đầu kỳ ghi số."
                  >
                    <input
                      id={`${id}-effective`}
                      type="date"
                      required
                      value={effectiveFrom}
                      onChange={(event) => setEffectiveFrom(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                </div>
                <div className="billing-tiers">
                  <div
                    className="billing-tier-picker"
                    role="group"
                    aria-label="Chọn bậc giá"
                  >
                    {tiers.map((_, index) => (
                      <button
                        type="button"
                        key={index}
                        aria-pressed={tierIndex === index}
                        onClick={() => setTierIndex(index)}
                      >
                        Bậc {index + 1}
                      </button>
                    ))}
                  </div>
                  <div className="billing-tier-labels">
                    <span>Bậc</span>
                    <span>Đến tổng sản lượng ({unit})</span>
                    <span>Đơn giá (đ/{unit})</span>
                    <span />
                  </div>
                  {tiers.map(
                    (tier, index) =>
                      tierIndex === index && (
                        <div className="billing-tier" key={index}>
                          <strong>{index + 1}</strong>
                          {index === tiers.length - 1 ? (
                            <span className="billing-open-tier">
                              Phần còn lại
                            </span>
                          ) : (
                            <input
                              aria-label={`Giới hạn bậc ${index + 1} (${unit})`}
                              type="text"
                              inputMode="decimal"
                              required
                              value={tier.upperLimit}
                              onChange={(event) =>
                                setTiers((current) =>
                                  current.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          upperLimit: event.target.value,
                                        }
                                      : item,
                                  ),
                                )
                              }
                              disabled={busy}
                            />
                          )}
                          <input
                            aria-label={`Đơn giá bậc ${index + 1}`}
                            type="number"
                            step="1"
                            min="0"
                            max="999999999999"
                            required
                            value={tier.unitPrice}
                            onChange={(event) =>
                              setTiers((current) =>
                                current.map((item, itemIndex) =>
                                  itemIndex === index
                                    ? { ...item, unitPrice: event.target.value }
                                    : item,
                                ),
                              )
                            }
                            disabled={busy}
                          />
                          <IconButton
                            icon={Trash2}
                            label={`Bỏ bậc ${index + 1}`}
                            disabled={busy || tiers.length === 1}
                            onClick={() => {
                              setTiers((current) =>
                                current.filter(
                                  (_, itemIndex) => itemIndex !== index,
                                ),
                              );
                              setTierIndex(Math.max(0, index - 1));
                            }}
                          />
                        </div>
                      ),
                  )}
                  <Button
                    kind="ghost"
                    icon={Plus}
                    disabled={busy || tiers.length >= 10}
                    onClick={() => {
                      setTiers((current) => [
                        ...current,
                        { upperLimit: "", unitPrice: "" },
                      ]);
                      setTierIndex(tiers.length);
                    }}
                  >
                    Thêm bậc giá
                  </Button>
                </div>
                <div className="form-grid">
                  <BillingField label="Thuế GTGT (%)" htmlFor={`${id}-vat`}>
                    <input
                      id={`${id}-vat`}
                      type="number"
                      required
                      min="0"
                      max="100"
                      step="0.01"
                      value={vat}
                      onChange={(event) => setVat(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                  <BillingField
                    label="Phí khác (%)"
                    htmlFor={`${id}-other`}
                    hint="Tính trên tiền trước thuế, độc lập với thuế GTGT."
                  >
                    <input
                      id={`${id}-other`}
                      type="number"
                      required
                      min="0"
                      max="100"
                      step="0.01"
                      value={other}
                      onChange={(event) => setOther(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                </div>
              </div>
              <footer className="dialog-footer">
                <Button
                  kind="secondary"
                  onClick={() => setEditor(null)}
                  disabled={busy}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  icon={Plus}
                  loading={busy}
                  disabled={false}
                >
                  Lưu biểu giá mới
                </Button>
              </footer>
            </form>
          ) : (
            <form onSubmit={saveMeter}>
              <div className="form-body utility-editor-body">
                <div className="form-grid">
                  <BillingField label="Căn hộ" htmlFor={`${id}-apartment`}>
                    <SearchSelect
                      id={`${id}-apartment`}
                      value={apartmentId}
                      options={apartmentOptions(apartments)}
                      required
                      disabled={busy || !apartments.length}
                      onChange={setApartmentId}
                    />
                  </BillingField>
                  <BillingField
                    label="Mã / số công tơ"
                    htmlFor={`${id}-serial`}
                  >
                    <input
                      id={`${id}-serial`}
                      required
                      maxLength={60}
                      value={serial}
                      onChange={(event) => setSerial(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                  <BillingField
                    label={`Chỉ số khi lắp (${unit})`}
                    htmlFor={`${id}-initial`}
                  >
                    <input
                      id={`${id}-initial`}
                      type="text"
                      inputMode="decimal"
                      required
                      value={initialReading}
                      onChange={(event) =>
                        setInitialReading(event.target.value)
                      }
                      onBlur={() => {
                        const number = parseUtilityQuantity(initialReading);
                        if (Number.isFinite(number))
                          setInitialReading(utilityQuantity(number));
                      }}
                      disabled={busy}
                    />
                  </BillingField>
                  <BillingField
                    label="Ngày bắt đầu sử dụng"
                    htmlFor={`${id}-installed`}
                  >
                    <input
                      id={`${id}-installed`}
                      type="date"
                      required
                      value={installedOn}
                      onChange={(event) => setInstalledOn(event.target.value)}
                      disabled={busy}
                    />
                  </BillingField>
                </div>
              </div>
              <footer className="dialog-footer">
                <Button
                  kind="secondary"
                  onClick={() => setEditor(null)}
                  disabled={busy}
                >
                  Hủy
                </Button>
                <Button
                  type="submit"
                  icon={Plus}
                  loading={busy}
                  disabled={!apartmentId}
                >
                  Đăng ký công tơ
                </Button>
              </footer>
            </form>
          )}
          {error && (
            <div className="utility-editor-error">
              <BillingNotice tone="error">{error}</BillingNotice>
            </div>
          )}
        </Modal>
      )}
      {details && (
        <Modal
          title={`Bậc giá: ${details.name}`}
          onClose={() => setDetails(null)}
          className="utility-tariff-detail-dialog"
          wide
        >
          <div className="form-body">
            <TariffCard tariff={details} unit={unit} />
          </div>
          <footer className="dialog-footer">
            <Button kind="secondary" onClick={() => setDetails(null)}>
              Đóng bậc giá
            </Button>
          </footer>
        </Modal>
      )}
      {retiring && (
        <Modal
          title={`Kết thúc công tơ ${retiring.serial}`}
          onClose={() => setRetiring(null)}
          locked={busy}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                await mutate(
                  `/billing/meters/${retiring.id}`,
                  { retiredOn },
                  "PUT",
                )
              ) {
                setRetiring(null);
                setSuccess(
                  "Đã kết thúc công tơ. Lịch sử công tơ và chỉ số vẫn được giữ.",
                );
              }
            }}
          >
            <div className="form-body">
              <BillingField
                label="Ngày đầu tiên ngừng sử dụng"
                htmlFor={`${id}-retired`}
                hint="Công tơ mới có thể bắt đầu từ ngày này. Lưu chỉ số cuối của công tơ cũ trong kỳ thay thế."
              >
                <input
                  id={`${id}-retired`}
                  type="date"
                  min={retiring.installedOn}
                  required
                  value={retiredOn}
                  onChange={(event) => setRetiredOn(event.target.value)}
                  disabled={busy}
                />
              </BillingField>
              {error && <BillingNotice tone="error">{error}</BillingNotice>}
            </div>
            <footer className="dialog-footer">
              <Button
                kind="secondary"
                onClick={() => setRetiring(null)}
                disabled={busy}
              >
                Hủy
              </Button>
              <Button type="submit" loading={busy}>
                Lưu ngày kết thúc
              </Button>
            </footer>
          </form>
        </Modal>
      )}
    </Modal>
  );
}

function TariffCard({ tariff, unit }: { tariff: UtilityTariff; unit: string }) {
  let tiers: { upperLimit: number | null; unitPrice: number }[] = [];
  try {
    tiers = JSON.parse(tariff.tiersJson);
  } catch {
    /* show metadata if stored tiers are unavailable */
  }
  return (
    <article className="billing-tariff-card">
      <div>
        <strong>{tariff.name}</strong>
        <small>
          Từ {displayDate(tariff.effectiveFrom)} · GTGT {num(tariff.vatPercent)}
          % · Phí khác {num(tariff.otherFeePercent)}%
        </small>
      </div>
      <div className="billing-tier-summary">
        {tiers.map((tier, index) => (
          <span key={index}>
            {index === 0 ? "0" : num(tiers[index - 1].upperLimit ?? 0)}–
            {tier.upperLimit == null ? "trở lên" : num(tier.upperLimit)} {unit}:{" "}
            <strong>{money(tier.unitPrice)}</strong>
          </span>
        ))}
      </div>
    </article>
  );
}
