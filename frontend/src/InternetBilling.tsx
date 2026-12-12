/* Quản lý gói internet, đăng ký sử dụng và phát hành cước theo chu kỳ đã đăng ký. */
import { MonthPicker } from "./components/MonthPicker";
import {
  useEffect,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  ClipboardCheck,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Wifi,
} from "lucide-react";
import { request } from "./api";
import type { Apartment } from "./types";
import type {
  BillingSetup,
  InternetPlan,
  InternetPreview,
  InternetSubscription,
} from "./billing-types";
import {
  apartmentOptions,
  BillingField,
  BillingLoading,
  BillingNotice,
  lastDay,
  nextPeriod,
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
import {
  Badge,
  Button,
  Empty,
  IconButton,
  Modal,
  Table,
} from "./components/ui";

function cyclePrice(plan: {
  cyclePrice?: number | null;
  monthlyPrice?: number | null;
  termMonths: number;
}) {
  return plan.cyclePrice ?? (plan.monthlyPrice ?? 0) * plan.termMonths;
}
function planOption(plan: InternetPlan) {
  const name = plan.name.replace(/\s*·\s*(?:1|3|6|12)\s*tháng\s*$/u, "");
  return `${plan.provider} · ${name} · ${plan.termMonths} tháng`;
}

export function InternetBilling({
  apartments,
  period,
  onPublished,
  fees = [],
}: BillingProps) {
  const [billingPeriod, setPeriod] = useState(period),
    [dueDate, setDueDate] = useState(lastDay(period)),
    [setup, setSetup] = useState<BillingSetup | null>(null),
    [preview, setPreview] = useState<InternetPreview | null>(null),
    [settings, setSettings] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [query, setQuery] = useState(""),
    [confirmPublish, setConfirmPublish] = useState(false),
    [reload, setReload] = useState(0),
    id = useId();
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    request<BillingSetup>("/billing/setup")
      .then((next) => active && setSetup(next))
      .catch((failure: unknown) => active && setError(errorMessage(failure)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [reload]);
  const subscriptions = (setup?.internetSubscriptions ?? []).filter(
    (subscription) =>
      subscription.startDate < `${nextPeriod(billingPeriod)}-01` &&
      (!subscription.endDate || subscription.endDate > `${billingPeriod}-01`),
  );
  const earliestStart = (setup?.internetSubscriptions ?? [])
    .map((subscription) => subscription.startDate.slice(0, 7))
    .sort()[0];
  const legacyFee = fees.find(
    (fee) =>
      fee.type === "INTERNET" &&
      fee.period === billingPeriod &&
      fee.calculation === "MANUAL",
  );
  const subscribedApartments = new Set(
    subscriptions.map((subscription) => subscription.apartmentId),
  ).size;
  const canPreview = Boolean(setup?.internetSubscriptions.length);
  function changePeriod(next: string) {
    if (!next) return;
    setPeriod(next);
    setDueDate(lastDay(next));
    setPreview(null);
    setError("");
    setSuccess("");
  }
  async function loadPreview() {
    setBusy("preview");
    setError("");
    setSuccess("");
    setPreview(null);
    try {
      const next = await request<InternetPreview>(
        `/billing/internet-preview?period=${encodeURIComponent(billingPeriod)}&dueDate=${encodeURIComponent(dueDate)}`,
      );
      setPreview(next);
      setSuccess(
        next.published
          ? "Khoản thu internet của kỳ này đã được phát hành. Kết quả dưới đây là dữ liệu đã chốt."
          : next.rows.length
            ? "Đã tính các chu kỳ đến hạn trong kỳ. Phần đã phát hành được giữ nguyên; chỉ phần chưa phát hành sẽ tạo hóa đơn mới."
            : "Không có chu kỳ internet đến hạn trong kỳ này. Các gói dài hạn chỉ thu khi bắt đầu chu kỳ mới.",
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy("");
    }
  }
  async function publish() {
    if (!preview || preview.pendingTotal <= 0) return;
    setBusy("publish");
    setError("");
    try {
      const next = await request<InternetPreview>(
        "/billing/internet-publish",
        "POST",
        { period: billingPeriod, dueDate, previewToken: preview.previewToken },
      );
      setPreview(next);
      setConfirmPublish(false);
      setSuccess(
        "Đã phát hành hóa đơn internet. Bạn có thể theo dõi và thu tiền tại trang Thu phí.",
      );
      await onPublished();
    } catch (failure) {
      setError(errorMessage(failure));
      setConfirmPublish(false);
    } finally {
      setBusy("");
    }
  }
  const rows = (preview?.rows ?? [])
    .filter((row) =>
      matches(query, row.apartmentCode, row.planNames, row.providers),
    )
    .map((row) => ({ ...row, id: row.apartmentId }))
    .sort((a, b) =>
      a.apartmentCode.localeCompare(b.apartmentCode, "vi", { numeric: true }),
    );
  return (
    <div className="billing-workspace">
      <div className="billing-heading">
        <div>
          <h2>Internet thu hộ nhà cung cấp</h2>
          <p>Thu trọn chu kỳ 1, 3, 6 hoặc 12 tháng theo gói của từng căn hộ.</p>
        </div>
        <Button
          kind="secondary"
          icon={Settings2}
          onClick={() => setSettings(true)}
          disabled={loading || Boolean(busy)}
        >
          Gói cước & đăng ký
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
      ) : (
        <>
          <form
            className="card billing-internet-controls"
            onSubmit={(event) => {
              event.preventDefault();
              void loadPreview();
            }}
          >
            <BillingField label="Kỳ thu cước" htmlFor={`${id}-period`}>
              <MonthPicker
                id={`${id}-period`}
                label="Kỳ thu cước"
                required
                value={billingPeriod}
                onChange={changePeriod}
                disabled={Boolean(busy)}
              />
            </BillingField>
            <BillingField label="Hạn thanh toán" htmlFor={`${id}-due`}>
              <input
                id={`${id}-due`}
                type="date"
                required
                min={`${billingPeriod}-01`}
                value={dueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setPreview(null);
                  setSuccess("");
                }}
                disabled={Boolean(busy)}
              />
            </BillingField>
            <Button
              type="submit"
              kind="secondary"
              icon={Eye}
              loading={busy === "preview"}
              disabled={Boolean(busy) || Boolean(legacyFee) || !canPreview}
            >
              Xem trước kỳ cước
            </Button>
          </form>
          {legacyFee ? (
            <BillingNotice>
              <p>
                {periodName(billingPeriod)} đã có khoản thu internet theo cách
                nhập số tiền cũ. Hóa đơn và các lần thanh toán được giữ nguyên
                tại trang Thu phí.
              </p>
              <Button
                kind="secondary"
                onClick={() => changePeriod(nextPeriod(billingPeriod))}
              >
                Sang{" "}
                {periodName(nextPeriod(billingPeriod)).toLocaleLowerCase("vi")}
              </Button>
            </BillingNotice>
          ) : (
            <>
              <div className="billing-internet-stats">
                <div className="card">
                  <Wifi size={21} aria-hidden="true" />
                  <div>
                    <small>Căn có đăng ký trong kỳ</small>
                    <strong>{num(subscribedApartments)}</strong>
                  </div>
                </div>
                <div className="card">
                  <ClipboardCheck size={21} aria-hidden="true" />
                  <div>
                    <small>Tổng cước đến hạn trong kỳ</small>
                    <strong>
                      {preview ? money(preview.total) : "Chưa xem trước"}
                    </strong>
                    {preview && (
                      <small className="billing-internet-issued">
                        Đã phát hành: {money(preview.issuedTotal)}
                        <br />
                        Chờ phát hành: {money(preview.pendingTotal)}
                      </small>
                    )}
                  </div>
                </div>
              </div>
              {(!canPreview ||
                (earliestStart && earliestStart > billingPeriod)) && (
                <BillingNotice tone="warning">
                  <p>
                    Chưa có căn hộ đăng ký internet trong kỳ này. Mở “Gói cước &
                    đăng ký” để khai báo hoặc chọn kỳ phù hợp.
                  </p>
                  {earliestStart && earliestStart > billingPeriod && (
                    <Button
                      kind="secondary"
                      onClick={() => changePeriod(earliestStart)}
                    >
                      Đến {periodName(earliestStart).toLocaleLowerCase("vi")}
                    </Button>
                  )}
                </BillingNotice>
              )}
              {preview ? (
                <>
                  <div className="card billing-internet-preview">
                    <div className="billing-table-toolbar">
                      <div className="billing-search">
                        <Search size={17} aria-hidden="true" />
                        <input
                          aria-label="Tìm căn hộ, gói cước"
                          placeholder="Tìm căn hộ, gói cước…"
                          value={query}
                          onChange={(event) => setQuery(event.target.value)}
                        />
                      </div>
                      <Badge tone={preview.published ? "green" : "blue"}>
                        {preview.published
                          ? "Đã phát hành"
                          : "Kết quả xem trước"}
                      </Badge>
                    </div>
                    <Table
                      rows={rows}
                      columns={[
                        {
                          key: "apartment",
                          title: "Căn hộ",
                          render: (row) => (
                            <strong>Căn {row.apartmentCode}</strong>
                          ),
                        },
                        {
                          key: "plans",
                          title: "Gói cước áp dụng",
                          render: (row) => (
                            <>
                              <span className="billing-description-cell">
                                {row.planNames}
                              </span>
                              <small>{row.providers}</small>
                            </>
                          ),
                        },
                        {
                          key: "days",
                          title: "Chu kỳ đến hạn",
                          className: "numeric",
                          render: (row) => <>{num(row.cycles)} chu kỳ</>,
                        },
                        {
                          key: "amount",
                          title: "Tổng cước",
                          className: "numeric",
                          render: (row) => <strong>{money(row.amount)}</strong>,
                        },
                        {
                          key: "issued",
                          title: "Đã phát hành",
                          className: "numeric",
                          render: (row) => money(row.issuedAmount),
                        },
                        {
                          key: "pending",
                          title: "Chờ phát hành",
                          className: "numeric",
                          render: (row) => (
                            <strong>{money(row.pendingAmount)}</strong>
                          ),
                        },
                      ]}
                      emptyTitle={
                        query
                          ? "Không tìm thấy căn hộ phù hợp"
                          : "Không có chu kỳ đến hạn"
                      }
                      emptyDescription={
                        query
                          ? "Thử tìm bằng căn hộ, gói cước hoặc nhà cung cấp khác."
                          : "Gói dài hạn chỉ thu khi bắt đầu chu kỳ. Kỳ này không cần phát hành hóa đơn internet."
                      }
                    />
                  </div>
                  {preview.pendingTotal > 0 && (
                    <>
                      <BillingNotice>
                        Kiểm tra gói cước, ngày đăng ký và đối soát thông báo
                        nhà cung cấp trước khi phát hành. Đây là khoản tòa nhà
                        thu hộ theo đăng ký.
                      </BillingNotice>
                      <div className="billing-action-bar">
                        <div className="billing-progress">
                          <strong>
                            {num(
                              preview.rows.filter(
                                (row) => row.pendingAmount > 0,
                              ).length,
                            )}{" "}
                            hóa đơn mới · {money(preview.pendingTotal)}
                          </strong>
                          <small>
                            Hạn thanh toán: {displayDate(preview.dueDate)}
                          </small>
                        </div>
                        <Button
                          icon={ClipboardCheck}
                          disabled={Boolean(busy)}
                          onClick={() => setConfirmPublish(true)}
                        >
                          Phát hành hóa đơn
                        </Button>
                      </div>
                    </>
                  )}
                </>
              ) : (
                canPreview && (
                  <div className="card">
                    <Empty
                      title="Xem trước để lập phí hàng loạt"
                      description="Chỉ các chu kỳ cước bắt đầu trong kỳ được thu đủ tiền. Không phát sinh hóa đơn khi chưa đến chu kỳ cước mới."
                      action={
                        <Button
                          kind="secondary"
                          icon={Eye}
                          onClick={() => void loadPreview()}
                          disabled={Boolean(busy) || !dueDate}
                          loading={busy === "preview"}
                        >
                          Xem trước kỳ cước
                        </Button>
                      }
                    />
                  </div>
                )
              )}
            </>
          )}
        </>
      )}
      {settings && setup && (
        <InternetSettings
          apartments={apartments}
          setup={setup}
          period={billingPeriod}
          onClose={() => setSettings(false)}
          onChanged={async () => {
            setSetup(await request<BillingSetup>("/billing/setup"));
            setPreview(null);
            setSuccess("");
          }}
        />
      )}
      {confirmPublish && preview && (
        <Modal
          title="Phát hành hóa đơn internet"
          onClose={() => setConfirmPublish(false)}
          locked={Boolean(busy)}
        >
          <div className="form-body billing-publish-summary">
            <p>
              {periodName(preview.period)} ·{" "}
              {num(preview.rows.filter((row) => row.pendingAmount > 0).length)}{" "}
              căn hộ có cước chưa phát hành
            </p>
            <strong className="billing-publish-total">
              {money(preview.pendingTotal)}
            </strong>
            <p>
              Chỉ phát hành phần cước chưa có hóa đơn. Tòa nhà thu hộ đủ tiền
              từng chu kỳ cho nhà cung cấp. Hóa đơn cũ và tiền còn nợ của gói
              trước được giữ nguyên khi ngừng hoặc đổi gói.
            </p>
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

function InternetSettings({
  apartments,
  setup,
  period,
  onClose,
  onChanged,
}: {
  apartments: Apartment[];
  setup: BillingSetup;
  period: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState("subscriptions"),
    [editingPlan, setEditingPlan] = useState<InternetPlan | null | undefined>(
      undefined,
    ),
    [ending, setEnding] = useState<InternetSubscription | null>(null),
    [showSubscription, setShowSubscription] = useState(false),
    [query, setQuery] = useState(""),
    [message, setMessage] = useState(""),
    [pageSize, setPageSize] = useState(5),
    id = useId();
  const tableSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = tableSlot.current;
    if (!element) return;
    const fitRows = () => {
      const height = element.getBoundingClientRect().height;
      if (!height) return;
      const cards = window.innerWidth <= 680;
      setPageSize(
        Math.max(
          1,
          Math.min(
            8,
            Math.floor((height - (cards ? 56 : 100)) / (cards ? 152 : 64)),
          ),
        ),
      );
    };
    fitRows();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitRows);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tab, message]);
  const apartmentMap = useMemo(
    () => new Map(apartments.map((apartment) => [apartment.id, apartment])),
    [apartments],
  );
  const subscriptions = setup.internetSubscriptions
    .filter((subscription) =>
      matches(
        query,
        apartmentMap.get(subscription.apartmentId)?.code,
        apartmentMap.get(subscription.apartmentId)?.ownerName,
        subscription.planName,
        subscription.provider,
      ),
    )
    .sort(
      (a, b) =>
        (apartmentMap.get(a.apartmentId)?.code ?? "").localeCompare(
          apartmentMap.get(b.apartmentId)?.code ?? "",
          "vi",
          { numeric: true },
        ) || b.startDate.localeCompare(a.startDate),
    );
  const plans = setup.internetPlans.filter(
    (plan) =>
      !(plan.provider === "Chưa xác định" && !plan.active) &&
      matches(query, plan.name, plan.provider),
  );
  async function changed(message: string) {
    await onChanged();
    setMessage(message);
  }
  return (
    <Modal
      title="Gói internet và đăng ký sử dụng"
      wide
      className="internet-settings-dialog"
      onClose={onClose}
    >
      <div
        className="billing-settings-tabs"
        role="group"
        aria-label="Thiết lập internet"
      >
        <button
          type="button"
          aria-pressed={tab === "subscriptions"}
          onClick={() => {
            setTab("subscriptions");
            setMessage("");
            setQuery("");
          }}
        >
          Đăng ký sử dụng
        </button>
        <button
          type="button"
          aria-pressed={tab === "plans"}
          onClick={() => {
            setTab("plans");
            setMessage("");
            setQuery("");
          }}
        >
          Gói cước
        </button>
      </div>
      <div className="form-body billing-settings-body internet-settings-panel">
        {message && <BillingNotice tone="success">{message}</BillingNotice>}
        {tab === "subscriptions" ? (
          <>
            <div className="billing-heading">
              <div>
                <h3>Đăng ký internet theo căn hộ</h3>
              </div>
              <Button
                icon={Plus}
                onClick={() => setShowSubscription(true)}
                disabled={
                  !setup.internetPlans.some((plan) => plan.active) ||
                  !apartments.length
                }
              >
                Đăng ký gói
              </Button>
            </div>
            {!setup.internetPlans.some((plan) => plan.active) && (
              <BillingNotice tone="warning">
                Chưa có gói cước nhận đăng ký. Thêm gói tại mục “Gói cước”
                trước.
              </BillingNotice>
            )}
            <div className="billing-search internet-settings-search">
              <Search size={17} aria-hidden="true" />
              <input
                id={`${id}-query`}
                aria-label="Tìm đăng ký internet"
                placeholder="Tìm căn hộ, chủ sở hữu, gói cước…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="internet-settings-table" ref={tableSlot}>
              <Table
                key="internet-subscriptions"
                pageSize={pageSize}
                rows={subscriptions}
                columns={[
                  {
                    key: "apartment",
                    title: "Căn hộ",
                    className: "internet-col-apartment",
                    render: (subscription) => (
                      <>
                        <strong>
                          {apartmentMap.get(subscription.apartmentId)?.code ??
                            "—"}
                        </strong>
                        <small>
                          {
                            apartmentMap.get(subscription.apartmentId)
                              ?.ownerName
                          }
                        </small>
                      </>
                    ),
                  },
                  {
                    key: "plan",
                    title: "Gói cước",
                    className: "internet-col-plan",
                    render: (subscription) => (
                      <>
                        <strong>{subscription.planName}</strong>
                        <small>
                          {subscription.provider} · {subscription.termMonths}{" "}
                          tháng
                        </small>
                      </>
                    ),
                  },
                  {
                    key: "price",
                    title: "Cước trọn chu kỳ",
                    className: "numeric internet-col-price",
                    render: (subscription) => (
                      <>
                        <strong>{money(cyclePrice(subscription))}</strong>
                      </>
                    ),
                  },
                  {
                    key: "start",
                    title: "Thời gian đăng ký",
                    className: "internet-col-dates",
                    render: (subscription) => (
                      <>
                        <span>
                          Bắt đầu: {displayDate(subscription.startDate)}
                        </span>
                        <small>
                          Kết thúc:{" "}
                          {subscription.endDate
                            ? displayDate(subscription.endDate)
                            : "—"}
                        </small>
                      </>
                    ),
                  },
                  {
                    key: "action",
                    title: "Thao tác",
                    className: "internet-col-action",
                    render: (subscription) => (
                      <Button
                        kind="ghost"
                        onClick={() => setEnding(subscription)}
                      >
                        {subscription.endDate ? "Sửa ngày" : "Kết thúc"}
                      </Button>
                    ),
                  },
                ]}
              />
            </div>
          </>
        ) : (
          <>
            <div className="billing-heading">
              <div>
                <h3>Các gói tòa nhà thu hộ</h3>
              </div>
              <Button icon={Plus} onClick={() => setEditingPlan(null)}>
                Thêm gói cước
              </Button>
            </div>
            <div className="billing-search internet-settings-search">
              <Search size={17} aria-hidden="true" />
              <input
                aria-label="Tìm gói cước internet"
                placeholder="Tìm gói cước, nhà cung cấp…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div
              className="internet-settings-table internet-plans-table"
              ref={tableSlot}
            >
              <Table
                key="internet-plans"
                pageSize={pageSize}
                rows={plans}
                columns={[
                  {
                    key: "name",
                    title: "Gói cước",
                    className: "internet-col-plan",
                    render: (plan) => (
                      <>
                        <strong>{plan.name}</strong>
                        <small>{plan.provider}</small>
                      </>
                    ),
                  },
                  {
                    key: "term",
                    title: "Thời hạn",
                    className: "internet-col-term",
                    render: (plan) => `${plan.termMonths} tháng`,
                  },
                  {
                    key: "price",
                    title: "Cước trọn chu kỳ",
                    className: "numeric internet-col-price",
                    render: (plan) => (
                      <>
                        <strong>{money(cyclePrice(plan))}</strong>
                      </>
                    ),
                  },
                  {
                    key: "registration",
                    title: "Nhận đăng ký mới",
                    className: "internet-col-registration",
                    render: (plan) => (
                      <Badge tone={plan.active ? "green" : "neutral"}>
                        {plan.active ? "Đang nhận" : "Đã ngừng"}
                      </Badge>
                    ),
                  },
                  {
                    key: "action",
                    title: "Thao tác",
                    className: "internet-col-action",
                    render: (plan) => (
                      <IconButton
                        icon={Pencil}
                        label={`Sửa gói ${plan.name}`}
                        onClick={() => setEditingPlan(plan)}
                      />
                    ),
                  },
                ]}
              />
            </div>
          </>
        )}
      </div>
      <footer className="dialog-footer">
        <Button kind="secondary" onClick={onClose}>
          Đóng thiết lập
        </Button>
      </footer>
      {editingPlan !== undefined && (
        <InternetPlanEditor
          plan={editingPlan}
          onClose={() => setEditingPlan(undefined)}
          onSaved={async () => {
            await changed("Đã lưu gói cước.");
            setEditingPlan(undefined);
          }}
        />
      )}
      {showSubscription && (
        <InternetSubscriptionEditor
          apartments={apartments}
          plans={setup.internetPlans}
          period={period}
          onClose={() => setShowSubscription(false)}
          onSaved={async () => {
            await changed("Đã đăng ký internet cho căn hộ.");
            setShowSubscription(false);
          }}
        />
      )}
      {ending && (
        <InternetEndEditor
          subscription={ending}
          apartmentCode={apartmentMap.get(ending.apartmentId)?.code ?? ""}
          period={period}
          onClose={() => setEnding(null)}
          onSaved={async () => {
            await changed("Đã cập nhật ngày ngừng sử dụng.");
            setEnding(null);
          }}
        />
      )}
    </Modal>
  );
}

function InternetPlanEditor({
  plan,
  onClose,
  onSaved,
}: {
  plan: InternetPlan | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(plan?.name ?? ""),
    [provider, setProvider] = useState(plan?.provider ?? "FPT"),
    [termMonths, setTermMonths] = useState(String(plan?.termMonths ?? 1)),
    [price, setPrice] = useState(plan ? String(cyclePrice(plan)) : ""),
    [active, setActive] = useState(plan?.active ?? true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(
        `/billing/internet-plans${plan ? `/${plan.id}` : ""}`,
        plan ? "PUT" : "POST",
        {
          name,
          provider,
          termMonths: Number(termMonths),
          cyclePrice: Number(price),
          description: plan?.description ?? "",
          active,
        },
      );
      await onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={plan ? "Chỉnh sửa gói internet" : "Thêm gói internet"}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <BillingField label="Tên gói cước" htmlFor={`${id}-name`} full>
              <input
                id={`${id}-name`}
                required
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
              />
            </BillingField>
            <BillingField label="Nhà cung cấp" htmlFor={`${id}-provider`}>
              <SearchSelect
                id={`${id}-provider`}
                required
                allowCustom
                value={provider}
                options={["FPT", "Viettel", "VNPT"].map((name) => ({
                  value: name,
                  label: name,
                }))}
                onChange={setProvider}
                disabled={busy}
              />
            </BillingField>
            <BillingField label="Thời hạn chu kỳ" htmlFor={`${id}-term`}>
              <SearchSelect
                id={`${id}-term`}
                required
                value={termMonths}
                options={[1, 3, 6, 12].map((months) => ({
                  value: String(months),
                  label: `${months} tháng`,
                }))}
                onChange={setTermMonths}
                disabled={busy}
              />
            </BillingField>
            <BillingField label="Giá trọn gói (đ)" htmlFor={`${id}-price`} full>
              <input
                id={`${id}-price`}
                required
                type="number"
                min="1"
                max="999999999999"
                step="1"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                disabled={busy}
              />
            </BillingField>
            <label className="billing-check full">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                disabled={busy}
              />
              Nhận đăng ký mới
            </label>
          </div>
          {error && <BillingNotice tone="error">{error}</BillingNotice>}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" icon={Check} loading={busy}>
            Lưu gói cước
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

function InternetSubscriptionEditor({
  apartments,
  plans,
  period,
  onClose,
  onSaved,
}: {
  apartments: Apartment[];
  plans: InternetPlan[];
  period: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const available = plans.filter((plan) => plan.active);
  const [apartmentId, setApartmentId] = useState(
      apartmentOptions(apartments)[0]?.value ?? "",
    ),
    [planId, setPlanId] = useState(available[0] ? String(available[0].id) : ""),
    [startDate, setStartDate] = useState(`${period}-01`),
    [endDate, setEndDate] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId();
  const selectedPlan = available.find((plan) => String(plan.id) === planId);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request("/billing/internet-subscriptions", "POST", {
        apartmentId: Number(apartmentId),
        planId: Number(planId),
        startDate,
        endDate: endDate || null,
      });
      await onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  return (
    <Modal title="Đăng ký internet cho căn hộ" onClose={onClose} locked={busy}>
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <BillingField label="Căn hộ" htmlFor={`${id}-apartment`} full>
              <SearchSelect
                id={`${id}-apartment`}
                required
                value={apartmentId}
                options={apartmentOptions(apartments)}
                onChange={setApartmentId}
                disabled={busy}
              />
            </BillingField>
            <BillingField label="Gói cước" htmlFor={`${id}-plan`} full>
              <SearchSelect
                id={`${id}-plan`}
                required
                value={planId}
                options={available.map((plan) => ({
                  value: String(plan.id),
                  label: planOption(plan),
                }))}
                onChange={setPlanId}
                disabled={busy}
              />
            </BillingField>
            {selectedPlan && (
              <div className="billing-internet-term-summary full">
                <span>Số tiền phải đóng</span>
                <strong>{money(cyclePrice(selectedPlan))}</strong>
              </div>
            )}
            <BillingField label="Ngày bắt đầu đăng ký" htmlFor={`${id}-start`}>
              <input
                id={`${id}-start`}
                type="date"
                required
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                disabled={busy}
              />
            </BillingField>
            <BillingField
              label="Ngừng sử dụng từ"
              htmlFor={`${id}-end`}
              hint="Để trống để tự gia hạn. Không mở chu kỳ mới từ ngày này."
            >
              <input
                id={`${id}-end`}
                type="date"
                min={startDate}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                disabled={busy}
              />
            </BillingField>
          </div>
          {error && <BillingNotice tone="error">{error}</BillingNotice>}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button
            type="submit"
            icon={Check}
            loading={busy}
            disabled={!apartmentId || !planId}
          >
            Đăng ký gói
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

function InternetEndEditor({
  subscription,
  apartmentCode,
  period,
  onClose,
  onSaved,
}: {
  subscription: InternetSubscription;
  apartmentCode: string;
  period: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [endDate, setEndDate] = useState(
      subscription.endDate ?? `${period}-01`,
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(
        `/billing/internet-subscriptions/${subscription.id}`,
        "PUT",
        { endDate: endDate || null },
      );
      await onSaved();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Ngừng sử dụng internet · Căn ${apartmentCode}`}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <BillingField
            label="Ngừng sử dụng từ ngày"
            htmlFor={`${id}-end`}
            hint="Không bắt đầu chu kỳ mới từ ngày này. Để trống để tiếp tục đăng ký nếu không trùng gói khác."
          >
            <input
              id={`${id}-end`}
              type="date"
              min={subscription.startDate}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              disabled={busy}
            />
          </BillingField>
          <BillingNotice tone="warning">
            Chu kỳ đã bắt đầu vẫn thu đủ {money(cyclePrice(subscription))}, kể
            cả khi ngừng hoặc đổi gói giữa chừng. Hóa đơn và tiền còn nợ của gói
            cũ được giữ nguyên.
          </BillingNotice>
          {error && <BillingNotice tone="error">{error}</BillingNotice>}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" icon={Check} loading={busy}>
            Lưu ngày kết thúc
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
