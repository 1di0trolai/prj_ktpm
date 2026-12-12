/* Quản lý hóa đơn căn hộ, internet thu hộ, giao dịch thu phí và thao tác thanh toán. */
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  Check,
  CheckCircle2,
  FileText,
  History,
  Printer,
  RefreshCw,
  Search,
  Wallet,
} from "lucide-react";
import { api, request } from "./api";
import type { Bootstrap, Invoice } from "./types";
import type { CollectionReceipt, HouseholdBill } from "./collection-types";
import { collectionReceipts } from "./collection-data";
import { billingSections } from "./lib/billing-details";
import {
  printCollectionReceipt,
  printHouseholdNotice,
} from "./lib/collection-printing";
import { printNotice } from "./lib/printing";
import {
  displayDate,
  due,
  errorMessage,
  invoiceLabel,
  matches,
  money,
  periodName,
  today,
} from "./lib/format";
import {
  Badge,
  Button,
  Empty,
  IconButton,
  InvoiceStatus,
  MiniStat,
  Modal,
  Table,
} from "./components/ui";
import { InvoiceDetails } from "./components/InvoiceDetails";
import { SearchSelect } from "./components/SearchSelect";

export function CollectionsWorkspace({
  data,
  period,
  onSaved,
  onNotice,
}: {
  data: Bootstrap;
  period: string;
  onSaved: () => Promise<void>;
  onNotice: (message: string) => void;
}) {
  const [bills, setBills] = useState<HouseholdBill[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [printError, setPrintError] = useState(""),
    [reload, setReload] = useState(0),
    [tab, setTab] = useState("household"),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [detail, setDetail] = useState<HouseholdBill | null>(null),
    [internetDetail, setInternetDetail] = useState<Invoice | null>(null),
    [receipt, setReceipt] = useState<CollectionReceipt | null>(null),
    [collecting, setCollecting] = useState<HouseholdBill | Invoice | null>(
      null,
    );
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    request<HouseholdBill[]>(
      `/household-invoices?period=${encodeURIComponent(period)}`,
    )
      .then((value) => active && setBills(Array.isArray(value) ? value : []))
      .catch((failure: unknown) => active && setError(errorMessage(failure)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [period, data.invoices, data.payments, reload]);
  useEffect(() => {
    setQuery("");
    setFilter("all");
    setDetail(null);
  }, [period]);
  const feeFor = (invoice: Invoice) =>
    data.fees.find((fee) => fee.id === invoice.feeId);
  const apartment = (id: number) =>
    data.apartments.find((item) => item.id === id);
  const internet = data.invoices.filter((invoice) => {
    const fee = feeFor(invoice);
    return fee?.type === "INTERNET" && fee.period === period;
  });
  const receipts = collectionReceipts(data, period);
  const amount =
    bills.reduce((sum, bill) => sum + bill.amount, 0) +
    internet.reduce((sum, invoice) => sum + invoice.amount, 0);
  const paid =
    bills.reduce((sum, bill) => sum + bill.paidAmount, 0) +
    internet.reduce((sum, invoice) => sum + invoice.paidAmount, 0);
  const remaining =
    bills.reduce((sum, bill) => sum + bill.remaining, 0) +
    internet.reduce((sum, invoice) => sum + due(invoice), 0);
  const matchesStatus = (balance: number, total: number, dueDate: string) =>
    filter === "all" ||
    (filter === "paid" && total > 0 && balance <= 0) ||
    (filter === "unpaid" && balance > 0) ||
    (filter === "overdue" && balance > 0 && dueDate < today());
  async function saved() {
    setCollecting(null);
    setDetail(null);
    setInternetDetail(null);
    onNotice("Đã ghi nhận thu tiền hóa đơn.");
    setReload((value) => value + 1);
    await onSaved().catch(() => {
      /* The main view offers retry if refreshing fails after a successful write. */
    });
  }
  function safelyPrint(action: () => void) {
    setPrintError("");
    try {
      action();
    } catch (failure) {
      setPrintError(errorMessage(failure));
    }
  }
  return (
    <>
      <div className="mini-stats">
        <MiniStat
          label="Phải thu trong kỳ"
          value={money(amount)}
          icon={FileText}
        />
        <MiniStat
          label="Đã thu của kỳ"
          value={money(paid)}
          icon={CheckCircle2}
        />
        <MiniStat
          label="Còn phải thu của kỳ"
          value={money(remaining)}
          icon={History}
        />
        <MiniStat
          label="Thực thu hóa đơn trong kỳ"
          value={money(receipts.reduce((sum, item) => sum + item.amount, 0))}
          icon={Wallet}
        />
      </div>
      <div className="tabs" aria-label="Loại hóa đơn">
        {[
          ["household", "Hóa đơn căn hộ", bills.length],
          ["internet", "Internet thu hộ", internet.length],
          ["receipts", "Giao dịch thu phí", receipts.length],
        ].map(([key, label, count]) => (
          <button
            key={key}
            className={tab === key ? "active" : ""}
            onClick={() => {
              setTab(String(key));
              setQuery("");
              setFilter("all");
            }}
          >
            {label} <span>{count}</span>
          </button>
        ))}
      </div>
      {printError && (
        <p role="alert" className="form-error">
          {printError}
        </p>
      )}
      <section className="card collections-card">
        <div className="table-toolbar">
          <div className="search-input">
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Tìm hóa đơn hoặc phiếu thu"
              placeholder={
                tab === "receipts"
                  ? "Tìm phiếu thu, căn hộ, người nộp…"
                  : "Tìm mã hóa đơn, căn hộ, chủ sở hữu…"
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {tab !== "receipts" && (
            <div className="field collections-status">
              <label className="sr-only" htmlFor="collection-status">
                Lọc trạng thái hóa đơn
              </label>
              <SearchSelect
                id="collection-status"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "Tất cả trạng thái" },
                  { value: "unpaid", label: "Còn phải thu" },
                  { value: "paid", label: "Đã thanh toán" },
                  { value: "overdue", label: "Quá hạn" },
                ]}
              />
            </div>
          )}
        </div>
        {tab === "household" &&
          (loading ? (
            <div className="collections-message" role="status">
              Đang tải hóa đơn căn hộ…
            </div>
          ) : error ? (
            <Empty
              title="Chưa tải được hóa đơn"
              description={error}
              action={
                <Button
                  icon={RefreshCw}
                  onClick={() => setReload((value) => value + 1)}
                >
                  Thử lại
                </Button>
              }
            />
          ) : (
            <Table
              rows={bills
                .filter(
                  (bill) =>
                    matches(
                      query,
                      bill.billNumber,
                      bill.apartmentCode,
                      apartment(bill.apartmentId)?.ownerName,
                    ) &&
                    matchesStatus(bill.remaining, bill.amount, bill.dueDate),
                )
                .map((bill) => ({ ...bill, id: bill.apartmentId }))}
              columns={[
                {
                  key: "bill",
                  title: "Hóa đơn theo kỳ",
                  render: (bill) => (
                    <div>
                      <button
                        className="invoice-detail-link"
                        onClick={() => setDetail(bill)}
                      >
                        {bill.billNumber}
                      </button>
                      <small>
                        {periodName(bill.period)} · {bill.items.length} đầu mục
                      </small>
                    </div>
                  ),
                },
                {
                  key: "apartment",
                  title: "Căn hộ / chủ sở hữu",
                  render: (bill) => (
                    <div>
                      <span className="apartment-chip">
                        {bill.apartmentCode}
                      </span>
                      <small>{apartment(bill.apartmentId)?.ownerName}</small>
                    </div>
                  ),
                },
                {
                  key: "amount",
                  title: "Phải thu",
                  className: "align-right",
                  render: (bill) => <strong>{money(bill.amount)}</strong>,
                },
                {
                  key: "paid",
                  title: "Đã thu",
                  className: "align-right",
                  render: (bill) => (
                    <span className="green-text">{money(bill.paidAmount)}</span>
                  ),
                },
                {
                  key: "remaining",
                  title: "Còn phải thu",
                  className: "align-right",
                  render: (bill) => (
                    <span
                      className={bill.remaining > 0 ? "orange-text" : "muted"}
                    >
                      {money(bill.remaining)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  title: "Trạng thái",
                  render: (bill) => <BillStatus bill={bill} />,
                },
                {
                  key: "actions",
                  title: "Thao tác",
                  className: "actions-cell",
                  render: (bill) => (
                    <div className="row-actions">
                      <IconButton
                        icon={Printer}
                        label="In thông báo hóa đơn"
                        onClick={() =>
                          safelyPrint(() => printHouseholdNotice(bill, data))
                        }
                      />
                      {bill.remaining > 0 && (
                        <Button
                          kind="secondary"
                          onClick={() => setCollecting(bill)}
                        >
                          Thu tiền
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              emptyTitle="Chưa có hóa đơn căn hộ trong kỳ"
              emptyDescription="Các khoản dịch vụ, quản lý, gửi xe, điện và nước được gộp theo từng căn hộ khi phát hành."
            />
          ))}
        {tab === "internet" && (
          <Table
            rows={internet.filter(
              (invoice) =>
                matches(
                  query,
                  invoiceLabel(invoice),
                  apartment(invoice.apartmentId)?.code,
                  apartment(invoice.apartmentId)?.ownerName,
                ) &&
                matchesStatus(
                  due(invoice),
                  invoice.amount,
                  feeFor(invoice)?.dueDate ?? "",
                ),
            )}
            columns={[
              {
                key: "bill",
                title: "Hóa đơn Internet",
                render: (invoice) => (
                  <div>
                    <button
                      className="invoice-detail-link"
                      onClick={() => setInternetDetail(invoice)}
                    >
                      {invoiceLabel(invoice)}
                    </button>
                    <small>{feeFor(invoice)?.name}</small>
                  </div>
                ),
              },
              {
                key: "apartment",
                title: "Căn hộ / chủ sở hữu",
                render: (invoice) => (
                  <div>
                    <span className="apartment-chip">
                      {apartment(invoice.apartmentId)?.code}
                    </span>
                    <small>{apartment(invoice.apartmentId)?.ownerName}</small>
                  </div>
                ),
              },
              {
                key: "amount",
                title: "Tiền thu hộ",
                className: "align-right",
                render: (invoice) => <strong>{money(invoice.amount)}</strong>,
              },
              {
                key: "paid",
                title: "Đã thu",
                className: "align-right",
                render: (invoice) => (
                  <span className="green-text">
                    {money(invoice.paidAmount)}
                  </span>
                ),
              },
              {
                key: "remaining",
                title: "Còn phải thu",
                className: "align-right",
                render: (invoice) => money(due(invoice)),
              },
              {
                key: "status",
                title: "Trạng thái",
                render: (invoice) => (
                  <InvoiceStatus invoice={invoice} fee={feeFor(invoice)} />
                ),
              },
              {
                key: "actions",
                title: "Thao tác",
                className: "actions-cell",
                render: (invoice) => (
                  <div className="row-actions">
                    <IconButton
                      icon={Printer}
                      label="In thông báo Internet"
                      onClick={() =>
                        safelyPrint(() => printNotice(invoice, data))
                      }
                    />
                    {due(invoice) > 0 && (
                      <Button
                        kind="secondary"
                        onClick={() => setCollecting(invoice)}
                      >
                        Thu tiền
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
            emptyTitle="Không có chu kỳ Internet bắt đầu trong kỳ"
            emptyDescription="Internet được thu riêng theo kỳ hạn đã đăng ký, chỉ phát sinh hóa đơn khi bắt đầu chu kỳ cước mới."
          />
        )}
        {tab === "receipts" && (
          <Table
            rows={receipts.filter((item) =>
              matches(
                query,
                item.receiptNumber,
                item.payerName,
                item.note,
                apartment(item.apartmentId)?.code,
              ),
            )}
            columns={[
              {
                key: "receipt",
                title: "Phiếu thu",
                render: (item) => (
                  <div>
                    <button
                      className="invoice-detail-link"
                      onClick={() => setReceipt(item)}
                    >
                      {item.receiptNumber}
                    </button>
                    <small>{item.payerName}</small>
                  </div>
                ),
              },
              {
                key: "apartment",
                title: "Căn hộ",
                render: (item) => (
                  <span className="apartment-chip">
                    {apartment(item.apartmentId)?.code}
                  </span>
                ),
              },
              {
                key: "amount",
                title: "Số tiền",
                className: "align-right",
                render: (item) => (
                  <strong className="green-text">{money(item.amount)}</strong>
                ),
              },
              {
                key: "method",
                title: "Hình thức",
                render: (item) =>
                  item.method === "CASH" ? "Tiền mặt" : "Chuyển khoản",
              },
              {
                key: "date",
                title: "Ngày thu",
                render: (item) => displayDate(item.paidAt),
              },
              {
                key: "collector",
                title: "Người thu",
                render: (item) => item.collectorName,
              },
              {
                key: "detail",
                title: "Thao tác",
                className: "actions-cell",
                render: (item) => (
                  <div className="row-actions">
                    <IconButton
                      icon={Printer}
                      label="In phiếu thu"
                      onClick={() =>
                        safelyPrint(() => printCollectionReceipt(item, data))
                      }
                    />
                  </div>
                ),
              },
            ]}
            emptyTitle="Chưa có giao dịch thu phí trong kỳ"
            emptyDescription="Mỗi lần thu hóa đơn căn hộ được hiển thị thành một phiếu, gồm các đầu mục đã thanh toán."
          />
        )}
      </section>
      {detail && (
        <HouseholdBillDetails
          bill={detail}
          onClose={() => setDetail(null)}
          onCollect={() => {
            setDetail(null);
            setCollecting(detail);
          }}
        />
      )}
      {internetDetail && (
        <InvoiceDetails
          invoice={internetDetail}
          fee={feeFor(internetDetail)}
          apartmentCode={apartment(internetDetail.apartmentId)?.code ?? "—"}
          onClose={() => setInternetDetail(null)}
        />
      )}
      {collecting && (
        <InvoiceCollectionDialog
          target={collecting}
          ownerName={apartment(collecting.apartmentId)?.ownerName ?? ""}
          apartmentCode={apartment(collecting.apartmentId)?.code ?? "—"}
          onClose={() => setCollecting(null)}
          onSaved={saved}
        />
      )}
      {receipt && (
        <Modal
          title={`Phiếu thu ${receipt.receiptNumber}`}
          description={`Căn ${apartment(receipt.apartmentId)?.code ?? "—"} · ${displayDate(receipt.paidAt)}`}
          onClose={() => setReceipt(null)}
          wide
        >
          <div className="form-body invoice-breakdown">
            <p>
              Người nộp: <strong>{receipt.payerName}</strong> ·{" "}
              {receipt.method === "CASH" ? "Tiền mặt" : "Chuyển khoản"}
            </p>
            <dl>
              {receipt.payments.map((payment) => {
                const invoice = data.invoices.find(
                  (item) => item.id === payment.invoiceId,
                );
                const fee = invoice && feeFor(invoice);
                return (
                  <div key={payment.id}>
                    <dt>
                      {fee?.name ?? "Khoản thu"}
                      {fee && ` · ${periodName(fee.period)}`}
                    </dt>
                    <dd>{money(payment.amount)}</dd>
                  </div>
                );
              })}
              <div>
                <dt>Tổng tiền đã nhận</dt>
                <dd>
                  <strong>{money(receipt.amount)}</strong>
                </dd>
              </div>
            </dl>
            <p>Người thu: {receipt.collectorName}</p>
            {receipt.note && <p>Ghi chú: {receipt.note}</p>}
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

function BillStatus({ bill }: { bill: HouseholdBill }) {
  if (bill.amount <= 0) return <Badge>Không phát sinh</Badge>;
  if (bill.remaining <= 0) return <Badge tone="green">Đã thanh toán</Badge>;
  if (bill.paidAmount > 0) return <Badge tone="blue">Thu một phần</Badge>;
  return (
    <Badge tone={bill.dueDate < today() ? "red" : "orange"}>
      {bill.dueDate < today() ? "Quá hạn" : "Chưa thanh toán"}
    </Badge>
  );
}

function HouseholdBillDetails({
  bill,
  onClose,
  onCollect,
}: {
  bill: HouseholdBill;
  onClose: () => void;
  onCollect: () => void;
}) {
  const [view, setView] = useState("summary");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const details = bill.items.map((item) => ({
    ...item,
    sections: billingSections(item.billingDetails),
  }));
  const calculated = details.filter((item) => item.sections.length > 0);
  return (
    <Modal
      title={bill.billNumber}
      description={`Căn ${bill.apartmentCode} · ${periodName(bill.period)}`}
      onClose={onClose}
      wide
      className="household-bill-dialog"
    >
      <div className="household-bill-meta">
        <span>
          Hạn thanh toán: <strong>{displayDate(bill.dueDate)}</strong>
        </span>
        <BillStatus bill={bill} />
      </div>
      <dl className="household-bill-totals">
        <div>
          <dt>Tổng phải thu</dt>
          <dd>{money(bill.amount)}</dd>
        </div>
        <div>
          <dt>Đã thu</dt>
          <dd>{money(bill.paidAmount)}</dd>
        </div>
        <div>
          <dt>Còn phải thu</dt>
          <dd>{money(bill.remaining)}</dd>
        </div>
      </dl>
      {calculated.length > 0 && (
        <div
          className="tabs household-bill-tabs"
          role="tablist"
          aria-label="Thông tin hóa đơn"
        >
          {[
            ["summary", "Tổng hợp"],
            ["calculation", "Cách tính"],
          ].map(([key, label], index) => (
            <button
              key={key}
              id={`${id}-${key}-tab`}
              role="tab"
              ref={(element) => {
                tabs.current[index] = element;
              }}
              tabIndex={view === key ? 0 : -1}
              aria-selected={view === key}
              aria-controls={`${id}-panel`}
              className={view === key ? "active" : ""}
              onClick={() => setView(key)}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? 1
                      : 1 - index;
                setView(next === 0 ? "summary" : "calculation");
                tabs.current[next]?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div
        className="household-bill-body"
        id={`${id}-panel`}
        role={calculated.length ? "tabpanel" : undefined}
        aria-labelledby={calculated.length ? `${id}-${view}-tab` : undefined}
      >
        {view === "summary" ? (
          <table className="household-bill-table">
            <caption className="sr-only">Các khoản thu trong hóa đơn</caption>
            <thead>
              <tr>
                <th scope="col">Khoản thu</th>
                <th scope="col">Phải thu</th>
                <th scope="col">Đã thu</th>
                <th scope="col">Còn phải thu</th>
              </tr>
            </thead>
            <tbody>
              {details.map((item) => (
                <tr key={item.invoiceId}>
                  <th scope="row">
                    <strong>{item.name}</strong>
                    {item.sections
                      .filter((section) => section.title === "Chỉ số đã chốt")
                      .flatMap((section) => section.rows)
                      .map((row, index) => (
                        <small key={index}>
                          {row.label} · {row.value}
                        </small>
                      ))}
                  </th>
                  <td>{money(item.amount)}</td>
                  <td className="green-text">{money(item.paidAmount)}</td>
                  <td className={item.remaining > 0 ? "orange-text" : "muted"}>
                    {money(item.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="household-bill-calculations">
            {calculated.map((item) => (
              <section
                key={item.invoiceId}
                aria-label={`Cách tính ${item.name}`}
              >
                <header>
                  <h3>{item.name}</h3>
                  <strong>{money(item.amount)}</strong>
                </header>
                {item.sections.map((section) => (
                  <div key={section.title}>
                    <h4>{section.title}</h4>
                    <dl>
                      {section.rows.map((row, index) => (
                        <div key={index}>
                          <dt>{row.label}</dt>
                          <dd>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
      <footer className="dialog-footer">
        <Button kind="secondary" onClick={onClose}>
          Đóng
        </Button>
        {bill.remaining > 0 && <Button onClick={onCollect}>Thu tiền</Button>}
      </footer>
    </Modal>
  );
}

function InvoiceCollectionDialog({
  target,
  ownerName,
  apartmentCode,
  onClose,
  onSaved,
}: {
  target: HouseholdBill | Invoice;
  ownerName: string;
  apartmentCode: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const balance = "remaining" in target ? target.remaining : due(target);
  const [amount, setAmount] = useState(String(balance)),
    [method, setMethod] = useState("BANK_TRANSFER"),
    [payerName, setPayerName] = useState(ownerName),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const id = useId();
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const received = Number(amount);
    if (
      !Number.isSafeInteger(received) ||
      received <= 0 ||
      received > balance
    ) {
      setError(`Số tiền phải là số nguyên từ 1 đến ${money(balance)}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = { amount: received, method, payerName, note };
      if ("billNumber" in target)
        await request("/household-invoices/collect", "POST", {
          ...body,
          apartmentId: target.apartmentId,
          period: target.period,
        });
      else await api.collect({ ...body, invoiceId: target.id });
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
      title="Thu tiền hóa đơn"
      description={`Căn ${apartmentCode} · ${"billNumber" in target ? target.billNumber : invoiceLabel(target)}`}
      onClose={onClose}
      locked={busy}
    >
      <form onSubmit={submit}>
        <div className="form-body">
          <div className="collection-amount-due">
            Còn phải thu <strong>{money(balance)}</strong>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`${id}-amount`}>
                Số tiền thực nhận (VNĐ) <span className="required">*</span>
              </label>
              <input
                id={`${id}-amount`}
                type="number"
                min="1"
                max={balance}
                step="1"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-method`}>Hình thức</label>
              <SearchSelect
                id={`${id}-method`}
                value={method}
                options={[
                  { value: "BANK_TRANSFER", label: "Chuyển khoản" },
                  { value: "CASH", label: "Tiền mặt" },
                ]}
                onChange={setMethod}
              />
            </div>
            <div className="field full">
              <label htmlFor={`${id}-payer`}>
                Người nộp tiền <span className="required">*</span>
              </label>
              <input
                id={`${id}-payer`}
                required
                maxLength={120}
                value={payerName}
                onChange={(event) => setPayerName(event.target.value)}
              />
            </div>
            <div className="field full">
              <label htmlFor={`${id}-note`}>Ghi chú / mã giao dịch</label>
              <textarea
                id={`${id}-note`}
                rows={2}
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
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
            Xác nhận thu tiền
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
