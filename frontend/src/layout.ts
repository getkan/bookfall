import type { TimelineEvent } from "./api";

export const COLUMN_COUNTS = [12, 8, 6, 4] as const;
export const LABEL_W = 88;
export const LABEL_H = 56;

export interface Placed {
  event: TimelineEvent;
  x: number;
  y: number;
}

export interface DayRow {
  date: string;
  height: number;
  placed: Placed[];
}

/** Largest N in {4, 6, 8, 12} with N * LABEL_W + LABEL_W <= width; 4 is the floor. */
export function columnCount(width: number): number {
  return COLUMN_COUNTS.find((n) => (n + 1) * LABEL_W <= width) ?? 4;
}

/** Stacks one date/type region: ordered by rank, each event takes the first free level in its column. */
function stackRegion(events: TimelineEvent[], columns: number) {
  const ordered = [...events].sort((a, b) => a.start_rank - b.start_rank || a.id - b.id);
  const depth = new Map<number, number>();
  const placed = ordered.map((event) => {
    const column = event.start_rank % columns;
    const level = depth.get(column) ?? 0;
    depth.set(column, level + 1);
    return { event, column, level };
  });
  return { placed, levels: Math.max(0, ...depth.values()) };
}

/** Pure placement of one calendar day: FINISH above START, collisions stack vertically. */
export function layoutDay(date: string, events: TimelineEvent[], columns: number): DayRow {
  const finish = stackRegion(events.filter((e) => e.type === "FINISH"), columns);
  const start = stackRegion(events.filter((e) => e.type === "START"), columns);
  const levels = Math.max(1, finish.levels + start.levels);
  const place = (region: ReturnType<typeof stackRegion>, offset: number): Placed[] =>
    region.placed.map(({ event, column, level }) => ({
      event,
      x: LABEL_W / 2 + column * LABEL_W,
      y: (offset + level) * LABEL_H,
    }));
  return { date, height: levels * LABEL_H, placed: [...place(finish, 0), ...place(start, finish.levels)] };
}

export function daysBetween(from: string, through: string): string[] {
  const days: string[] = [];
  for (let t = Date.parse(`${through}T00:00:00Z`); t >= Date.parse(`${from}T00:00:00Z`); t -= 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Newest day first. Each span is one calendar-day row per day, including empty days. */
export function layoutSpan(span: { from: string; through: string }, events: TimelineEvent[], columns: number): DayRow[] {
  const byDay = new Map<string, TimelineEvent[]>();
  for (const event of events) {
    const day = event.date.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), event]);
  }
  return daysBetween(span.from, span.through).map((day) => layoutDay(day, byDay.get(day) ?? [], columns));
}
