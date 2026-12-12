/* Hiển thị tổng hợp phải thu, đã thu, công nợ và thực nhận cho các kỳ trong năm. */
import { useId, useState } from "react";
import { availableYears, getFinancialYear } from "../chart-data";
import { money } from "../lib/format";
import type { Bootstrap } from "../types";
import { SearchSelect } from "./SearchSelect";

const columns = [
  { key: "assessed", label: "Phải thu bắt buộc" },
  { key: "collected", label: "Đã thu cho kỳ" },
  { key: "debt", label: "Công nợ" },
  { key: "contributions", label: "Đóng góp" },
  { key: "cash", label: "Thực nhận trong kỳ" },
] as const;

export function FinancialYearTable({
  data,
  today,
  year: controlledYear,
}: {
  data: Bootstrap;
  today: string;
  year?: number;
}) {
  const years = availableYears(today);
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const requestedYear = controlledYear ?? year;
  const selectedYear = years.includes(requestedYear)
    ? requestedYear
    : (years.at(-1) ?? currentYear);
  const summary = getFinancialYear(data, selectedYear, today);
  const id = useId();

  return (
    <div className="financial-year-table">
      {controlledYear === undefined && (
        <div className="financial-year-toolbar">
          <div className="field financial-year-choice">
            <label htmlFor={`${id}-year`}>Năm</label>
            <SearchSelect
              id={`${id}-year`}
              value={String(selectedYear)}
              options={years.map((value) => ({
                value: String(value),
                label: String(value),
              }))}
              onChange={(value) => setYear(Number(value))}
              disabled={!years.length}
            />
          </div>
        </div>
      )}
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label={`Bảng tài chính năm ${selectedYear}`}
      >
        <table>
          <caption className="sr-only">
            Tổng hợp các kỳ tài chính năm {selectedYear}
          </caption>
          <thead>
            <tr>
              <th scope="col">Kỳ</th>
              {columns.map((column) => (
                <th key={column.key} scope="col" className="align-right">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.rows.length ? (
              summary.rows.map((row) => (
                <tr key={row.period}>
                  <th scope="row">
                    {Number(row.period.slice(5))}/{row.period.slice(0, 4)}
                  </th>
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`align-right${column.key === "debt" && row.debt > 0 ? " orange-text" : ""}`}
                    >
                      {money(row[column.key])}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="financial-year-empty">
                  Chưa có kỳ tài chính trong năm này.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Tổng năm</th>
              {columns.map((column) => (
                <td key={column.key} className="align-right">
                  <strong>{money(summary.totals[column.key])}</strong>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
