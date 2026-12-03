import type { Database } from "../db/index.js";
import { toIso } from "../db/schema.js";
import { stagingBooks } from "../seeds/books.js";

/**
 * Creates missing Books only, matched by title/author/started_at. Existing
 * matches are untouched; BookEvents are produced later by book-events:sync.
 */
export async function loadStagingSeeds({ db }: Database, books = stagingBooks): Promise<number> {
  let created = 0;
  await db.transaction().execute(async (trx) => {
    for (const book of books) {
      const startedAt = toIso(book.started_at);
      const existing = await trx
        .selectFrom("books")
        .select("id")
        .where("title", "=", book.title)
        .where("author", "=", book.author)
        .where("started_at", "=", startedAt)
        .executeTakeFirst();
      if (existing) continue;
      const now = new Date().toISOString();
      await trx
        .insertInto("books")
        .values({
          user_id: book.user_id, title: book.title, author: book.author, started_at: startedAt,
          finished_at: book.finished_at ? toIso(book.finished_at) : null,
          rating: book.rating, review: book.review, created_at: now, updated_at: now,
        })
        .execute();
      created += 1;
    }
  });
  return created;
}
