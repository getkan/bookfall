import { sql, type ColumnDefinitionBuilder, type Kysely } from "kysely";
import type { Migration } from "kysely/migration";
import type { Dialect } from "../index.js";

export function createMigrations(dialect: Dialect): Record<string, Migration> {
  const timestamp = dialect === "postgres" ? "timestamptz" : "text";
  const epoch = dialect === "postgres" ? "bigint" : "integer";
  const json = dialect === "postgres" ? "jsonb" : "text";
  const boolean = dialect === "postgres" ? "boolean" : "integer";

  return {
    "20261025_001_create_backend_domain": {
      async up(db: Kysely<unknown>) {
        const id = (col: ColumnDefinitionBuilder) =>
          dialect === "postgres" ? col.primaryKey() : col.primaryKey().autoIncrement();
        const idType = dialect === "postgres" ? "serial" : "integer";

        await db.schema
          .createTable("users")
          .addColumn("id", idType, id)
          .addColumn("username", "text", (c) => c.notNull().unique())
          .addColumn("password_digest", "text", (c) => c.notNull())
          .addColumn("is_admin", boolean, (c) =>
            c.notNull().defaultTo(dialect === "postgres" ? sql`false` : 0),
          )
          .execute();

        await db.schema
          .createTable("books")
          .addColumn("id", idType, id)
          .addColumn("user_id", "text")
          .addColumn("title", "text", (c) => c.notNull())
          .addColumn("author", "text", (c) => c.notNull())
          .addColumn("started_at", timestamp, (c) => c.notNull())
          .addColumn("finished_at", timestamp)
          .addColumn("rating", "integer")
          .addColumn("review", "text")
          .addColumn("created_at", timestamp, (c) => c.notNull())
          .addColumn("updated_at", timestamp, (c) => c.notNull())
          .addCheckConstraint("books_finish_after_start", sql`finished_at IS NULL OR finished_at >= started_at`)
          .addCheckConstraint("books_rating_range", sql`rating IS NULL OR rating BETWEEN 1 AND 5`)
          .execute();
        await db.schema.createIndex("index_books_on_started_at").on("books").column("started_at").execute();
        await db.schema
          .createIndex("index_books_on_updated_at_and_id")
          .on("books")
          .columns(["updated_at", "id"])
          .execute();

        await db.schema
          .createTable("book_events")
          .addColumn("id", idType, id)
          .addColumn("book_id", "integer", (c) => c.notNull().references("books.id"))
          .addColumn("type", "text", (c) => c.notNull())
          .addColumn("date", timestamp, (c) => c.notNull())
          .addColumn("start_rank", "integer", (c) => c.notNull())
          .addCheckConstraint("book_events_type", sql`type IN ('START', 'FINISH')`)
          .addCheckConstraint("book_events_rank", sql`start_rank BETWEEN 1 AND 12`)
          .execute();
        await db.schema
          .createIndex("index_book_events_on_book_id_and_type")
          .unique()
          .on("book_events")
          .columns(["book_id", "type"])
          .execute();
        await db.schema
          .createIndex("index_book_events_for_timeline")
          .on("book_events")
          .columns(["date", "type", "start_rank", "book_id"])
          .execute();

        await db.schema
          .createTable("task_checkpoints")
          .addColumn("id", idType, id)
          .addColumn("name", "text", (c) => c.notNull().unique())
          .addColumn("processed_through", timestamp)
          .addColumn("last_started_at", timestamp)
          .addColumn("last_finished_at", timestamp)
          .addColumn("last_succeeded_at", timestamp)
          .addColumn("status", "text", (c) => c.notNull().defaultTo("idle"))
          .addColumn("books_processed", "integer", (c) => c.notNull().defaultTo(0))
          .addColumn("last_error", "text")
          .addColumn("metadata", json, (c) => c.notNull().defaultTo(sql`'{}'`))
          .addColumn("created_at", timestamp, (c) => c.notNull())
          .addColumn("updated_at", timestamp, (c) => c.notNull())
          .addCheckConstraint("task_checkpoints_status", sql`status IN ('idle', 'running', 'succeeded', 'failed')`)
          .addCheckConstraint("task_checkpoints_books_processed", sql`books_processed >= 0`)
          .execute();

        // Replaces Solid Cache: timeline revisions and login attempt counters.
        await db.schema
          .createTable("cache_entries")
          .addColumn("key", "text", (c) => c.primaryKey())
          .addColumn("value", "text", (c) => c.notNull())
          .addColumn("expires_at", epoch, (c) => c.notNull())
          .execute();
        await db.schema.createIndex("index_cache_entries_on_expires_at").on("cache_entries").column("expires_at").execute();
      },
    },
  };
}
