/* Hiển thị biểu đồ tiền thực nhận, hỗ trợ thu phóng bằng Ctrl và con lăn chuột. */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CashScale as Scale } from "../chart-data";
import {
  createTimelineViewport,
  drillTimelinePoint,
  getTimelineSeries,
  timelineScale,
  zoomTimeline,
  type TimelinePoint,
  type TimelineViewport,
} from "../cash-timeline";
import { money, num, periodName } from "../lib/format";
import type { CashReceipt } from "../chart-data";

const scaleNames: Record<Scale, string> = {
  YEAR: "Theo năm",
  MONTH: "Theo kỳ",
  DAY: "Theo mốc 5 ngày",
};

function axisMaximum(value: number) {
  if (!(value > 0)) return 100000;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const ratio = value / magnitude;
  return (
    ([1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((step) => step >= ratio) ??
      10) * magnitude
  );
}

function axisLabel(value: number, maximum: number) {
  if (maximum >= 1e9) return `${num(value / 1e9)} tỷ`;
  if (maximum >= 1e6) return `${num(value / 1e6)} tr`;
  if (maximum >= 1e3) return `${num(value / 1e3)} nghìn`;
  return num(value);
}

const dateKey = (time: number) => new Date(time).toISOString().slice(0, 10);
const monthLabel = (time: number) => {
  const key = dateKey(time);
  return `${key.slice(5, 7)}/${key.slice(0, 4)}`;
};

function pointLabel(point: TimelinePoint, scale: Scale) {
  const start = dateKey(point.start),
    end = dateKey(point.end - 1);
  if (scale === "YEAR") return `Năm ${start.slice(0, 4)}`;
  if (scale === "MONTH") return periodName(start.slice(0, 7));
  return `Ngày ${Number(start.slice(8))}–${Number(end.slice(8))}, ${periodName(start.slice(0, 7)).toLocaleLowerCase("vi")}`;
}

function pointDomain(viewport: TimelineViewport, series: TimelinePoint[]) {
  const first = series[0],
    last = series.at(-1);
  return {
    start: viewport.start + (first ? (first.end - first.start) / 2 : 0),
    end: viewport.end - (last ? (last.end - last.start) / 2 : 0),
  };
}

export function CashChart({
  payments,
  period,
  today,
}: {
  payments: CashReceipt[];
  period: string;
  today: string;
}) {
  const [viewport, setViewport] = useState(() =>
      createTimelineViewport(period, today),
    ),
    [frame, setFrame] = useState({ width: 800, height: 400 }),
    [activeKey, setActiveKey] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null),
    id = useId(),
    scale = timelineScale(viewport);

  useEffect(() => {
    setViewport(createTimelineViewport(period, today));
    setActiveKey(null);
  }, [period, today]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    function resize(nextWidth: number, nextHeight: number) {
      if (nextWidth <= 0 || nextHeight <= 0) return;
      const size = {
        width: Math.round(nextWidth),
        height: Math.round(nextHeight),
      };
      setFrame((current) =>
        current.width === size.width && current.height === size.height
          ? current
          : size,
      );
    }
    const rect = element.getBoundingClientRect();
    resize(rect.width, rect.height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    function wheel(event: WheelEvent) {
      if (!event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = element!.getBoundingClientRect(),
        measuredWidth = rect.width || frame.width,
        axisLeft = measuredWidth < 420 ? 66 : 78,
        plotWidth = Math.max(100, measuredWidth - 24 - axisLeft),
        anchor = Math.max(
          0,
          Math.min(1, (event.clientX - rect.left - axisLeft) / plotWidth),
        ),
        delta =
          event.deltaY *
          (event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? rect.height || frame.height
              : 1);
      setViewport((current) => {
        const domain = pointDomain(
          current,
          getTimelineSeries(payments, current, today),
        );
        const cursorDate = domain.start + (domain.end - domain.start) * anchor;
        const calendarAnchor =
          anchor === 0 || anchor === 1
            ? anchor
            : (cursorDate - current.start) /
              Math.max(1, current.end - current.start);
        return zoomTimeline(current, delta, calendarAnchor, today);
      });
      setActiveKey(null);
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [payments, today, frame.width, frame.height]);

  const series = useMemo(
      () => getTimelineSeries(payments, viewport, today),
      [payments, viewport, today],
    ),
    { width, height } = frame,
    maximum = axisMaximum(Math.max(0, ...series.map((point) => point.total))),
    left = width < 420 ? 66 : 78,
    right = width - 24,
    top = 22,
    plotWidth = Math.max(100, right - left),
    bottom = Math.max(top + 1, height - 36),
    plotHeight = bottom - top,
    domain = pointDomain(viewport, series),
    x = (point: TimelinePoint) =>
      left +
      (domain.end <= domain.start
        ? 0.5
        : Math.max(
            0,
            Math.min(
              1,
              ((point.start + point.end) / 2 - domain.start) /
                (domain.end - domain.start),
            ),
          )) *
        plotWidth,
    y = (total: number) => bottom - (Math.max(0, total) / maximum) * plotHeight,
    points = series.map((point) => `${x(point)},${y(point.total)}`).join(" "),
    activePoint = series.find((point) => point.key === activeKey),
    first = dateKey(viewport.start),
    last = dateKey(viewport.end - 1),
    rangeLabel =
      scale === "YEAR"
        ? first.slice(0, 4) === last.slice(0, 4)
          ? `Năm ${first.slice(0, 4)}`
          : `${first.slice(0, 4)}–${last.slice(0, 4)}`
        : first.slice(0, 7) === last.slice(0, 7)
          ? periodName(first.slice(0, 7))
          : `${monthLabel(viewport.start)}–${monthLabel(viewport.end - 1)}`;
  let lastLabelX = -Infinity;
  const labelKeys = new Set(
    series
      .filter((point) => {
        const position = x(point);
        if (position - lastLabelX < (scale === "DAY" ? 48 : 66)) return false;
        lastLabelX = position;
        return true;
      })
      .map((point) => point.key),
  );

  function drillInto(point: TimelinePoint) {
    if (scale === "DAY") return;
    setViewport((current) => drillTimelinePoint(current, point, today));
    setActiveKey(null);
  }

  return (
    <div className="cash-chart">
      <div
        className="cash-chart-plot"
        ref={container}
        tabIndex={0}
        role="group"
        aria-label="Vùng biểu đồ tiền thực nhận"
        data-scale={scale}
        data-range-start={first}
        data-range-end={last}
        onKeyDown={(event) => {
          if (!event.ctrlKey || !["+", "=", "-", "_"].includes(event.key))
            return;
          event.preventDefault();
          event.stopPropagation();
          const delta = event.key === "-" || event.key === "_" ? 180 : -180;
          setViewport((current) => zoomTimeline(current, delta, 0.5, today));
          setActiveKey(null);
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width="100%"
          height="100%"
          role="group"
          aria-labelledby={`${id}-title ${id}-description`}
        >
          <title id={`${id}-title`}>
            Biểu đồ tiền thực nhận — {rangeLabel}
          </title>
          <desc id={`${id}-description`}>
            {scaleNames[scale]}. Đơn vị đồng Việt Nam. Giữ Ctrl và cuộn chuột
            trên biểu đồ để thay đổi khoảng thời gian quanh con trỏ.
          </desc>
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2764e7" stopOpacity=".13" />
              <stop offset="100%" stopColor="#2764e7" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((step) => {
            const value = (maximum * step) / 4,
              position = y(value);
            return (
              <g key={step}>
                <line
                  x1={left}
                  y1={position}
                  x2={right}
                  y2={position}
                  className="cash-chart-grid"
                />
                <text
                  x={left - 12}
                  y={position + 4}
                  textAnchor="end"
                  className="cash-chart-label"
                >
                  {axisLabel(value, maximum)}
                </text>
              </g>
            );
          })}
          <line
            x1={left}
            y1={top}
            x2={left}
            y2={bottom}
            className="cash-chart-axis"
          />
          <line
            x1={left}
            y1={bottom}
            x2={right}
            y2={bottom}
            className="cash-chart-axis"
          />
          {series.length > 1 && (
            <>
              <polygon
                points={`${x(series[0])},${bottom} ${points} ${x(series[series.length - 1])},${bottom}`}
                fill={`url(#${id}-fill)`}
              />
              <polyline points={points} className="cash-chart-line" />
            </>
          )}
          {series.map((point) => {
            const label = pointLabel(point, scale),
              isActive = point.key === activeKey;
            return (
              <g key={point.key}>
                {isActive && (
                  <line
                    x1={x(point)}
                    y1={top}
                    x2={x(point)}
                    y2={bottom}
                    className="cash-chart-guide"
                  />
                )}
                <g
                  className={`cash-chart-point ${isActive ? "is-active" : ""}`}
                  role={scale === "DAY" ? "img" : "button"}
                  tabIndex={0}
                  aria-label={`${label}: ${money(point.total)}${scale === "DAY" ? "" : ". Xem chi tiết"}`}
                  onMouseEnter={() => setActiveKey(point.key)}
                  onMouseLeave={() => setActiveKey(null)}
                  onFocus={() => setActiveKey(point.key)}
                  onBlur={() => setActiveKey(null)}
                  onClick={() => drillInto(point)}
                  onKeyDown={(event) => {
                    if (
                      (event.key === "Enter" || event.key === " ") &&
                      scale !== "DAY"
                    ) {
                      event.preventDefault();
                      drillInto(point);
                    }
                  }}
                >
                  <circle
                    cx={x(point)}
                    cy={y(point.total)}
                    r="15"
                    fill="transparent"
                  />
                  <circle
                    cx={x(point)}
                    cy={y(point.total)}
                    r={isActive ? 6 : 4.5}
                    className="cash-chart-dot"
                  />
                  <title>
                    {label}: {money(point.total)}
                  </title>
                </g>
                {labelKeys.has(point.key) && (
                  <text
                    x={x(point)}
                    y={bottom + 24}
                    textAnchor="middle"
                    className="cash-chart-label"
                  >
                    {point.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {activePoint && (
          <div
            className="cash-chart-tooltip"
            role="status"
            style={{
              left: `${Math.max(14, Math.min(86, (x(activePoint) / width) * 100))}%`,
              top: `${Math.max(0, (y(activePoint.total) / height) * 100)}%`,
            }}
          >
            <span>{pointLabel(activePoint, scale)}</span>
            <strong>{money(activePoint.total)}</strong>
          </div>
        )}
      </div>
      <div className="cash-chart-footer">
        <span className="cash-chart-series-name">
          <i aria-hidden="true" />
          Tiền thực nhận
        </span>
        <span>Đơn vị: VNĐ</span>
      </div>
    </div>
  );
}
