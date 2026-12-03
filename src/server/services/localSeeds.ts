import type { Database } from "../db/index.js";
import { toIso } from "../db/schema.js";
import { localReadings } from "../seeds/readings.js";

/**
 * Populate the local bot-shaped table, leaving existing sample rows untouched.
 */
export async function loadLocalSeeds({ db, dialect }: Database, readings = localReadings): Promise<number> {
  if (dialect !== "sqlite") throw new Error("Sample readings are for local SQLite development only");
  let created = 0;
  await db.transaction().execute(async (trx) => {
    for (const book of readings) {
      const startedAt = toIso(book.started_at);
      const existing = await trx
        .selectFrom("reading")
        .select("id")
        .where("title", "=", book.title)
        .where("user_id", "=", book.user_id)
        .where("started_at", "=", startedAt)
        .executeTakeFirst();
      if (existing) continue;
      await trx
        .insertInto("reading")
        .values({
          user_id: book.user_id, title: book.title, author: book.author, started_at: startedAt,
          finished_at: book.finished_at ? toIso(book.finished_at) : null,
          rating: book.rating, review: book.review, format: book.format ?? null,
        })
        .execute();
      created += 1;
    }
  });
  return created;
}
