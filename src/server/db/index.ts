import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { Kysely, PostgresDialect, SqliteDialect, sql, type Transaction } from "kysely";
import { Migrator } from "kysely/migration";
import pg from "pg";
import { createMigrations } from "./migrations/index.js";
import type { Schema } from "./schema.js";

export type Dialect = "sqlite" | "postgres";
export type Executor = Kysely<Schema> | Transaction<Schema>;

export interface Database {
  db: Kysely<Schema>;
  dialect: Dialect;
}

export function createDatabase(url: string, options: { poolMax?: number } = {}): Database {
  if (/^postgres(ql)?:\/\//.test(url)) {
    const pool = new pg.Pool({ connectionString: url, max: options.poolMax ?? 3, idleTimeoutMillis: 60_000 });
    return { db: new Kysely<Schema>({ dialect: new PostgresDialect({ pool }) }), dialect: "postgres" };
  }

  const path = url.replace(/^sqlite:(\/\/)?/, "");
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const database = new BetterSqlite3(path);
  database.pragma("foreign_keys = ON");
  if (path !== ":memory:") database.pragma("journal_mode = WAL");
  return { db: new Kysely<Schema>({ dialect: new SqliteDialect({ database }) }), dialect: "sqlite" };
}

export async function migrate({ db, dialect }: Database): Promise<string[]> {
  let migrationTableSchema: string | undefined;
  if (dialect === "postgres") {
    // Fail before even creating migration bookkeeping in the wrong database.
    await db.selectFrom("reading").select(["id", "user_id", "title", "author", "started_at", "finished_at", "rating", "review", "format"]).limit(0).execute();
    const result = await sql<{ schema_name: string | null }>`select current_schema() as schema_name`.execute(db);
    if (!result.rows[0]?.schema_name) throw new Error("PostgreSQL has no current schema for Bookfall migrations");
    migrationTableSchema = result.rows[0].schema_name;
  }
  const migrator = new Migrator({
    db,
    migrationTableName: "bookfall_migrations",
    migrationLockTableName: "bookfall_migration_lock",
    migrationTableSchema,
    provider: { getMigrations: async () => createMigrations(dialect) },
  });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error;
  return (results ?? []).filter((r) => r.status === "Success").map((r) => r.migrationName);
}
