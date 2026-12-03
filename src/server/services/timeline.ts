import { createHash, randomUUID } from "node:crypto";
import { sql, type Selectable } from "kysely";
import { DbCache } from "../cache.js";
import type { Executor } from "../db/index.js";
import { ApiError } from "../errors.js";
import { toDate, type ReadingTable } from "../db/schema.js";
import { sign, verify } from "../signing.js";
import { validReadingId } from "../readings.js";

const CURRENT_KEY = "reading_events:v1:current";
export const RETENTION_MS = 24 * 60 * 60 * 1000;
const SPAN_DAYS = 30;
const CURSOR_PURPOSE = "reading_events:page";

export interface ReadingEvent {
  id: string;
  reading_id: string;
  type: "START" | "FINISH";
  date: string;
  start_rank: number;
  title: string;
  author: string | null;
  rating: number | null;
  format: string | null;
}

export interface Snapshot {
  revision: string;
  published_at: number;
  bounds: { first_date: string | null; last_date: string | null };
  reading_events: ReadingEvent[];
}

const revisionKey = (revision: string) => `reading_events:v1:revision:${revision}`;

/** Whole seconds when there are no fractional seconds, otherwise microsecond precision. */
function formatDate(value: Date | string): string {
  const iso = toDate(value).toISOString();
  return iso.endsWith(".000Z") ? `${iso.slice(0, 19)}Z` : `${iso.slice(0, 23)}000Z`;
}

const readingFields = [
  sql<string>`cast(id as text)`.as("reading_id"), "title", "author", "rating", "format", "started_at", "finished_at",
] as const;

type EventReading = Pick<Selectable<ReadingTable>, "title" | "author" | "rating" | "format" | "started_at" | "finished_at"> & {
  reading_id: string;
};

function projectReadingEvents(row: EventReading): ReadingEvent[] {
  const shared = { reading_id: row.reading_id, title: row.title, author: row.author,
    start_rank: Number((BigInt(row.reading_id) - 1n) % 12n) + 1 };
  const events: ReadingEvent[] = [{ ...shared, id: `${row.reading_id}-start`, type: "START",
    date: formatDate(row.started_at), rating: null, format: null }];
  if (row.finished_at) events.push({ ...shared, id: `${row.reading_id}-finish`, type: "FINISH",
    date: formatDate(row.finished_at), rating: row.rating, format: row.format });
  return events;
}

async function loadReadingEvents(db: Executor): Promise<ReadingEvent[]> {
  const rows = await db.selectFrom("reading").select(readingFields).execute();
  return rows.flatMap(projectReadingEvents);
}

export async function getReadingEvent(db: Executor, eventId: string) {
  const id = /^(\d+)-(?:start|finish)$/.exec(eventId)?.[1];
  if (!id || !validReadingId(id)) return undefined;
  const row = await db.selectFrom("reading").select([...readingFields, "review"]).where("id", "=", id).executeTakeFirst();
  if (!row) return undefined;
  const event = projectReadingEvents(row).find(item => item.id === eventId);
  return event?.type === "FINISH" ? { ...event, review: row.review } : event;
}

export async function readRevision(cache: DbCache, revision: string): Promise<Snapshot | undefined> {
  const snapshot = await cache.read<Snapshot>(revisionKey(revision));
  return snapshot && Date.now() < snapshot.published_at * 1000 + RETENTION_MS ? snapshot : undefined;
}

/** Builds and publishes an immutable revision; the current pointer is written last. */
export async function refreshTimeline(db: Executor): Promise<Snapshot> {
  const cache = new DbCache(db);
  const events = await loadReadingEvents(db);
  events.sort(
    (a, b) =>
      Date.parse(a.date) - Date.parse(b.date) ||
      (a.type === b.type ? 0 : a.type === "FINISH" ? -1 : 1) ||
      a.start_rank - b.start_rank ||
      a.reading_id.length - b.reading_id.length || a.reading_id.localeCompare(b.reading_id),
  );
  const digest = createHash("sha256").update(JSON.stringify(events)).digest("hex");
  const current = await cache.read<{ digest: string; revision: string }>(CURRENT_KEY);
  if (current?.digest === digest) {
    const cached = await readRevision(cache, current.revision);
    if (cached) return cached;
  }
  const snapshot: Snapshot = {
    revision: randomUUID(),
    published_at: Date.now() / 1000,
    bounds: { first_date: events[0]?.date.slice(0, 10) ?? null, last_date: events.at(-1)?.date.slice(0, 10) ?? null },
    reading_events: events,
  };
  await cache.write(revisionKey(snapshot.revision), snapshot, RETENTION_MS);
  await cache.write(CURRENT_KEY, { digest, revision: snapshot.revision }, RETENTION_MS);
  await cache.deleteExpired();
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
    snapshot = await refreshTimeline(db);
  }
  return buildPage(snapshot, direction, anchor, secret);
}

function buildPage(snapshot: Snapshot, direction: "forward" | "backward", anchor: string | undefined, secret: string) {
  const { bounds } = snapshot;
  const result: {
    revision: string;
    bounds: Snapshot["bounds"];
    span: { from: string; through: string } | null;
    reading_events: ReadingEvent[];
    next_cursor: string | null;
  } = { revision: snapshot.revision, bounds, span: null, reading_events: [], next_cursor: null };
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
  result.reading_events = snapshot.reading_events.filter((event) => {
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
