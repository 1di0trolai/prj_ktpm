/* Tính miền thời gian, mức thu phóng và các mốc tổng hợp cho biểu đồ tiền thực nhận. */
import {
  SERVICE_START,
  paymentDate,
  type CashScale,
  type CashReceipt,
} from "./chart-data";

const DAY = 86_400_000;
const MIN_SPAN = 28 * DAY;
const YEAR_SCALE_SPAN = 18 * (365.25 / 12) * DAY;

export interface TimelineViewport {
  /** UTC timestamps representing calendar dates in Vietnam; end is exclusive. */
  start: number;
  end: number;
  /** Requested zoom width, including when history is shorter than that width. */
  span: number;
}

export interface TimelinePoint {
  key: string;
  label: string;
  total: number;
  start: number;
  end: number;
}

const receiptCache = new WeakMap<
  CashReceipt[],
  { today: string; receipts: { date: number; amount: number }[] }
>();

function calendarDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(date) &&
    new Date(date).toISOString().slice(0, 10) === value
    ? date
    : null;
}

function periodStart(period: string): number | null {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
    ? calendarDate(`${period}-01`)
    : null;
}

function monthStart(timestamp: number, offset = 0): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function timelineDomain(today: string): { start: number; end: number } {
  const start = calendarDate(SERVICE_START)!;
  const current = calendarDate(today) ?? start;
  return { start, end: current < start ? start : monthStart(current, 1) };
}

function fitViewport(
  start: number,
  span: number,
  today: string,
): TimelineViewport {
  const domain = timelineDomain(today);
  const domainSpan = domain.end - domain.start;
  const requested = clamp(span, MIN_SPAN, Math.max(domainSpan, 730 * DAY));
  const width = Math.min(requested, domainSpan);
  const fittedStart = clamp(start, domain.start, domain.end - width);
  return { start: fittedStart, end: fittedStart + width, span: requested };
}

function selectedMonth(period: string, today: string): number {
  const domain = timelineDomain(today);
  const requested = periodStart(period) ?? monthStart(domain.end - 1);
  return clamp(
    requested,
    domain.start,
    Math.max(domain.start, monthStart(domain.end - 1)),
  );
}

/** Start with the six calendar months ending in the selected reporting month. */
export function createTimelineViewport(
  period: string,
  today: string,
): TimelineViewport {
  const selected = selectedMonth(period, today);
  const start = monthStart(selected, -5);
  const end = monthStart(selected, 1);
  const domain = timelineDomain(today);
  return {
    start: Math.max(start, domain.start),
    end: Math.min(end, domain.end),
    span: end - start,
  };
}

/** A positive wheel delta zooms out while retaining the date under the cursor. */
export function zoomTimeline(
  viewport: TimelineViewport,
  deltaPixels: number,
  anchor: number,
  today: string,
): TimelineViewport {
  if (!Number.isFinite(deltaPixels) || deltaPixels === 0) return viewport;
  const domain = timelineDomain(today);
  const maximum = Math.max(domain.end - domain.start, 730 * DAY);
  const ratio = Number.isFinite(anchor) ? clamp(anchor, 0, 1) : 0.5;
  const span = clamp(
    viewport.span * Math.exp(clamp(deltaPixels, -10_000, 10_000) * 0.0025),
    MIN_SPAN,
    maximum,
  );
  const width = Math.min(span, domain.end - domain.start);
  const cursorDate = viewport.start + (viewport.end - viewport.start) * ratio;
  return fitViewport(cursorDate - width * ratio, span, today);
}

export function timelineScale(viewport: TimelineViewport): CashScale {
  return viewport.span >= YEAR_SCALE_SPAN
    ? "YEAR"
    : viewport.span <= 45 * DAY
      ? "DAY"
      : "MONTH";
}

export function selectTimelinePeriod(
  period: string,
  today: string,
): TimelineViewport {
  const start = selectedMonth(period, today);
  return fitViewport(start, monthStart(start, 1) - start, today);
}

export function selectTimelineYear(
  year: number,
  today: string,
): TimelineViewport {
  const domain = timelineDomain(today);
  const fallback = new Date(domain.end - 1).getUTCFullYear();
  const selected = clamp(
    Number.isInteger(year) ? year : fallback,
    2026,
    fallback,
  );
  const start = Date.UTC(selected, 0, 1);
  const end = Date.UTC(selected + 1, 0, 1);
  return {
    start: Math.max(start, domain.start),
    end: Math.min(end, domain.end),
    span: end - start,
  };
}

export function drillTimelinePoint(
  viewport: TimelineViewport,
  point: TimelinePoint,
  today: string,
): TimelineViewport {
  const scale = timelineScale(viewport);
  if (scale === "YEAR") return selectTimelineYear(Number(point.key), today);
  if (scale === "MONTH") return selectTimelinePeriod(point.key, today);
  return viewport;
}

function receiptCalendarDate(paidAt: string): number | null {
  const date = paymentDate(paidAt);
  return date === null ? null : calendarDate(date);
}

function datedReceipts(payments: CashReceipt[], today: string) {
  const cached = receiptCache.get(payments);
  if (cached?.today === today) return cached.receipts;
  const domain = timelineDomain(today);
  const through = calendarDate(today) ?? domain.start;
  const receipts = payments.flatMap((payment) => {
    const date = receiptCalendarDate(payment.paidAt);
    return date !== null && date >= domain.start && date <= through
      ? [{ date, amount: payment.amount }]
      : [];
  });
  receiptCache.set(payments, { today, receipts });
  return receipts;
}

/** Natural calendar buckets retain their complete totals while the viewport moves. */
export function getTimelineSeries(
  payments: CashReceipt[],
  viewport: TimelineViewport,
  today: string,
): TimelinePoint[] {
  const domain = timelineDomain(today);
  const start = Math.max(viewport.start, domain.start);
  const end = Math.min(viewport.end, domain.end);
  if (end <= start) return [];
  const scale = timelineScale(viewport);
  const points: TimelinePoint[] = [];
  let cursor =
    scale === "YEAR"
      ? Date.UTC(new Date(start).getUTCFullYear(), 0, 1)
      : monthStart(start);
  while (cursor < end) {
    const date = new Date(cursor);
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const period = `${year}-${String(month + 1).padStart(2, "0")}`;
    if (scale === "YEAR") {
      const next = Date.UTC(year + 1, 0, 1);
      points.push({
        key: String(year),
        label: String(year),
        total: 0,
        start: Math.max(cursor, domain.start),
        end: Math.min(next, domain.end),
      });
      cursor = next;
      continue;
    }
    const next = monthStart(cursor, 1);
    if (scale === "MONTH") {
      points.push({
        key: period,
        label: `T${month + 1}`,
        total: 0,
        start: Math.max(cursor, domain.start),
        end: Math.min(next, domain.end),
      });
    } else {
      for (let bucket = 0; bucket < 6; bucket++) {
        const bucketStart = Date.UTC(year, month, bucket * 5 + 1);
        const bucketEnd =
          bucket === 5 ? next : Date.UTC(year, month, (bucket + 1) * 5 + 1);
        if (bucketEnd <= start || bucketStart >= end) continue;
        const lastDay = new Date(bucketEnd - DAY).getUTCDate();
        points.push({
          key: `${period}-${String(bucket * 5 + 1).padStart(2, "0")}`,
          label: String(lastDay),
          total: 0,
          start: Math.max(bucketStart, domain.start),
          end: Math.min(bucketEnd, domain.end),
        });
      }
    }
    cursor = next;
  }
  const multipleYears =
    new Set(points.map((point) => new Date(point.start).getUTCFullYear()))
      .size > 1;
  const multipleMonths =
    new Set(points.map((point) => point.key.slice(0, 7))).size > 1;
  for (const point of points) {
    if (scale === "MONTH" && multipleYears)
      point.label += `/${new Date(point.start).getUTCFullYear()}`;
    if (scale === "DAY" && multipleMonths)
      point.label += `/${new Date(point.start).getUTCMonth() + 1}`;
  }
  for (const receipt of datedReceipts(payments, today)) {
    const point = points.find(
      (bucket) => receipt.date >= bucket.start && receipt.date < bucket.end,
    );
    if (point) point.total += receipt.amount;
  }
  return points;
}
