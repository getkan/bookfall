import type { BookEvent, TimelinePage } from "./api.ts";

export const LABEL_GAP = 16;
const MOBILE_LABEL = { width: 140, height: 76 };
const DESKTOP_LABEL = { width: 152, height: 84 };
const DESKTOP_MIN_WIDTH = 768;
const COLUMN_GAP = 4;
const COLUMN_COUNTS = [12, 8, 6, 4] as const;
const MAX_TAIL_LENGTH = MOBILE_LABEL.height * 3;
const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

export function utcMonthStart(now: Date) {
  return `${now.toISOString().slice(0, 7)}-01`;
}

export function addDays(day: string, count: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);
}

export function initialTimelinePages(older: TimelinePage, newer: TimelinePage, monthStart: string): TimelinePage[] {
  const pages: TimelinePage[] = [];
  if (older.span) pages.push(older);
  const gapStart = older.span ? addDays(older.span.through, 1) : monthStart;
  const gapEnd = newer.span ? addDays(newer.span.from, -1) : monthStart;
  if (gapStart <= gapEnd) {
    pages.push({ revision: newer.revision, bounds: newer.bounds, span: { from: gapStart, through: gapEnd }, events: [], next_cursor: null });
  }
  if (newer.span) pages.push(newer);
  return pages;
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
type Placement = { event: BookEvent; x: number; y: number; column: number };

function region(events: BookEvent[], g: Geometry): { items: Placement[]; height: number } {
  const items: Placement[] = [];
  const ordered = [...events].sort((a, b) => a.start_rank - b.start_rank || a.book_id - b.book_id || a.id - b.id);
  const overlaps = (x: number, y: number, except?: Placement) =>
    items.some((item) => item !== except && item.y === y &&
      x < item.x + g.labelWidth && item.x < x + g.labelWidth);

  for (const event of ordered) {
    const column = event.start_rank % g.columns;
    const base = g.margin + g.labelWidth / 2 + column * g.columnWidth;
    let y = 0;
    for (;;) {
      if (!overlaps(base, y)) {
        items.push({ event, x: base, y, column });
        break;
      }
      const previous = items.find((item) => item.column === column && item.y === y && item.x === base);
      if (previous && !overlaps(base - g.labelWidth / 2, y, previous) &&
          !overlaps(base + g.labelWidth / 2, y, previous)) {
        previous.x = base - g.labelWidth / 2;
        items.push({ event, x: base + g.labelWidth / 2, y, column });
        break;
      }
      y += g.labelHeight;
    }
  }
  return { items, height: items.length ? Math.max(...items.map((item) => item.y)) + g.labelHeight : 0 };
}

export function layoutDay(events: BookEvent[], g: Geometry) {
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

export type EventAnchor = { event: BookEvent; x: number; top: number; bottom: number };
type Point = { x: number; y: number };
export type ReadingConnection = {
  bookId: number; kind: "connected" | "started" | "finished"; from: Point; to: Point;
};

export function readingConnections(anchors: EventAnchor[], height: number): ReadingConnection[] {
  const books = new Map<number, { start?: EventAnchor; finish?: EventAnchor }>();
  for (const anchor of anchors) {
    const pair = books.get(anchor.event.book_id) ?? {};
    if (anchor.event.type === "START") pair.start = anchor;
    else pair.finish = anchor;
    books.set(anchor.event.book_id, pair);
  }
  const connections: ReadingConnection[] = [];
  for (const [bookId, { start, finish }] of books) {
    const duration = start && finish ? Date.parse(finish.event.date) - Date.parse(start.event.date) : null;
    if (start && finish && duration !== null && duration >= 0 && duration <= 14 * 86_400_000) {
      connections.push({
        bookId, kind: "connected", from: { x: start.x, y: start.top }, to: { x: finish.x, y: finish.bottom },
      });
    } else {
      const length = start && finish ? Math.min(MAX_TAIL_LENGTH, Math.max(0, start.top - finish.bottom) / 3) : MAX_TAIL_LENGTH;
      if (start) connections.push({
        bookId, kind: "started", from: { x: start.x, y: start.top }, to: { x: start.x, y: Math.max(0, start.top - length) },
      });
      if (finish) connections.push({
        bookId, kind: "finished", from: { x: finish.x, y: finish.bottom }, to: { x: finish.x, y: Math.min(height, finish.bottom + length) },
      });
    }
  }
  return connections;
}
