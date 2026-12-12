/* Kiểm tra giới hạn thời gian, thu phóng và tổng hợp tiền theo mốc lịch. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  createTimelineViewport,
  zoomTimeline,
  timelineScale,
  getTimelineSeries,
  timelineDomain,
  selectTimelinePeriod,
  selectTimelineYear,
} from "../src/cash-timeline.ts";

const day = 86400000;
const stamp = (value) => Date.parse(`${value}T00:00:00Z`);
test("initial timeline covers six reporting months and stops at service start", () => {
  const initial = createTimelineViewport("2027-01", "2027-02-15");
  assert.equal(initial.start, stamp("2026-08-01"));
  assert.equal(initial.end, stamp("2027-02-01"));
  assert.equal(timelineScale(initial), "MONTH");
  assert.equal(
    createTimelineViewport("2026-07", "2026-12-05").start,
    stamp("2026-07-01"),
  );
});

test("fractional wheel zoom preserves the date under the cursor and reverses before the bounds", () => {
  const initial = createTimelineViewport("2027-01", "2028-12-05");
  const anchor = 0.35;
  const underCursor = (range) =>
    range.start + (range.end - range.start) * anchor;
  const zoomed = zoomTimeline(initial, -40, anchor, "2028-12-05");
  assert.ok(zoomed.span < initial.span);
  assert.ok(Math.abs(underCursor(initial) - underCursor(zoomed)) < 1);
  assert.equal(timelineScale(zoomed), "MONTH");
  const restored = zoomTimeline(zoomed, 40, anchor, "2028-12-05");
  assert.ok(Math.abs(restored.start - initial.start) < 1);
  assert.ok(Math.abs(restored.end - initial.end) < 1);
});

test("zoom bounds keep all visible dates within service history while allowing yearly aggregation", () => {
  const initial = createTimelineViewport("2026-12", "2026-12-05");
  const widest = zoomTimeline(initial, 10000, 0.5, "2026-12-05");
  assert.deepEqual(
    { start: widest.start, end: widest.end },
    timelineDomain("2026-12-05"),
  );
  assert.equal(timelineScale(widest), "YEAR");
  const narrowest = zoomTimeline(widest, -10000, 1, "2026-12-05");
  assert.equal(narrowest.end - narrowest.start, 28 * day);
  assert.equal(timelineScale(narrowest), "DAY");
  assert.equal(narrowest.end, stamp("2027-01-01"));
  assert.deepEqual(zoomTimeline(narrowest, -10000, 1, "2026-12-05"), narrowest);
});

test("calendar buckets use Vietnam receipt dates and exclude pre-service, invalid and future receipts", () => {
  const payments = [
    { paidAt: "2026-06-30T16:59:59Z", amount: 999 },
    { paidAt: "2026-06-30T17:00:00Z", amount: 100 },
    { paidAt: "2026-07-31T18:00:00Z", amount: 200 },
    { paidAt: "2026-12-05T16:59:59Z", amount: 300 },
    { paidAt: "2026-12-05T17:00:00Z", amount: 999 },
    { paidAt: "invalid", amount: 999 },
  ];
  const range = selectTimelineYear(2026, "2026-12-05");
  const monthly = getTimelineSeries(payments, range, "2026-12-05");
  assert.deepEqual(
    monthly.map((point) => point.key),
    ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"],
  );
  assert.deepEqual(
    monthly.map((point) => point.total),
    [100, 200, 0, 0, 0, 300],
  );
  const yearly = getTimelineSeries(
    payments,
    zoomTimeline(range, 10000, 0.5, "2026-12-05"),
    "2026-12-05",
  );
  assert.equal(yearly[0].total, 600);
});

test("five-day calendar buckets include both endpoints and the real month end", () => {
  const days = [1, 5, 6, 10, 11, 15, 16, 20, 21, 25, 26, 31];
  const receipts = days.map((value) => ({
    amount: value,
    paidAt: `2027-01-${String(value).padStart(2, "0")}T12:00:00+07:00`,
  }));
  const january = getTimelineSeries(
    receipts,
    selectTimelinePeriod("2027-01", "2027-02-15"),
    "2027-02-15",
  );
  assert.deepEqual(
    january.map((point) => point.label),
    ["5", "10", "15", "20", "25", "31"],
  );
  assert.deepEqual(
    january.map((point) => point.total),
    [6, 16, 26, 36, 46, 57],
  );
  const leap = getTimelineSeries(
    [],
    selectTimelinePeriod("2028-02", "2028-03-01"),
    "2028-03-01",
  );
  assert.equal(leap.at(-1).label, "29");
  const february = getTimelineSeries(
    [{ paidAt: "2027-02-28T12:00:00+07:00", amount: 28 }],
    selectTimelinePeriod("2027-02", "2027-02-28"),
    "2027-02-28",
  );
  assert.deepEqual(
    february.map((point) => point.label),
    ["5", "10", "15", "20", "25", "28"],
  );
  assert.equal(february.at(-1).total, 28);
});

test("invalid and out-of-range selections stay within service dates and never include future receipts", () => {
  const today = "2028-03-04";
  const payments = [
    { paidAt: "2026-07-01T12:00:00+07:00", amount: 70 },
    { paidAt: "2028-03-04T12:00:00+07:00", amount: 100 },
    { paidAt: "2028-03-05T12:00:00+07:00", amount: 999 },
    { paidAt: "2028-04-01T12:00:00+07:00", amount: 999 },
  ];
  const earliest = getTimelineSeries(
    payments,
    selectTimelinePeriod("2026-06", today),
    today,
  );
  assert.equal(earliest[0].key, "2026-07-01");
  assert.equal(
    earliest.reduce((sum, point) => sum + point.total, 0),
    70,
  );
  for (const period of ["invalid", "2028-13", "2028-04"]) {
    const rows = getTimelineSeries(
      payments,
      selectTimelinePeriod(period, today),
      today,
    );
    assert.ok(rows.every((point) => point.key.startsWith("2028-03-")));
    assert.equal(
      rows.reduce((sum, point) => sum + point.total, 0),
      100,
    );
  }
});

test("fractional zoom keeps whole calendar amounts and distinguishes months across years", () => {
  const receipts = [
    { amount: 100, paidAt: "2026-12-01T10:00:00+07:00" },
    { amount: 200, paidAt: "2027-01-31T10:00:00+07:00" },
  ];
  const range = createTimelineViewport("2027-01", "2027-12-05");
  const zoomed = zoomTimeline(range, -40, 0.5, "2027-12-05");
  const rows = getTimelineSeries(receipts, zoomed, "2027-12-05");
  assert.equal(rows.find((point) => point.key === "2026-12").total, 100);
  assert.equal(rows.find((point) => point.key === "2027-01").total, 200);
  assert.ok(
    rows.find((point) => point.key === "2027-01").label.includes("2027"),
  );
});

test("empty service history remains empty without invalid viewport values", () => {
  const initial = createTimelineViewport("2026-05", "2026-06-30");
  const range = zoomTimeline(initial, -100, 0.5, "2026-06-30");
  assert.equal(range.start, range.end);
  assert.deepEqual(getTimelineSeries([], range, "2026-06-30"), []);
  assert.ok(Object.values(range).every(Number.isFinite));
});
