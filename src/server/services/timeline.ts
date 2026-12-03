import { randomUUID } from "node:crypto";
import { DbCache } from "../cache.js";
import type { Executor } from "../db/index.js";
import { ApiError } from "../errors.js";
import { toDate } from "../db/schema.js";
import { sign, verify } from "../signing.js";

export const CURRENT_KEY = "timeline:v2:current";
export const RETENTION_MS = 24 * 60 * 60 * 1000;
const SPAN_DAYS = 30;
const CURSOR_PURPOSE = "timeline-page";

export interface TimelineEvent {
  id: number;
  book_id: number;
  type: "START" | "FINISH";
  date: string;
  start_rank: number;
  user_id: string | null;
  title: string;
  author: string;
  rating: number | null;
  review: string | null;
}

export interface Snapshot {
  revision: string;
  published_at: number;
  bounds: { first_date: string | null; last_date: string | null };
  events: TimelineEvent[];
}

const revisionKey = (revision: string) => `timeline:v2:revision:${revision}`;

/** Whole seconds when there are no fractional seconds, otherwise microsecond precision. */
function formatDate(value: Date | string): string {
  const iso = toDate(value).toISOString();
  return iso.endsWith(".000Z") ? `${iso.slice(0, 19)}Z` : `${iso.slice(0, 23)}000Z`;
}

export async function loadEvents(db: Executor, id?: number): Promise<(TimelineEvent & { _ms: number })[]> {
  let query = db
    .selectFrom("book_events as e")
    .innerJoin("books as b", "b.id", "e.book_id")
    .select([
      "e.id", "e.book_id", "e.type", "e.date", "e.start_rank", "b.user_id",
      "b.title", "b.author", "b.rating", "b.finished_at", "b.review",
    ]);
  if (id !== undefined) query = query.where("e.id", "=", id);
  const rows = await query.execute();
  return rows.map((row) => ({
    id: row.id,
    book_id: row.book_id,
    type: row.type,
    date: formatDate(row.date),
    start_rank: row.start_rank,
    user_id: row.user_id,
    title: row.title,
    author: row.author,
    rating: row.rating,
    review: row.finished_at ? row.review : null,
    _ms: toDate(row.date).getTime(),
  }));
}

export function publicEvent(event: TimelineEvent & { _ms?: number }): TimelineEvent {
  const { _ms, ...rest } = event;
  void _ms;
  return rest;
}

export async function readRevision(cache: DbCache, revision: string): Promise<Snapshot | undefined> {
  const snapshot = await cache.read<Snapshot>(revisionKey(revision));
  return snapshot && Date.now() < snapshot.published_at * 1000 + RETENTION_MS ? snapshot : undefined;
}

/** Builds and publishes an immutable revision; the current pointer is written last. */
export async function refreshTimeline(db: Executor): Promise<Snapshot> {
  const cache = new DbCache(db);
  const rows = await loadEvents(db);
  rows.sort(
    (a, b) =>
      a._ms - b._ms ||
      (a.type === b.type ? 0 : a.type === "FINISH" ? -1 : 1) ||
      a.start_rank - b.start_rank ||
      a.book_id - b.book_id ||
      a.id - b.id,
  );
  const events = rows.map(publicEvent);
  const snapshot: Snapshot = {
    revision: randomUUID(),
    published_at: Date.now() / 1000,
    bounds: { first_date: events[0]?.date.slice(0, 10) ?? null, last_date: events.at(-1)?.date.slice(0, 10) ?? null },
    events,
  };
  await cache.write(revisionKey(snapshot.revision), snapshot, RETENTION_MS);
  await cache.write(CURRENT_KEY, snapshot.revision, RETENTION_MS);
  return snapshot;
}

const DAY_MS = 86_400_000;
const dayToMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const addDays = (day: string, days: number) => new Date(dayToMs(day) + days * DAY_MS).toISOString().slice(0, 10);

function validDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(dayToMs(value)) &&
    new Date(dayToMs(value)).toISOString().slice(0, 10) === value;
}

function decodeCursor(secret: string, cursor: string) {
  const payload = verify(secret, CURSOR_PURPOSE, cursor) as Record<string, unknown> | undefined;
  const valid =
    payload && typeof payload === "object" && payload.version === 1 && typeof payload.revision === "string" &&
    (payload.direction === "forward" || payload.direction === "backward") && validDay(payload.boundary);
  if (!valid) throw new ApiError("invalid_cursor", "Invalid timeline cursor", 400);
  return payload as { revision: string; direction: "forward" | "backward"; boundary: string };
}

function parseAnchor(value: string): string {
  const full = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
  const time = full.test(value) && validDay(value.slice(0, 10)) ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) {
    throw new ApiError("invalid_timestamp", "Use a valid full ISO 8601 timestamp with timezone", 400);
  }
  return new Date(time).toISOString().slice(0, 10);
}

export interface PageParams {
  cursor?: unknown;
  before?: unknown;
  after?: unknown;
}

export async function timelinePage(db: Executor, secret: string, params: PageParams) {
  const supplied = [params.cursor, params.before, params.after].filter((value) => value !== undefined);
  if (supplied.length > 1 || supplied.some((value) => typeof value !== "string" || value.trim() === "")) {
    throw new ApiError("invalid_parameters", "Supply only one nonempty cursor, before or after", 400);
  }
  const cache = new DbCache(db);

  let snapshot: Snapshot | undefined;
  let direction: "forward" | "backward";
  let anchor: string | undefined;
  if (typeof params.cursor === "string") {
    const payload = decodeCursor(secret, params.cursor);
    snapshot = await readRevision(cache, payload.revision);
    if (!snapshot) {
      throw new ApiError("revision_expired", "Timeline revision is unavailable; restart with an initial request", 410);
    }
    direction = payload.direction;
    anchor = payload.boundary;
  } else {
    const anchorValue = params.before ?? params.after;
    if (typeof anchorValue === "string") anchor = parseAnchor(anchorValue);
    direction = params.before === undefined ? "forward" : "backward";
    const current = await cache.read<string>(CURRENT_KEY);
    snapshot = (current ? await readRevision(cache, current) : undefined) ?? (await refreshTimeline(db));
  }
  return buildPage(snapshot, direction, anchor, secret);
}

function buildPage(snapshot: Snapshot, direction: "forward" | "backward", anchor: string | undefined, secret: string) {
  const { bounds } = snapshot;
  const result: {
    revision: string;
    bounds: Snapshot["bounds"];
    span: { from: string; through: string } | null;
    events: TimelineEvent[];
    next_cursor: string | null;
  } = { revision: snapshot.revision, bounds, span: null, events: [], next_cursor: null };
  if (!bounds.first_date || !bounds.last_date) return result;

  const { first_date: first, last_date: last } = bounds;
  anchor ??= first;
  let from: string;
  let through: string;
  let boundary: string | undefined;
  if (direction === "forward") {
    from = anchor > first ? anchor : first;
    if (from > last) return result;
    const end = addDays(from, SPAN_DAYS - 1);
    through = end < last ? end : last;
    if (through < last) boundary = addDays(through, 1);
  } else {
    through = anchor < last ? anchor : last;
    if (through < first) return result;
    const start = addDays(through, -(SPAN_DAYS - 1));
    from = start > first ? start : first;
    if (from > first) boundary = addDays(from, -1);
  }
  result.span = { from, through };
  result.events = snapshot.events.filter((event) => {
    const day = event.date.slice(0, 10);
    return day >= from && day <= through;
  });
  if (boundary) {
    result.next_cursor = sign(secret, CURSOR_PURPOSE, {
      version: 1, revision: snapshot.revision, direction, boundary,
    });
  }
  return result;
}
