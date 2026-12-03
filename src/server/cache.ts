import { sql } from "kysely";
import type { Executor } from "./db/index.js";

/** Database-backed key/value cache with fixed (non-sliding) expiry. */
export class DbCache {
  constructor(
    private readonly db: Executor,
    private readonly now: () => number = Date.now,
  ) {}

  async read<T>(key: string): Promise<T | undefined> {
    const row = await this.db
      .selectFrom("bookfall_cache_entries")
      .select(["value", "expires_at"])
      .where("key", "=", key)
      .executeTakeFirst();
    if (!row || Number(row.expires_at) <= this.now()) return undefined;
    return JSON.parse(row.value) as T;
  }

  async write(key: string, value: unknown, expiresInMs: number): Promise<void> {
    const values = { key, value: JSON.stringify(value), expires_at: this.now() + expiresInMs };
    await this.db
      .insertInto("bookfall_cache_entries")
      .values(values)
      .onConflict((oc) => oc.column("key").doUpdateSet({ value: values.value, expires_at: values.expires_at }))
      .execute();
  }

  /** Atomically increments a counter; the expiry is set by the first increment only. */
  async increment(key: string, expiresInMs: number): Promise<number> {
    const now = this.now();
    const expiresAt = now + expiresInMs;
    const result = await this.db
      .insertInto("bookfall_cache_entries")
      .values({ key, value: "1", expires_at: expiresAt })
      .onConflict((oc) =>
        oc.column("key").doUpdateSet({
          value: sql`CASE WHEN bookfall_cache_entries.expires_at <= ${now} THEN '1' ELSE CAST(CAST(bookfall_cache_entries.value AS INTEGER) + 1 AS TEXT) END`,
          expires_at: sql`CASE WHEN bookfall_cache_entries.expires_at <= ${now} THEN ${expiresAt} ELSE bookfall_cache_entries.expires_at END`,
        }),
      )
      .returning("value")
      .executeTakeFirstOrThrow();
    return Number(result.value);
  }

  async deleteExpired(): Promise<void> {
    await this.db.deleteFrom("bookfall_cache_entries").where("expires_at", "<=", this.now()).execute();
  }
}
