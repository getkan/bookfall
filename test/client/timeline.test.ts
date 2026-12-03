import { strict as assert } from "node:assert";
import { test } from "node:test";
import { addDays, calendarBoundary, extendInitialGap, geometry, initialTimelinePages, layoutDay, readingConnections, timelineDays, utcMonthStart } from "../../src/client/timeline.ts";
import type { ReadingEvent, TimelinePage } from "../../src/client/api.ts";

const event = (id: number, rank: number, type: ReadingEvent["type"] = "START"): ReadingEvent => ({
  id: String(id), reading_id: String(id), type, date: "2026-01-01T00:00:00Z", start_rank: rank,
  title: `Book ${id}`, author: "Author", rating: null, format: null,
});

test("connects a reading pair through fourteen days, but fades longer and unloaded pairs", () => {
  const start = { event: event(1, 1), x: 120, top: 1500, bottom: 1576 };
  const finish = {
    event: { ...event(2, 1, "FINISH"), reading_id: "1", date: "2026-01-15T00:00:00Z" },
    x: 190, top: 100, bottom: 176,
  };
  assert.deepEqual(readingConnections([start, finish], 1600), [{
    readingId: "1", kind: "connected", from: { x: 120, y: 1500 }, to: { x: 190, y: 176 },
  }]);
  const longer = { ...finish, event: { ...finish.event, date: "2026-01-15T00:00:00.001Z" } };
  const fading = readingConnections([start, longer], 1600);
  assert.deepEqual(fading.map(({ kind }) => kind), ["started", "finished"]);
  assert.ok(fading[0].to.y < fading[0].from.y);
  assert.ok(fading[1].to.y > fading[1].from.y);
  assert.ok(fading[0].to.y > fading[1].to.y, "long reads retain a gap between fading ends");
  assert.equal(readingConnections([start], 1600)[0].kind, "started");
  assert.equal(readingConnections([finish], 1600)[0].kind, "finished");
  assert.deepEqual(readingConnections([start, { ...finish, event: { ...finish.event, reading_id: "3" } }], 1600)
    .map(({ kind }) => kind), ["started", "finished"], "never pair different books sharing a rank");
});

test("connects same-day collision offsets and clips fading tails at the loaded boundaries", () => {
  const start = { event: event(1, 1), x: 100, top: 76, bottom: 152 };
  const finish = { event: { ...event(2, 1, "FINISH"), reading_id: "1" }, x: 170, top: 0, bottom: 76 };
  const [connection] = readingConnections([start, finish], 152);
  assert.deepEqual(connection.from, { x: 100, y: 76 });
  assert.deepEqual(connection.to, { x: 170, y: 76 });
  assert.equal(readingConnections([start], 152)[0].to.y, 0);
  assert.equal(readingConnections([finish], 152)[0].to.y, 152);
  assert.deepEqual(readingConnections([], 0), []);
});

test("marks the initial month, later months, and new years without marking other days", () => {
  const first = "2026-12-02";
  assert.deepEqual(calendarBoundary(first, first), { month: "December", year: "2026" });
  assert.equal(calendarBoundary("2026-12-01", first), null);
  assert.deepEqual(calendarBoundary("2026-11-30", first), { month: "November", year: "2026" });
  assert.deepEqual(calendarBoundary("2026-01-31", first), { month: "January", year: "2026" });
  assert.deepEqual(calendarBoundary("2025-12-31", first), { month: "December", year: "2025" });
  assert.equal(calendarBoundary("2024-02-28", "2024-02-15"), null);
  assert.deepEqual(calendarBoundary("2024-02-29", first), { month: "February", year: "2024" });
});

test("starts in the UTC month and fills empty dates around the initial pages", () => {
  assert.equal(utcMonthStart(new Date("2027-01-01T00:15:00Z")), "2027-01-01");
  assert.equal(utcMonthStart(new Date("2027-01-01T00:15:00+02:00")), "2026-12-01");
  const page = (from: string | null, through: string | null): TimelinePage => ({
    revision: "r", bounds: { first_date: "2026-01-01", last_date: "2026-12-02" },
    span: from && through ? { from, through } : null, reading_events: [], next_cursor: null,
  });
  const spans = (older: TimelinePage, newer: TimelinePage, month: string) =>
    initialTimelinePages(older, newer, month).pages.map((item) => item.span);
  assert.deepEqual(spans(page("2026-11-03", "2026-12-02"), page("2027-01-01", "2027-01-30"), "2026-12-01"),
    [{ from: "2026-11-03", through: "2026-12-02" }, { from: "2026-12-03", through: "2026-12-31" },
      { from: "2027-01-01", through: "2027-01-30" }]);
  assert.deepEqual(spans(page("2026-11-03", "2026-12-02"), page(null, null), "2027-02-01"),
    [{ from: "2027-01-02", through: "2027-01-31" }, { from: "2027-02-01", through: "2027-02-01" }]);
  assert.deepEqual(spans(page(null, null), page("2026-01-15", "2026-02-13"), "2026-01-01"),
    [{ from: "2026-01-01", through: "2026-01-01" }, { from: "2026-01-02", through: "2026-01-14" },
      { from: "2026-01-15", through: "2026-02-13" }]);
  assert.deepEqual(spans(page(null, null), page(null, null), "2026-12-01"),
    [{ from: "2026-12-01", through: "2026-12-01" }]);
});

test("bounds the initial empty gap for distant readings", () => {
  const older: TimelinePage = {
    revision: "r", bounds: { first_date: "1990-01-01", last_date: "1990-01-01" },
    span: { from: "1990-01-01", through: "1990-01-01" }, reading_events: [], next_cursor: null,
  };
  const newer: TimelinePage = { ...older, span: null };
  const { pages, pendingOlder } = initialTimelinePages(older, newer, "2026-12-01");
  assert.equal(timelineDays(pages).length, 31, "initial load includes only 30 empty days and the current month anchor");
  assert.equal(pendingOlder, older);
});

test("attaches a distant page when the remaining gap fits in one batch", () => {
  const month = "2026-12-01";
  const page = (date: string): TimelinePage => ({
    revision: "r", bounds: { first_date: date, last_date: date },
    span: { from: date, through: date }, reading_events: [], next_cursor: null,
  });
  const noNewer = { ...page(month), span: null };
  const exact = page(addDays(month, -31));
  const over = page(addDays(month, -32));
  assert.equal(initialTimelinePages(exact, noNewer, month).pendingOlder, null);
  const initial = initialTimelinePages(over, noNewer, month);
  assert.equal(initial.pendingOlder, over);
  const result = extendInitialGap(initial.pages, over, "older");
  assert.equal(result.pending, null);
  assert.equal(timelineDays(result.pages).length, 33);
});

test("extends distant initial gaps in both directions without losing dates or event pages", () => {
  const month = "2026-12-01";
  const old = addDays(month, -100);
  const future = addDays(month, 100);
  const page = (date: string, id: number): TimelinePage => ({
    revision: "r", bounds: { first_date: old, last_date: future },
    span: { from: date, through: date },
    reading_events: [{ ...event(id, 1), date: `${date}T00:00:00Z` }],
    next_cursor: `${id}-cursor`,
  });
  const older = page(old, 1);
  const newer = page(future, 2);
  const initial = initialTimelinePages(older, newer, month);
  let pages = initial.pages;
  assert.equal(timelineDays(pages).length, 61);
  assert.equal(initial.pendingOlder, older);
  assert.equal(initial.pendingNewer, newer);

  for (const [direction, initialPending] of [["older", initial.pendingOlder], ["newer", initial.pendingNewer]] as const) {
    let pending: TimelinePage | null = initialPending;
    while (pending) {
      const previous = timelineDays(pages).length;
      const result = extendInitialGap(pages, pending, direction);
      pages = result.pages;
      pending = result.pending;
      assert.ok(timelineDays(pages).length - previous <= 31);
    }
  }
  const dates = timelineDays(pages);
  assert.equal(dates.length, 201);
  assert.equal(dates[0], future);
  assert.equal(dates.at(-1), old);
  for (let i = 1; i < dates.length; i++) assert.equal(dates[i], addDays(dates[i - 1], -1));
  assert.deepEqual(pages.flatMap((item) => item.reading_events.map((record) => record.id)), ["1", "2"]);
  assert.equal(pages[0].next_cursor, "1-cursor");
  assert.equal(pages.at(-1)?.next_cursor, "2-cursor");
});

test("orders dates newest first across page and year boundaries", () => {
  const page = (from: string, through: string): TimelinePage => ({
    revision: "r", bounds: { first_date: "2025-12-30", last_date: "2026-01-02" },
    span: { from, through }, reading_events: [], next_cursor: null,
  });
  assert.deepEqual(timelineDays([page("2025-12-30", "2025-12-31"), page("2026-01-01", "2026-01-02")]),
    ["2026-01-02", "2026-01-01", "2025-12-31", "2025-12-30"]);
});

test("chooses only supported columns and fits narrow screens", () => {
  assert.equal(geometry(716).columns, 4);
  assert.equal(geometry(1087).columns, 4);
  assert.equal(geometry(1088).columns, 6);
  assert.equal(geometry(1400).columns, 8);
  assert.equal(geometry(2024).columns, 12);
  const narrow = geometry(320);
  assert.equal(narrow.columns, 4);
  assert.ok(narrow.columns * narrow.columnWidth + narrow.labelWidth <= 320);
});

test("keeps the existing mobile cards and reserves room for larger desktop cards", () => {
  const pair = [event(1, 1, "FINISH"), event(2, 1)];
  const mobile = geometry(360);
  assert.ok(Math.abs(mobile.labelWidth - 360 * 140 / 716) < 0.001);
  assert.equal(layoutDay(pair, mobile).height, 168);
  assert.equal(layoutDay(pair, geometry(767)).height, 168);

  const desktop = geometry(1100);
  assert.ok(desktop.labelWidth > geometry(767).labelWidth);
  const layout = layoutDay(pair, desktop);
  assert.equal(layout.height, 184);
  assert.equal(layout.items[1].y, 100, "desktop cards still leave a visible connector gap");
});

test("stacks collisions in their shared column without intersection", () => {
  const g = geometry(716);
  const pair = layoutDay([event(1, 1), event(2, 5)], g);
  assert.equal(pair.height, 152);
  assert.deepEqual(pair.items.map((item) => item.x), [214, 214]);
  assert.deepEqual(pair.items.map((item) => item.y), [0, 76]);

  const crowded = layoutDay([
    event(1, 1), event(2, 5), event(3, 9), event(4, 2), event(5, 6),
    event(6, 1, "FINISH"),
  ], g);
  assert.ok(crowded.height > 152);
  for (const [i, a] of crowded.items.entries()) {
    assert.ok(a.x >= 0 && a.x + g.labelWidth <= 716);
    for (const b of crowded.items.slice(i + 1)) {
      assert.ok(a.x + g.labelWidth <= b.x || b.x + g.labelWidth <= a.x ||
        a.y + g.labelHeight <= b.y || b.y + g.labelHeight <= a.y);
    }
  }
});

test("keeps matching starts and finishes aligned when either day has collisions", () => {
  for (const width of [320, 716, 1100, 1400, 2024]) {
    const g = geometry(width);
    for (const collisionType of ["START", "FINISH"] as const) {
      const start = event(2, 1, "START");
      const finish = { ...start, id: "2-finish", type: "FINISH" as const };
      const other = event(1, g.columns === 12 ? 1 : 1 + g.columns, collisionType);
      const starts = layoutDay(collisionType === "START" ? [start, other] : [start], g);
      const finishes = layoutDay(collisionType === "FINISH" ? [finish, other] : [finish], g);
      const startPlacement = starts.items.find((item) => item.event.id === start.id)!;
      const finishPlacement = finishes.items.find((item) => item.event.id === finish.id)!;
      assert.equal(startPlacement.x, finishPlacement.x, `${collisionType} collision at ${width}px`);
    }
  }
});

test("empty days have one row and finish precedes start", () => {
  const g = geometry(716);
  assert.equal(layoutDay([], g).height, 76);
  const result = layoutDay([event(1, 1), event(2, 1, "FINISH")], g);
  assert.equal(result.height, 168);
  assert.ok(result.items.find((item) => item.event.type === "FINISH")!.y <
    result.items.find((item) => item.event.type === "START")!.y);
  assert.equal(result.items.find((item) => item.event.type === "START")!.y -
    (result.items.find((item) => item.event.type === "FINISH")!.y + 76), 16,
  "same-day reads leave room for a visible dotted connector");
});

test("dense days remain deterministic, bounded and non-overlapping at every breakpoint", () => {
  for (const width of [320, 767, 768, 1087, 1088, 1400, 2024]) {
    const g = geometry(width);
    const input = Array.from({ length: 60 }, (_, index) =>
      event(index + 1, index % 12 + 1, index % 3 ? "START" : "FINISH"));
    const result = layoutDay(input, g);
    assert.deepEqual(result, layoutDay([...input].reverse(), g));
    for (const [index, a] of result.items.entries()) {
      assert.equal(a.column, a.event.start_rank % g.columns);
      assert.ok(a.x >= -0.001 && a.x + g.labelWidth <= width + 0.001);
      for (const b of result.items.slice(index + 1)) {
        assert.ok(a.x + g.labelWidth <= b.x + 0.001 || b.x + g.labelWidth <= a.x + 0.001 ||
          a.y + g.labelHeight <= b.y || b.y + g.labelHeight <= a.y);
      }
    }
  }
});
