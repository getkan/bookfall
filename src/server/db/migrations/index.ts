import { sql } from "kysely";
import type { Migration } from "kysely/migration";
import type { Dialect } from "../index.js";

export function createMigrations(dialect: Dialect): Record<string, Migration> {
  const postgres = dialect === "postgres";
  return {
    "001_bookfall_support": {
      async up(db) {
        if (!postgres) {
          // Local SQLite stand-in for bookclub-bot/schema.sql. PostgreSQL is bot-owned.
          await sql`CREATE TABLE IF NOT EXISTS reading (
            id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
            title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
            author TEXT CHECK(length(author) <= 100),
            started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
            finished_at TEXT, rating INTEGER CHECK(rating BETWEEN 1 AND 5),
            review TEXT CHECK(length(review) <= 1000), format TEXT CHECK(length(format) BETWEEN 1 AND 50)
          )`.execute(db);
          await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_open_book ON reading(user_id, lower(title)) WHERE finished_at IS NULL`.execute(db);
          await sql`CREATE INDEX IF NOT EXISTS idx_user ON reading(user_id, started_at)`.execute(db);
        }
        await db.schema.createTable("bookfall_users")
          .addColumn("id", postgres ? "serial" : "integer", c => postgres ? c.primaryKey() : c.primaryKey().autoIncrement())
          .addColumn("username", "text", c => c.notNull().unique())
          .addColumn("password_digest", "text", c => c.notNull())
          .addColumn("is_admin", postgres ? "boolean" : "integer", c => c.notNull().defaultTo(postgres ? sql`false` : 0))
          .execute();
        await db.schema.createTable("bookfall_cache_entries")
          .addColumn("key", "text", c => c.primaryKey())
          .addColumn("value", "text", c => c.notNull())
          .addColumn("expires_at", postgres ? "bigint" : "integer", c => c.notNull()).execute();
        await db.schema.createIndex("bookfall_cache_expiry").on("bookfall_cache_entries").column("expires_at").execute();
      },
    },
  };
}
