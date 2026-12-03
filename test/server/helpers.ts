import { sql } from "kysely";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach } from "vitest";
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

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0)) await cleanup(); });

export async function createContext(overrides: Partial<NodeJS.ProcessEnv> = {}): Promise<TestContext> {
  let url = "sqlite::memory:";
  let schema: string | undefined;
  if (!overrides.DATABASE_URL && process.env.TEST_DATABASE_URL) {
    const target = new URL(process.env.TEST_DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(target.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) || target.search) {
      throw new Error("TEST_DATABASE_URL must be a disposable local PostgreSQL URL without query overrides");
    }
    schema = `bookfall_test_${randomUUID().replaceAll("-", "")}`;
    target.searchParams.set("options", `-c search_path=${schema}`);
    url = target.href;
  }
  const config = loadConfig({ NODE_ENV: "test", DATABASE_URL: url, ...overrides });
  const database = createDatabase(config.databaseUrl);
  const { db } = database;
  if (schema) {
    await db.schema.createSchema(schema).execute();
    const owned = schema;
    cleanups.push(async () => { try { await db.schema.dropSchema(owned).cascade().execute(); } finally { await db.destroy(); } });
    const schemaSql = readFileSync(new URL("../../dev/compose/reading.sql", import.meta.url), "utf8");
    await sql.raw(schemaSql).execute(db);
  } else {
    cleanups.push(() => db.destroy());
  }
  await migrate(database);
  await database.db
    .insertInto("bookfall_users")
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

export async function insertReading(
  { database }: TestContext,
  attributes: { title?: string; started_at: string; finished_at?: string | null; rating?: number | null; review?: string | null },
): Promise<string> {
  const row = await database.db
    .insertInto("reading")
    .values({
      user_id: "900000000000000001", title: attributes.title ?? "Book", author: null, started_at: attributes.started_at,
      finished_at: attributes.finished_at ?? null, rating: attributes.rating ?? null,
      review: attributes.review ?? null, format: null,
    })
    .returning(sql<string>`cast(id as text)`.as("id"))
    .executeTakeFirstOrThrow();
  return row.id;
}
