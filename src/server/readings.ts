import { createHash } from "node:crypto";
import { sql, type Selectable } from "kysely";
import type { Database, Executor } from "./db/index.js";
import { toIso, type ReadingTable } from "./db/schema.js";
import { ApiError } from "./errors.js";

type Reading = Selectable<ReadingTable>;
type Attributes = Omit<Reading, "id" | "started_at" | "finished_at"> & { started_at: string; finished_at: string | null };
const fields = ["user_id", "title", "author", "started_at", "finished_at", "rating", "review", "format"] as const;
// Cast in SQL to avoid JS number rounding and preserve bot timestamp precision in edit versions.
const columns = [
  sql<string>`cast(id as text)`.as("id"), "user_id", "title", "author",
  sql<string>`cast(started_at as text)`.as("started_at"),
  sql<string | null>`cast(finished_at as text)`.as("finished_at"), "rating", "review", "format",
] as const;

export function validReadingId(id: string) {
  return /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n;
}

function version(row: Reading) {
  return createHash("sha256").update(JSON.stringify([row.id, ...fields.map(key => row[key])])).digest("hex");
}

function adminReading(row: Reading) {
  return { ...row, started_at: toIso(row.started_at), finished_at: row.finished_at ? toIso(row.finished_at) : null, version: version(row) };
}

function notFound(): never { throw new ApiError("not_found", "Reading not found", 404); }
function invalid(message: string): never { throw new ApiError("validation_failed", message, 422); }
function malformed(): never { throw new ApiError("invalid_parameters", "Supply a reading object with editable scalar fields", 400); }

function parseChanges(body: unknown, creating: boolean): Partial<Attributes> {
  const obj = (body as { reading?: unknown } | null)?.reading;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) malformed();
  const data = Object.fromEntries(Object.entries(obj));
  if (!Object.keys(data).length || Object.keys(data).some(key => !fields.some(field => field === key))) malformed();
  if (!creating && "user_id" in data) invalid("The Discord owner cannot be changed");
  const result: Partial<Attributes> = {};
  for (const key of fields) {
    if (!(key in data)) continue;
    const raw: unknown = data[key];
    if (key === "rating") {
      if (raw !== null && (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 5)) invalid("Rating must be a whole number from 1 to 5");
      result.rating = raw;
      continue;
    }
    if (typeof raw !== "string" && raw !== null) malformed();
    const value = raw?.trim() || null;
    if (key === "user_id") {
      if (!value || !/^\d{1,25}$/.test(value)) invalid("A numeric Discord user ID is required");
      result.user_id = value;
    } else if (key === "started_at" || key === "finished_at") {
      if (key === "finished_at" && !value) result.finished_at = null;
      else {
        if (!value || !Number.isFinite(Date.parse(value))) invalid(`Invalid ${key} timestamp`);
        result[key] = toIso(value);
      }
    } else {
      if (key === "title" && !value) invalid("Title can't be blank");
      const max = { title: 200, author: 100, format: 50, review: 1000 }[key];
      if (value && Array.from(value).length > max) invalid(`${key} exceeds ${max} characters`);
      if (key === "title") result.title = value!;
      else result[key] = value;
    }
  }
  return result;
}

function validateDates(start: string | Date, finish: string | Date | null) {
  if (finish && new Date(finish) < new Date(start)) invalid("Finished at must not precede started at");
}

export async function listReadings(db: Executor) {
  return (await db.selectFrom("reading").select(columns).orderBy("reading.id").execute()).map(adminReading);
}

async function findReading(db: Executor, id: string, lock = false) {
  if (!validReadingId(id)) notFound();
  let query = db.selectFrom("reading").select(columns).where("id", "=", id);
  if (lock) query = query.forUpdate();
  return await query.executeTakeFirst() ?? notFound();
}

export async function getReading(db: Executor, id: string) { return adminReading(await findReading(db, id)); }

export async function createReading(db: Executor, body: unknown) {
  const data = parseChanges(body, true);
  if (!data.user_id || !data.title || !data.started_at) invalid("Discord user ID, title and start date are required");
  validateDates(data.started_at, data.finished_at ?? null);
  const row = await db.insertInto("reading").values({
    author: null, finished_at: null, rating: null, review: null, format: null, ...data,
    title: data.title, started_at: data.started_at, user_id: data.user_id,
  }).returning(columns).executeTakeFirstOrThrow();
  return adminReading(row);
}

export async function changeReading(database: Database, id: string, expected: string | undefined, action: { remove: true } | { body: unknown }) {
  if (!expected) throw new ApiError("precondition_required", "Reload the reading before changing it", 428);
  return database.db.transaction().execute(async trx => {
    const row = await findReading(trx, id, database.dialect === "postgres");
    if (expected !== `"${version(row)}"`) throw new ApiError("stale_reading", "This reading changed. Reload it before saving or deleting.", 409);
    if ("remove" in action) {
      await trx.deleteFrom("reading").where("id", "=", id).executeTakeFirstOrThrow();
      return;
    }
    const data = parseChanges(action.body, false);
    validateDates(data.started_at ?? row.started_at, data.finished_at === undefined ? row.finished_at : data.finished_at);
    return adminReading(await trx.updateTable("reading").set(data).where("id", "=", id).returning(columns).executeTakeFirstOrThrow());
  });
}
