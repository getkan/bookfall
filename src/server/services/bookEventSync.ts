import type { Selectable } from "kysely";
import type { Database, Executor } from "../db/index.js";
import { toDate, toIso, type BooksTable, type TaskCheckpointsTable } from "../db/schema.js";
import { refreshTimeline } from "./timeline.js";

const TASK_NAME = "book_events_sync";
const DAY_MS = 86_400_000;

export type Random = () => number;
export type Checkpoint = Selectable<TaskCheckpointsTable>;

/**
 * Incrementally projects Books into BookEvents and publishes a new timeline
 * revision. Event writes, the cache publication and the watermark commit in
 * one transaction; failures are recorded separately and re-thrown.
 */
export async function syncBookEvents({ db }: Database, random: Random = Math.random): Promise<Checkpoint> {
  const now = new Date().toISOString();
  let checkpoint = await db.selectFrom("task_checkpoints").selectAll().where("name", "=", TASK_NAME).executeTakeFirst();
  if (!checkpoint) {
    await db
      .insertInto("task_checkpoints")
      .values({ name: TASK_NAME, status: "idle", books_processed: 0, metadata: "{}", created_at: now, updated_at: now })
      .onConflict((oc) => oc.column("name").doNothing())
      .execute();
    checkpoint = await db.selectFrom("task_checkpoints").selectAll().where("name", "=", TASK_NAME).executeTakeFirstOrThrow();
  }

  const bound = new Date().toISOString();
  await db
    .updateTable("task_checkpoints")
    .set({ status: "running", last_started_at: bound, last_finished_at: null, books_processed: 0, last_error: null, updated_at: bound })
    .where("name", "=", TASK_NAME)
    .execute();

  try {
    await db.transaction().execute(async (trx) => {
      let query = trx.selectFrom("books").selectAll().where("updated_at", "<=", bound);
      if (checkpoint!.processed_through) query = query.where("updated_at", ">=", toIso(checkpoint!.processed_through));
      const books = await query.orderBy("updated_at").orderBy("id").execute();
      for (const book of books) await reconcile(trx, book, random);
      await refreshTimeline(trx);
      const finished = new Date().toISOString();
      await trx
        .updateTable("task_checkpoints")
        .set({
          status: "succeeded", processed_through: bound, last_finished_at: finished,
          last_succeeded_at: finished, books_processed: books.length, updated_at: finished,
        })
        .where("name", "=", TASK_NAME)
        .execute();
    });
  } catch (error) {
    // Store the class only: messages can contain SQL and book data.
    const name = error instanceof Error ? error.constructor.name : "Error";
    const finished = new Date().toISOString();
    await db
      .updateTable("task_checkpoints")
      .set({ status: "failed", last_finished_at: finished, books_processed: 0, last_error: name, updated_at: finished })
      .where("name", "=", TASK_NAME)
      .execute();
    console.error(`Book event synchronization failed (${name})`);
    throw error;
  }
  return db.selectFrom("task_checkpoints").selectAll().where("name", "=", TASK_NAME).executeTakeFirstOrThrow();
}

async function reconcile(trx: Executor, book: Selectable<BooksTable>, random: Random): Promise<void> {
  const events = await trx.selectFrom("book_events").selectAll().where("book_id", "=", book.id).execute();
  const byType = new Map(events.map((event) => [event.type, event]));
  const dates = {
    START: toIso(book.started_at),
    FINISH: book.finished_at ? toIso(book.finished_at) : null,
  } as const;
  const rank = byType.get("START")?.start_rank ?? byType.get("FINISH")?.start_rank ?? (await chooseRank(trx, dates, random));

  for (const type of ["START", "FINISH"] as const) {
    const date = dates[type];
    const event = byType.get(type);
    if (!date) {
      if (event) await trx.deleteFrom("book_events").where("id", "=", event.id).execute();
    } else if (!event) {
      await trx.insertInto("book_events").values({ book_id: book.id, type, date, start_rank: rank }).execute();
    } else if (toIso(event.date) !== date || event.start_rank !== rank) {
      await trx.updateTable("book_events").set({ date, start_rank: rank }).where("id", "=", event.id).execute();
    }
  }
}

/** Randomly picks among the ranks with the lowest combined START/FINISH usage on the book's UTC days. */
async function chooseRank(
  trx: Executor,
  dates: { START: string; FINISH: string | null },
  random: Random,
): Promise<number> {
  const usage = new Map<number, number>(Array.from({ length: 12 }, (_, i) => [i + 1, 0]));
  for (const type of ["START", "FINISH"] as const) {
    const date = dates[type];
    if (!date) continue;
    const dayStart = Math.floor(toDate(date).getTime() / DAY_MS) * DAY_MS;
    const rows = await trx
      .selectFrom("book_events")
      .select(["start_rank", (eb) => eb.fn.countAll<number>().as("count")])
      .where("type", "=", type)
      .where("date", ">=", new Date(dayStart).toISOString())
      .where("date", "<", new Date(dayStart + DAY_MS).toISOString())
      .groupBy("start_rank")
      .execute();
    for (const row of rows) usage.set(row.start_rank, (usage.get(row.start_rank) ?? 0) + Number(row.count));
  }
  const least = Math.min(...usage.values());
  const candidates = [...usage].filter(([, count]) => count === least).map(([rank]) => rank);
  return candidates[Math.floor(random() * candidates.length)]!;
}
