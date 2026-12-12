/* Chuyển đổi giữa biểu đồ thực nhận và bảng tổng hợp số liệu theo năm. */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Bootstrap } from "../types";
import { availableYears, cashReceipts } from "../chart-data";
import { CashChart } from "./CashChart";
import { FinancialYearTable } from "./FinancialYearTable";
import { SearchSelect } from "./SearchSelect";

const views = ["Biểu đồ thực nhận", "Bảng số liệu"];
export function FinancialHistory({
  data,
  period,
  today,
}: {
  data: Bootstrap;
  period: string;
  today: string;
}) {
  const [view, setView] = useState(0);
  const receipts = useMemo(
    () => cashReceipts(data),
    [data.payments, data.donations],
  );
  const [tableYear, setTableYear] = useState(Number(today.slice(0, 4)));
  const years = availableYears(today);
  const selectedYear = years.includes(tableYear)
    ? tableYear
    : (years.at(-1) ?? Number(today.slice(0, 4)));
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelId = `${id}-panel`;

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight":
        next = (index + 1) % views.length;
        break;
      case "ArrowLeft":
        next = (index + views.length - 1) % views.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = views.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    setView(next);
    tabs.current[next]?.focus();
  }

  return (
    <section
      className={`card financial-history${view === 0 ? " is-chart" : ""}`}
      aria-label="Lịch sử tài chính"
    >
      <div className="financial-history-header">
        <div
          className="financial-history-tabs"
          role="tablist"
          aria-label="Cách xem lịch sử tài chính"
        >
          {views.map((label, index) => (
            <button
              key={label}
              type="button"
              id={`${id}-tab-${index}`}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              role="tab"
              aria-selected={view === index}
              aria-controls={panelId}
              tabIndex={view === index ? 0 : -1}
              onClick={() => setView(index)}
              onKeyDown={(event) => moveTab(event, index)}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 1 && (
          <div className="field financial-year-choice">
            <label htmlFor={`${id}-year`}>Năm</label>
            <SearchSelect
              id={`${id}-year`}
              value={String(selectedYear)}
              options={years.map((year) => ({
                value: String(year),
                label: String(year),
              }))}
              onChange={(value) => setTableYear(Number(value))}
              disabled={!years.length}
            />
          </div>
        )}
      </div>
      <div
        id={panelId}
        role="tabpanel"
        tabIndex={0}
        aria-labelledby={`${id}-tab-${view}`}
        className="financial-history-panel"
      >
        {view === 0 ? (
          <CashChart payments={receipts} period={period} today={today} />
        ) : (
          <FinancialYearTable data={data} today={today} year={selectedYear} />
        )}
      </div>
    </section>
  );
}
