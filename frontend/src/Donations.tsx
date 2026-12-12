/* Quản lý mục quyên góp, bảng xếp hạng hộ đóng góp và phiếu nhận quyên góp. */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  Check,
  Eye,
  HeartHandshake,
  Pencil,
  Plus,
  Search,
  Wallet,
} from "lucide-react";
import { request } from "./api";
import type { Bootstrap } from "./types";
import type { Donation, DonationCampaign } from "./collection-types";
import { donationRanking } from "./collection-data";
import { displayDate, errorMessage, matches, money, num } from "./lib/format";
import {
  Badge,
  Button,
  Empty,
  IconButton,
  MiniStat,
  Modal,
  Table,
} from "./components/ui";
import { SearchSelect } from "./components/SearchSelect";

export function Donations({
  data,
  onCollect,
  onSaved,
  onNotice,
}: {
  data: Bootstrap;
  onCollect: (campaignId?: number) => void;
  onSaved: () => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const campaigns = data.campaigns ?? [],
    donations = data.donations ?? [];
  const [editor, setEditor] = useState<DonationCampaign | "new" | null>(null),
    [detail, setDetail] = useState<DonationCampaign | null>(null),
    [query, setQuery] = useState("");
  const apartment = (id: number) =>
    data.apartments.find((item) => item.id === id);
  const visibleCampaigns = campaigns.filter((campaign) =>
    matches(query, campaign.name, campaign.description),
  );
  return (
    <>
      <div className="mini-stats donation-stats">
        <MiniStat
          label="Tổng tiền quyên góp"
          value={money(
            donations.reduce((sum, donation) => sum + donation.amount, 0),
          )}
          icon={Wallet}
        />
        <MiniStat
          label="Hộ đã quyên góp"
          value={num(
            new Set(donations.map((donation) => donation.apartmentId)).size,
          )}
          icon={HeartHandshake}
        />
        <MiniStat
          label="Mục đang tiếp nhận"
          value={num(campaigns.filter((campaign) => campaign.active).length)}
          icon={HeartHandshake}
        />
      </div>
      <div className="donations-heading">
        <div className="search-input">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label="Tìm mục quyên góp"
            placeholder="Tìm tên hoặc mục đích quyên góp…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="donations-actions">
          <Button icon={Plus} onClick={() => setEditor("new")}>
            Tạo mục quyên góp
          </Button>
          <Button
            icon={Plus}
            onClick={() => onCollect()}
            disabled={!campaigns.some((campaign) => campaign.active)}
          >
            Thu tiền quyên góp
          </Button>
        </div>
      </div>
      {campaigns.length ? (
        <CampaignCarousel>
          {visibleCampaigns.map((campaign) => {
            const ranking = donationRanking(donations, campaign.id),
              total = ranking.reduce((sum, row) => sum + row.amount, 0);
            return (
              <section
                className="card donation-campaign"
                key={campaign.id}
                aria-label={campaign.name}
              >
                <header>
                  <div>
                    <h2>{campaign.name}</h2>
                  </div>
                  <IconButton
                    icon={Pencil}
                    label={`Chỉnh sửa ${campaign.name}`}
                    onClick={() => setEditor(campaign)}
                  />
                </header>
                <div className="donation-campaign-summary">
                  <div>
                    <span>Tổng quyên góp</span>
                    <strong>{money(total)}</strong>
                  </div>
                  <div>
                    <span>Hộ đóng góp</span>
                    <strong>{num(ranking.length)}</strong>
                  </div>
                  {!campaign.active && <Badge>Đã dừng tiếp nhận</Badge>}
                </div>
                <div className="donation-ranking-title">
                  <h3>10 hộ quyên góp nhiều nhất</h3>
                  <Button
                    kind="ghost"
                    icon={Eye}
                    onClick={() => setDetail(campaign)}
                  >
                    Xem đầy đủ
                  </Button>
                </div>
                {ranking.length ? (
                  <div className="table-scroll">
                    <table className="donation-ranking">
                      <thead>
                        <tr>
                          <th scope="col">Hạng</th>
                          <th scope="col">Hộ gia đình</th>
                          <th scope="col" className="align-right">
                            Tổng đóng góp
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {ranking.slice(0, 10).map((row, index) => (
                          <tr key={row.id}>
                            <td>
                              <span
                                className={`donation-rank ${["gold", "silver", "bronze"][index] ?? ""}`}
                              >
                                {index + 1}
                              </span>
                            </td>
                            <td>
                              <span className="apartment-chip">
                                {apartment(row.apartmentId)?.code ?? "—"}
                              </span>
                              <small>
                                {apartment(row.apartmentId)?.ownerName}
                              </small>
                            </td>
                            <td className="align-right">
                              <strong className="green-text">
                                {money(row.amount)}
                              </strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    title="Chưa có đóng góp"
                    description="Các hộ đóng góp cho mục này sẽ xuất hiện tại đây."
                  />
                )}
                {campaign.active && (
                  <footer>
                    <Button
                      kind="secondary"
                      icon={Plus}
                      onClick={() => onCollect(campaign.id)}
                    >
                      Nhận quyên góp
                    </Button>
                  </footer>
                )}
              </section>
            );
          })}
        </CampaignCarousel>
      ) : (
        <section className="card">
          <Empty
            title="Chưa có mục quyên góp"
            description="Tạo từng mục theo mục đích như Tết, từ thiện hoặc hỗ trợ cộng đồng."
            action={
              <Button icon={Plus} onClick={() => setEditor("new")}>
                Tạo mục quyên góp
              </Button>
            }
          />
        </section>
      )}
      {campaigns.length > 0 &&
        !campaigns.some((campaign) =>
          matches(query, campaign.name, campaign.description),
        ) && (
          <section className="card">
            <Empty
              title="Không tìm thấy mục quyên góp"
              description="Thử tên hoặc mục đích khác."
            />
          </section>
        )}
      {editor && (
        <CampaignEditor
          campaign={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={async () => {
            setEditor(null);
            onNotice("Đã lưu mục quyên góp.");
            await onSaved().catch(() => {
              /* The main view offers retry if refreshing fails after a successful write. */
            });
          }}
        />
      )}
      {detail && (
        <CampaignDetails
          campaign={detail}
          data={data}
          onClose={() => setDetail(null)}
        />
      )}
    </>
  );
}

function CampaignCarousel({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startScroll: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const nativeTouch = useRef(false);
  const [dragging, setDragging] = useState(false);
  const frame = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelMotion() {
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    frame.current = null;
    settleTimer.current = null;
  }
  useEffect(() => cancelMotion, []);

  function animateTo(position: number) {
    const element = viewport.current;
    if (!element) return;
    cancelMotion();
    const target = Math.max(
      0,
      Math.min(position, element.scrollWidth - element.clientWidth),
    );
    const start = element.scrollLeft;
    if (
      Math.abs(target - start) < 1 ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      element.scrollLeft = target;
      return;
    }
    let started: number | null = null;
    const step = (time: number) => {
      started ??= time;
      const progress = Math.min(1, (time - started) / 600);
      const eased = 1 - (1 - progress) ** 3;
      element.scrollLeft = start + (target - start) * eased;
      frame.current = progress < 1 ? window.requestAnimationFrame(step) : null;
    };
    frame.current = window.requestAnimationFrame(step);
  }
  function settle() {
    if (nativeTouch.current || drag.current?.moved) return;
    const element = viewport.current;
    const first = element?.firstElementChild as HTMLElement | null;
    if (!element || !first) return;
    const maximum = Math.max(0, element.scrollWidth - element.clientWidth);
    const positions = Array.from(element.children, (child) =>
      Math.min(maximum, (child as HTMLElement).offsetLeft - first.offsetLeft),
    );
    const target = positions.reduce(
      (nearest, value) =>
        Math.abs(value - element.scrollLeft) <
        Math.abs(nearest - element.scrollLeft)
          ? value
          : nearest,
      0,
    );
    animateTo(target);
  }

  function scroll(direction: number) {
    const element = viewport.current;
    if (!element) return;
    animateTo(element.scrollLeft + direction * (element.clientWidth + 16));
  }
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    suppressClick.current = false;
    cancelMotion();
    if (event.pointerType !== "mouse") return;
    if (
      event.button !== 0 ||
      (event.target as Element).closest("button, a, input, select, textarea")
    )
      return;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: event.currentTarget.scrollLeft,
      moved: false,
    };
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const distance = event.clientX - gesture.startX;
    if (!gesture.moved && Math.abs(distance) > 6) {
      gesture.moved = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    if (gesture.moved) {
      event.preventDefault();
      event.currentTarget.scrollLeft = gesture.startScroll - distance;
    }
  }
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    const moved = drag.current.moved;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (moved && event.type === "pointerup") settle();
    else suppressClick.current = false;
  }
  return (
    <div className="donation-carousel">
      <div
        ref={viewport}
        className={`donation-campaigns ${dragging ? "is-dragging" : ""}`}
        role="region"
        aria-label="Các quỹ quyên góp"
        tabIndex={0}
        onPointerDown={startDrag}
        onTouchStart={() => {
          nativeTouch.current = true;
          cancelMotion();
        }}
        onTouchEnd={(event) => {
          nativeTouch.current = event.touches.length > 0;
          if (!nativeTouch.current)
            settleTimer.current = setTimeout(settle, 160);
        }}
        onTouchCancel={() => {
          nativeTouch.current = false;
          cancelMotion();
        }}
        onWheel={cancelMotion}
        onScroll={() => {
          if (
            nativeTouch.current ||
            drag.current?.moved ||
            frame.current !== null
          )
            return;
          if (settleTimer.current !== null) clearTimeout(settleTimer.current);
          settleTimer.current = setTimeout(settle, 160);
        }}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && !drag.current?.moved)
            endDrag(event);
        }}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
          }
        }}
        onKeyDown={(event) => {
          suppressClick.current = false;
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            scroll(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function DonationForm({
  data,
  initialCampaignId,
  onClose,
  onSaved,
}: {
  data: Bootstrap;
  initialCampaignId?: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const campaigns = (data.campaigns ?? []).filter(
    (campaign) => campaign.active,
  );
  const apartments = [...data.apartments].sort((a, b) =>
    a.code.localeCompare(b.code, "vi", { numeric: true }),
  );
  const [campaignId, setCampaignId] = useState(
      String(initialCampaignId ?? campaigns[0]?.id ?? ""),
    ),
    [apartmentId, setApartmentId] = useState(String(apartments[0]?.id ?? "")),
    [amount, setAmount] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!Number.isSafeInteger(Number(amount)) || Number(amount) <= 0) {
      setError("Số tiền phải là số nguyên VNĐ lớn hơn 0.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request("/donations", "POST", {
        campaignId: Number(campaignId),
        apartmentId: Number(apartmentId),
        amount: Number(amount),
      });
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      return;
    }
    await onSaved().catch(() => {
      /* The main view offers retry if refreshing fails after a successful write. */
    });
  }
  return (
    <Modal title="Thu tiền quyên góp" onClose={onClose} locked={busy}>
      <form onSubmit={submit}>
        <div className="form-body">
          {!campaigns.length ? (
            <p>
              Chưa có mục đang tiếp nhận. Hãy tạo hoặc mở lại mục quyên góp
              trước khi thu tiền.
            </p>
          ) : (
            <div className="form-grid">
              <div className="field full">
                <label htmlFor={`${id}-apartment`}>
                  Hộ gia đình <span className="required">*</span>
                </label>
                <SearchSelect
                  id={`${id}-apartment`}
                  value={apartmentId}
                  required
                  onChange={setApartmentId}
                  options={apartments.map((apartment) => ({
                    value: String(apartment.id),
                    label: `${apartment.code} · ${apartment.ownerName}`,
                  }))}
                  disabled={busy}
                />
              </div>
              <div className="field full">
                <label htmlFor={`${id}-campaign`}>
                  Mục quyên góp <span className="required">*</span>
                </label>
                <SearchSelect
                  id={`${id}-campaign`}
                  value={campaignId}
                  required
                  onChange={setCampaignId}
                  options={campaigns.map((campaign) => ({
                    value: String(campaign.id),
                    label: campaign.name,
                  }))}
                  disabled={busy}
                />
              </div>
              <div className="field full">
                <label htmlFor={`${id}-amount`}>
                  Số tiền quyên góp (VNĐ) <span className="required">*</span>
                </label>
                <input
                  id={`${id}-amount`}
                  type="number"
                  min="1"
                  max="999999999999"
                  step="1"
                  required
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
          )}
          {error && (
            <div role="alert" className="form-error">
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
            disabled={!campaigns.length || !apartments.length}
          >
            Ghi nhận quyên góp
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

function CampaignEditor({
  campaign,
  onClose,
  onSaved,
}: {
  campaign?: DonationCampaign;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(campaign?.name ?? ""),
    [description, setDescription] = useState(campaign?.description ?? ""),
    [active, setActive] = useState(campaign?.active ?? true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request(
        `/donation-campaigns${campaign ? `/${campaign.id}` : ""}`,
        campaign ? "PUT" : "POST",
        { name, description, active },
      );
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      return;
    }
    await onSaved().catch(() => {
      /* The main view offers retry if refreshing fails after a successful write. */
    });
  }
  return (
    <Modal
      title={campaign ? "Chỉnh sửa mục quyên góp" : "Tạo mục quyên góp"}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="form-grid">
            <div className="field full">
              <label htmlFor={`${id}-name`}>
                Tên mục quyên góp <span className="required">*</span>
              </label>
              <input
                id={`${id}-name`}
                required
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="field full">
              <label htmlFor={`${id}-description`}>Mục đích / nội dung</label>
              <textarea
                id={`${id}-description`}
                rows={3}
                maxLength={1000}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>
            <div className="field full">
              <label className="donation-active">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(event) => setActive(event.target.checked)}
                />
                <span>Đang tiếp nhận quyên góp</span>
              </label>
            </div>
          </div>
          {error && (
            <div role="alert" className="form-error">
              {error}
            </div>
          )}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" icon={Check} loading={busy}>
            Lưu mục quyên góp
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

function CampaignDetails({
  campaign,
  data,
  onClose,
}: {
  campaign: DonationCampaign;
  data: Bootstrap;
  onClose: () => void;
}) {
  const [tab, setTab] = useState("households"),
    [query, setQuery] = useState(""),
    [pageSize, setPageSize] = useState(8),
    [receipt, setReceipt] = useState<Donation | null>(null);
  const tableSlot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = tableSlot.current;
    if (!element) return;
    const fitRows = () => {
      const height = element.getBoundingClientRect().height;
      if (height > 0)
        setPageSize(Math.max(1, Math.min(8, Math.floor((height - 94) / 56))));
    };
    fitRows();
    window.addEventListener("resize", fitRows);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(fitRows);
    observer?.observe(element);
    return () => {
      window.removeEventListener("resize", fitRows);
      observer?.disconnect();
    };
  }, [tab]);
  const donations = (data.donations ?? [])
    .filter((donation) => donation.campaignId === campaign.id)
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt) || b.id - a.id);
  const apartment = (id: number) =>
    data.apartments.find((item) => item.id === id);
  const ranking = donationRanking(donations, campaign.id);
  return (
    <>
      <Modal
        title={campaign.name}
        description={campaign.description || undefined}
        onClose={onClose}
        wide
        className="donation-details-dialog"
      >
        <div className="donation-details-summary">
          <strong>
            {money(donations.reduce((sum, row) => sum + row.amount, 0))}
          </strong>
          <span>
            {ranking.length} hộ · {donations.length} lượt đóng góp
          </span>
        </div>
        <div className="tabs donation-detail-tabs">
          <button
            className={tab === "households" ? "active" : ""}
            onClick={() => {
              setTab("households");
              setQuery("");
            }}
          >
            Theo hộ gia đình
          </button>
          <button
            className={tab === "transactions" ? "active" : ""}
            onClick={() => {
              setTab("transactions");
              setQuery("");
            }}
          >
            Lịch sử quyên góp
          </button>
        </div>
        <div className="table-toolbar">
          <div className="search-input">
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Tìm hộ hoặc giao dịch quyên góp"
              placeholder={
                tab === "households"
                  ? "Tìm căn hộ, chủ hộ…"
                  : "Tìm phiếu thu, căn hộ, người nộp…"
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>
        <div
          className={`donation-details-table donation-${tab}-table`}
          ref={tableSlot}
        >
          {tab === "households" ? (
            <Table
              key="households"
              pageSize={pageSize}
              rows={ranking.filter((row) =>
                matches(
                  query,
                  apartment(row.apartmentId)?.code,
                  apartment(row.apartmentId)?.ownerName,
                ),
              )}
              columns={[
                {
                  key: "rank",
                  title: "Hạng",
                  render: (row) => {
                    const rank = ranking.findIndex(
                      (item) => item.id === row.id,
                    );
                    return (
                      <span
                        className={`donation-rank ${["gold", "silver", "bronze"][rank] ?? ""}`}
                      >
                        {rank + 1}
                      </span>
                    );
                  },
                },
                {
                  key: "household",
                  title: "Hộ gia đình",
                  render: (row) => (
                    <div>
                      <span className="apartment-chip">
                        {apartment(row.apartmentId)?.code}
                      </span>
                      <small>{apartment(row.apartmentId)?.ownerName}</small>
                    </div>
                  ),
                },
                {
                  key: "amount",
                  title: "Tổng quyên góp",
                  className: "align-right",
                  render: (row) => (
                    <strong className="green-text">{money(row.amount)}</strong>
                  ),
                },
                { key: "count", title: "Số lượt", render: (row) => row.count },
              ]}
              emptyTitle="Chưa có hộ phù hợp"
            />
          ) : (
            <Table
              key="transactions"
              pageSize={pageSize}
              rows={donations.filter((donation) =>
                matches(
                  query,
                  apartment(donation.apartmentId)?.code,
                  donation.payerName,
                  donation.receiptNumber,
                  donation.note,
                ),
              )}
              columns={[
                {
                  key: "receipt",
                  title: "Phiếu thu",
                  render: (donation) => (
                    <button
                      className="invoice-detail-link"
                      onClick={() => setReceipt(donation)}
                    >
                      {donation.receiptNumber}
                    </button>
                  ),
                },
                {
                  key: "household",
                  title: "Hộ gia đình / người nộp",
                  render: (donation) => (
                    <div>
                      <span className="apartment-chip">
                        {apartment(donation.apartmentId)?.code}
                      </span>
                      <small>{donation.payerName}</small>
                    </div>
                  ),
                },
                {
                  key: "amount",
                  title: "Số tiền",
                  className: "align-right",
                  render: (donation) => (
                    <strong className="green-text">
                      {money(donation.amount)}
                    </strong>
                  ),
                },
                {
                  key: "date",
                  title: "Ngày đóng góp",
                  render: (donation) => displayDate(donation.paidAt),
                },
                {
                  key: "collector",
                  title: "Người thu",
                  render: (donation) => donation.collectorName,
                },
              ]}
              emptyTitle="Chưa có giao dịch phù hợp"
            />
          )}
        </div>
        <footer className="dialog-footer">
          <Button kind="secondary" onClick={onClose}>
            Đóng
          </Button>
        </footer>
      </Modal>
      {receipt && (
        <Modal
          title={`Phiếu quyên góp ${receipt.receiptNumber}`}
          onClose={() => setReceipt(null)}
        >
          <div className="form-body invoice-breakdown">
            <dl>
              <div>
                <dt>Mục quyên góp</dt>
                <dd>{campaign.name}</dd>
              </div>
              <div>
                <dt>Căn hộ</dt>
                <dd>{apartment(receipt.apartmentId)?.code}</dd>
              </div>
              <div>
                <dt>Người nộp</dt>
                <dd>{receipt.payerName}</dd>
              </div>
              <div>
                <dt>Số tiền</dt>
                <dd>
                  <strong>{money(receipt.amount)}</strong>
                </dd>
              </div>
              <div>
                <dt>Ngày đóng góp</dt>
                <dd>{displayDate(receipt.paidAt)}</dd>
              </div>
              <div>
                <dt>Hình thức</dt>
                <dd>
                  {receipt.method === "CASH" ? "Tiền mặt" : "Chuyển khoản"}
                </dd>
              </div>
              <div>
                <dt>Người thu</dt>
                <dd>{receipt.collectorName}</dd>
              </div>
              {receipt.note && (
                <div>
                  <dt>Ghi chú</dt>
                  <dd>{receipt.note}</dd>
                </div>
              )}
            </dl>
          </div>
          <footer className="dialog-footer">
            <Button kind="secondary" onClick={() => setReceipt(null)}>
              Đóng
            </Button>
          </footer>
        </Modal>
      )}
    </>
  );
}
