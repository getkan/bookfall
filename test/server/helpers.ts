import { sql } from "kysely";
import request from "supertest";
import { createApp } from "../../src/server/app.js";
import { hashPassword } from "../../src/server/auth.js";
import { loadConfig, type Config } from "../../src/server/config.js";
import { createDatabase, migrate, type Database } from "../../src/server/db/index.js";

export interface TestContext {
  database: Database;
  config: Config;
  api: ReturnType<typeof request>;
  token: string;
}

export async function createContext(overrides: Partial<NodeJS.ProcessEnv> = {}): Promise<TestContext> {
  // Set TEST_DATABASE_URL to a disposable PostgreSQL database to run the suite against it.
  const url = process.env.TEST_DATABASE_URL || "sqlite::memory:";
  const config = loadConfig({ NODE_ENV: "test", DATABASE_URL: url, ...overrides });
  const database = createDatabase(config.databaseUrl);
  if (database.dialect === "postgres") {
    await sql`DROP SCHEMA public CASCADE`.execute(database.db);
    await sql`CREATE SCHEMA public`.execute(database.db);
  }
  await migrate(database);
  await database.db
    .insertInto("users")
    .values([
      { username: "admin", password_digest: hashPassword("secret-pass"), is_admin: flag(database, true) },
      { username: "reader", password_digest: hashPassword("reader-pass"), is_admin: flag(database, false) },
    ])
    .execute();
  const api = request(createApp(database, config));
  const login = await api.post("/login").send({ username: "admin", password: "secret-pass" });
  return { database, config, api, token: login.body.token as string };
}

export const flag = ({ dialect }: Database, value: boolean) => (dialect === "postgres" ? value : value ? 1 : 0) as never;

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function insertBook(
  { database }: TestContext,
  attributes: { title?: string; started_at: string; finished_at?: string | null; rating?: number | null; review?: string | null },
): Promise<number> {
  const now = new Date().toISOString();
  const row = await database.db
    .insertInto("books")
    .values({
      user_id: null, title: attributes.title ?? "Book", author: "Author", started_at: attributes.started_at,
      finished_at: attributes.finished_at ?? null, rating: attributes.rating ?? null,
      review: attributes.review ?? null, created_at: now, updated_at: now,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return row.id;
}
