import type { ReadingEvent, TimelinePage } from "./api.ts";

export const LABEL_GAP = 16;
const MOBILE_LABEL = { width: 140, height: 76 };
const DESKTOP_LABEL = { width: 152, height: 84 };
const DESKTOP_MIN_WIDTH = 768;
const COLUMN_GAP = 4;
const COLUMN_COUNTS = [12, 8, 6, 4] as const;
const MAX_TAIL_LENGTH = MOBILE_LABEL.height * 3;
const EMPTY_GAP_BATCH_DAYS = 30;
const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

export function utcMonthStart(now: Date) {
  return `${now.toISOString().slice(0, 7)}-01`;
}

export function addDays(day: string, count: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

export function extendInitialGap(pages: TimelinePage[], pending: TimelinePage, direction: "older" | "newer") {
  const edge = direction === "older" ? pages[0]?.span : pages.at(-1)?.span;
  const target = pending.span;
  if (!edge || !target) throw new Error("Cannot extend an initial gap without date spans");
  const gapStart = direction === "older" ? addDays(target.through, 1) : addDays(edge.through, 1);
  const gapEnd = direction === "older" ? addDays(edge.from, -1) : addDays(target.from, -1);
  const batchStart = addDays(gapEnd, 1 - EMPTY_GAP_BATCH_DAYS);
  const batchEnd = addDays(gapStart, EMPTY_GAP_BATCH_DAYS - 1);
  const from = direction === "older" && gapStart <= gapEnd
    ? gapStart > batchStart ? gapStart : batchStart
    : gapStart;
  const through = direction === "newer" && gapStart <= gapEnd
    ? gapEnd < batchEnd ? gapEnd : batchEnd
    : gapEnd;
  const gap: TimelinePage[] = from <= through
    ? [{ revision: pending.revision, bounds: pending.bounds, span: { from, through }, reading_events: [], next_cursor: null }]
    : [];
  const reachesTarget = direction === "older" ? from <= gapStart : through >= gapEnd;
  const additions = reachesTarget ? direction === "older" ? [pending, ...gap] : [...gap, pending] : gap;
  return {
    pages: direction === "older" ? [...additions, ...pages] : [...pages, ...additions],
    pending: reachesTarget ? null : pending,
  };
}

export function initialTimelinePages(older: TimelinePage, newer: TimelinePage, monthStart: string) {
  const includesMonth = older.span && older.span.through >= monthStart;
  let pages: TimelinePage[] = includesMonth ? [older] : [{
    revision: newer.revision, bounds: newer.bounds, span: { from: monthStart, through: monthStart },
    reading_events: [], next_cursor: null,
  }];
  let pendingOlder = includesMonth ? null : older.span ? older : null;
  let pendingNewer = newer.span ? newer : null;
  if (pendingOlder) {
    const result = extendInitialGap(pages, pendingOlder, "older");
    pages = result.pages;
    pendingOlder = result.pending;
  }
  if (pendingNewer) {
    const result = extendInitialGap(pages, pendingNewer, "newer");
    pages = result.pages;
    pendingNewer = result.pending;
  }
  return { pages, pendingOlder, pendingNewer };
}

export function calendarBoundary(day: string, firstDay: string | undefined) {
  if (day !== firstDay && day.slice(0, 7) === addDays(day, 1).slice(0, 7)) return null;
  return {
    month: monthFormatter.format(new Date(`${day}T00:00:00Z`)),
    year: day.slice(0, 4),
  };
}

export function geometry(width: number) {
  const label = width >= DESKTOP_MIN_WIDTH ? DESKTOP_LABEL : MOBILE_LABEL;
  const column = label.width + COLUMN_GAP;
  const scale = Math.min(1, Math.max(width, 1) / (4 * column + label.width));
  const columnWidth = column * scale;
  const labelWidth = label.width * scale;
  const columns = COLUMN_COUNTS.find((n) => n * columnWidth + labelWidth <= width + 0.001) ?? 4;
  return { columns, columnWidth, labelWidth, labelHeight: label.height, margin: (width - columns * columnWidth - labelWidth) / 2 };
}

type Geometry = ReturnType<typeof geometry>;
type Placement = { event: ReadingEvent; x: number; y: number; column: number };

function region(events: ReadingEvent[], g: Geometry): { items: Placement[]; height: number } {
  const items: Placement[] = [];
  const columnCounts = new Map<number, number>();
  const ordered = [...events].sort((a, b) => a.start_rank - b.start_rank ||
    a.reading_id.length - b.reading_id.length || a.reading_id.localeCompare(b.reading_id) || a.id.localeCompare(b.id));

  for (const event of ordered) {
    const column = event.start_rank % g.columns;
    const count = columnCounts.get(column) ?? 0;
    items.push({
      event, column, x: g.margin + g.labelWidth / 2 + column * g.columnWidth,
      y: count * g.labelHeight,
    });
    columnCounts.set(column, count + 1);
  }
  return { items, height: items.length ? Math.max(...items.map((item) => item.y)) + g.labelHeight : 0 };
}

export function layoutDay(events: ReadingEvent[], g: Geometry) {
  const finish = region(events.filter((event) => event.type === "FINISH"), g);
  const start = region(events.filter((event) => event.type === "START"), g);
  const gap = finish.items.length && start.items.length ? LABEL_GAP : 0;
  return {
    height: Math.max(g.labelHeight, finish.height + start.height + gap),
    items: [...finish.items, ...start.items.map((item) => ({ ...item, y: item.y + finish.height + gap }))],
  };
}

export function days(from: string, through: string): string[] {
  const result: string[] = [];
  for (let time = Date.parse(`${from}T00:00:00Z`); time <= Date.parse(`${through}T00:00:00Z`); time += 86_400_000) {
    result.push(new Date(time).toISOString().slice(0, 10));
  }
  return result;
}

export function timelineDays(pages: TimelinePage[]): string[] {
  return pages.flatMap((page) => page.span ? days(page.span.from, page.span.through) : []).reverse();
}

export type EventAnchor = { event: ReadingEvent; x: number; top: number; bottom: number };
type Point = { x: number; y: number };
export type ReadingConnection = {
  readingId: string; kind: "connected" | "started" | "finished"; from: Point; to: Point;
};

export function readingConnections(anchors: EventAnchor[], height: number): ReadingConnection[] {
  const books = new Map<string, { start?: EventAnchor; finish?: EventAnchor }>();
  for (const anchor of anchors) {
    const pair = books.get(anchor.event.reading_id) ?? {};
    if (anchor.event.type === "START") pair.start = anchor;
    else pair.finish = anchor;
    books.set(anchor.event.reading_id, pair);
  }
  const connections: ReadingConnection[] = [];
  for (const [readingId, { start, finish }] of books) {
    const duration = start && finish ? Date.parse(finish.event.date) - Date.parse(start.event.date) : null;
    if (start && finish && duration !== null && duration >= 0 && duration <= 14 * 86_400_000) {
      connections.push({
        readingId, kind: "connected", from: { x: start.x, y: start.top }, to: { x: finish.x, y: finish.bottom },
      });
    } else {
      const length = start && finish ? Math.min(MAX_TAIL_LENGTH, Math.max(0, start.top - finish.bottom) / 3) : MAX_TAIL_LENGTH;
      if (start) connections.push({
        readingId, kind: "started", from: { x: start.x, y: start.top }, to: { x: start.x, y: Math.max(0, start.top - length) },
      });
      if (finish) connections.push({
        readingId, kind: "finished", from: { x: finish.x, y: finish.bottom }, to: { x: finish.x, y: Math.min(height, finish.bottom + length) },
      });
    }
  }
  return connections;
}
