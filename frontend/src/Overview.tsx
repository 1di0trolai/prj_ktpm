/* Hiển thị số liệu tổng quan, lịch sử thu tiền và tình trạng thu phí của từng căn hộ. */
import { useId, useMemo, useState } from "react";
import {
  Building2,
  CarFront,
  CheckCircle2,
  FileText,
  History,
  Search,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type { Apartment, Bootstrap } from "./types";
import { apartmentFinancialRows } from "./finance";
import { getFinancialYear, mandatoryBillKey } from "./chart-data";
import {
  due,
  matches,
  money,
  num,
  paymentMonth,
  periodName,
  today,
} from "./lib/format";
import { Metric, Table } from "./components/ui";
import { FinancialHistory } from "./components/FinancialHistory";
import { MonthPicker } from "./components/MonthPicker";

export function Overview({
  data,
  period,
  onPeriodChange,
  onApartment,
}: {
  data: Bootstrap;
  period: string;
  onPeriodChange: (period: string) => void;
  onApartment: (apartment: Apartment) => void;
}) {
  const [search, setSearch] = useState("");
  const [balanceFilter, setBalanceFilter] = useState("all");
  const id = useId();
  const asOf = today();
  const currentRow = useMemo(
    () =>
      getFinancialYear(data, Number(period.slice(0, 4)), asOf).rows.find(
        (row) => row.period === period,
      ),
    [data, period, asOf],
  );
  const current = currentRow ?? {
    assessed: 0,
    collected: 0,
    debt: 0,
    contributions: 0,
    cash: 0,
    mandatoryCount: 0,
    pendingCount: 0,
  };
  const rows = useMemo(
    () => apartmentFinancialRows(data, period),
    [data, period],
  );
  const fees = new Map(data.fees.map((fee) => [fee.id, fee]));
  const debtCount = currentRow
    ? new Set(
        data.invoices.flatMap((invoice) => {
          const fee = fees.get(invoice.feeId);
          return fee?.period === period && fee.mandatory && due(invoice) > 0
            ? [mandatoryBillKey(invoice, fee)]
            : [];
        }),
      ).size
    : 0;
  const lastPaymentTime = new Date(`${asOf}T23:59:59.999+07:00`).getTime();
  const paymentCount = currentRow
    ? new Set(
        data.payments
          .filter(
            (payment) =>
              new Date(payment.paidAt).getTime() <= lastPaymentTime &&
              paymentMonth(payment.paidAt) === period,
          )
          .map((payment) => payment.collectionId || `payment-${payment.id}`),
      ).size +
      (data.donations ?? []).filter(
        (donation) =>
          new Date(donation.paidAt).getTime() <= lastPaymentTime &&
          paymentMonth(donation.paidAt) === period,
      ).length
    : 0;
  const completion = current.assessed
    ? Math.min(100, (current.collected / current.assessed) * 100)
    : 0;
  const visibleRows = rows.filter(
    (row) =>
      matches(search, row.code, row.ownerName) &&
      (balanceFilter === "all" ||
        (balanceFilter === "debt" ? row.debt > 0 : row.debt <= 0)),
  );

  return (
    <div className="overview">
      <section
        className="card overview-building"
        aria-label="Hiện trạng tòa nhà hiện tại"
      >
        <div>
          <Building2 size={21} aria-hidden="true" />
          <div>
            <span>Căn hộ hiện tại</span>
            <strong>
              {num(
                data.apartments.filter(
                  (apartment) => apartment.status === "OCCUPIED",
                ).length,
              )}
              /{num(data.apartments.length)}
            </strong>
          </div>
        </div>
        <div>
          <Users size={21} aria-hidden="true" />
          <div>
            <span>Cư dân hiện tại</span>
            <strong>{num(data.residents.length)}</strong>
          </div>
        </div>
        <div>
          <CarFront size={21} aria-hidden="true" />
          <div>
            <span>Phương tiện hiện tại</span>
            <strong>{num(data.vehicles.length)}</strong>
          </div>
        </div>
      </section>

      <FinancialHistory data={data} period={period} today={asOf} />

      <section aria-labelledby={`${id}-month-title`}>
        <div className="overview-section-heading">
          <h2 id={`${id}-month-title`}>
            Tài chính {periodName(period).toLocaleLowerCase("vi")}
          </h2>
          <MonthPicker
            label="Kỳ báo cáo"
            value={period}
            onChange={onPeriodChange}
          />
        </div>
        <div className="metrics-grid">
          <Metric
            title="Phải thu bắt buộc"
            value={money(current.assessed)}
            detail={`${num(current.mandatoryCount)} hóa đơn thuộc kỳ`}
            icon={FileText}
            tone="blue"
          />
          <Metric
            title="Đã thu cho kỳ"
            value={money(current.collected)}
            detail={`${num(Math.round(completion * 10) / 10)}% giá trị phí bắt buộc`}
            icon={CheckCircle2}
            tone="green"
          />
          <Metric
            title="Công nợ kỳ này"
            value={money(current.debt)}
            detail={`${num(debtCount)} hóa đơn còn số dư`}
            icon={History}
            tone="orange"
          />
          <Metric
            title="Thực nhận trong kỳ"
            value={money(current.cash)}
            detail={`${num(paymentCount)} giao dịch · Hóa đơn và quyên góp`}
            icon={Wallet}
            tone="purple"
          />
        </div>
      </section>

      <section
        className="card overview-apartments"
        aria-labelledby={`${id}-apartments-title`}
      >
        <div className="card-header">
          <div>
            <h2 id={`${id}-apartments-title`}>Thu phí theo căn hộ</h2>
            <p>{periodName(period)} · Hóa đơn và quyên góp theo căn hộ</p>
          </div>
        </div>
        <div className="table-toolbar">
          <div className="search-input">
            <Search size={17} aria-hidden="true" />
            <label className="sr-only" htmlFor={`${id}-search`}>
              Tìm căn hộ hoặc chủ sở hữu
            </label>
            <input
              id={`${id}-search`}
              placeholder="Tìm căn hộ hoặc chủ sở hữu…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                aria-label="Xóa tìm kiếm căn hộ"
                onClick={() => setSearch("")}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          <select
            aria-label="Lọc công nợ căn hộ"
            value={balanceFilter}
            onChange={(event) => setBalanceFilter(event.target.value)}
          >
            <option value="all">Tất cả căn hộ</option>
            <option value="debt">Còn công nợ</option>
            <option value="settled">Không còn dư nợ</option>
          </select>
        </div>
        <Table
          key={period}
          rows={visibleRows}
          columns={[
            {
              key: "apartment",
              title: "Căn hộ / chủ sở hữu",
              render: (row) => (
                <button className="cell-link" onClick={() => onApartment(row)}>
                  <div>
                    <strong className="blue-text">{row.code}</strong>
                    <small>{row.ownerName}</small>
                  </div>
                </button>
              ),
            },
            {
              key: "total",
              title: "Phải thu bắt buộc",
              className: "align-right",
              render: (row) => money(row.total),
            },
            {
              key: "paid",
              title: "Đã thu cho kỳ",
              className: "align-right",
              render: (row) => (
                <span className="green-text">{money(row.paid)}</span>
              ),
            },
            {
              key: "debt",
              title: "Công nợ",
              className: "align-right",
              render: (row) => (
                <strong className={row.debt > 0 ? "orange-text" : "muted"}>
                  {money(row.debt)}
                </strong>
              ),
            },
            {
              key: "contributions",
              title: "Đóng góp tự nguyện",
              className: "align-right",
              render: (row) => money(row.contributions),
            },
          ]}
          emptyTitle="Chưa có căn hộ phù hợp"
          emptyDescription="Thử đổi kỳ, từ khóa tìm kiếm hoặc bộ lọc công nợ."
        />
      </section>
    </div>
  );
}
