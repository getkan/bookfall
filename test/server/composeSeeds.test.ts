import { sql } from "kysely";
import pg from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContext } from "./helpers.js";
import { composeSeedSql, seedComposeDatabase } from "../../src/server/services/composeSeeds.js";

const mocks = vi.hoisted(() => ({ spawn: vi.fn() }));
const containerId = "a".repeat(64);
vi.mock("node:child_process", () => ({ spawnSync: mocks.spawn }));

beforeEach(() => { mocks.spawn.mockReset(); });

describe("Compose PostgreSQL seed safety", () => {
  it.each([{ NODE_ENV: "production" }, { NODE_ENV: "test" }, { NODE_ENV: "development", VERCEL: "1" }])(
    "refuses hosted or non-development environments before invoking Podman", (env) => {
      expect(() => seedComposeDatabase(env)).toThrow("local development");
      expect(mocks.spawn).not.toHaveBeenCalled();
    },
  );

  it("uses only the verified local Compose container and its PostgreSQL socket", () => {
    const labels = {
      "com.docker.compose.project": "miss-micros-bookfall-local",
      "com.docker.compose.service": "postgres",
      "com.docker.compose.project.working_dir": process.cwd(),
    };
    mocks.spawn.mockReturnValueOnce({
      status: 0, stdout: `true\ndocker.io/library/postgres:17\n${JSON.stringify(labels)}\n${containerId}\n`, stderr: "",
    }).mockReturnValueOnce({ status: 0, stdout: "20\n", stderr: "" });

    expect(seedComposeDatabase({ DATABASE_URL: "postgresql://production.invalid/database" })).toBe(20);
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
    expect(mocks.spawn.mock.calls[0]![1]).toContain("miss-micros-bookfall-local_postgres_1");
    const [executable, args, options] = mocks.spawn.mock.calls[1]!;
    expect(executable).toBe("podman");
    expect(args).toEqual([
      "--remote=false", "exec", "-i", containerId, "psql", "-X", "-qAt",
      "-v", "ON_ERROR_STOP=1", "-h", "/var/run/postgresql", "-p", "5432", "-U", "bookfall", "-d", "bookfall",
    ]);
    expect(options.input).not.toContain("production.invalid");
  });

  it("rejects a container belonging to a different project directory", () => {
    mocks.spawn.mockReturnValueOnce({
      status: 0,
      stdout: `true\ndocker.io/library/postgres:17\n${JSON.stringify({
        "com.docker.compose.project": "miss-micros-bookfall-local",
        "com.docker.compose.service": "postgres",
        "com.docker.compose.project.working_dir": "/other/project",
      })}\n${containerId}\n`,
      stderr: "",
    });
    expect(() => seedComposeDatabase({})).toThrow("not this project's local Compose database");
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });

  it("reports invalid inspect output without running the seed", () => {
    mocks.spawn.mockReturnValueOnce({ status: 0, stdout: "true\nimage\nnot-json\n", stderr: "" });
    expect(() => seedComposeDatabase({})).toThrow("Invalid local Podman inspect output");
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });

  it("reports PostgreSQL failures and invalid results", () => {
    const labels = {
      "com.docker.compose.project": "miss-micros-bookfall-local",
      "com.docker.compose.service": "postgres",
      "com.docker.compose.project.working_dir": process.cwd(),
    };
    const inspect = { status: 0, stdout: `true\ndocker.io/library/postgres:17\n${JSON.stringify(labels)}\n${containerId}\n`, stderr: "" };
    mocks.spawn.mockReturnValueOnce(inspect)
      .mockReturnValueOnce({ status: 1, stderr: "database error", stdout: "" });
    expect(() => seedComposeDatabase({})).toThrow("database error");
    mocks.spawn.mockReturnValueOnce(inspect)
      .mockReturnValueOnce({ status: 0, stdout: "unexpected", stderr: "" });
    expect(() => seedComposeDatabase({})).toThrow("invalid result");
  });
});

describe("Compose PostgreSQL sample data", () => {
  it.skipIf(!process.env.TEST_DATABASE_URL)("is idempotent and preserves edited and unrelated readings", async () => {
    const ctx = await createContext();
    const row = await sql<{ name: string }>`select current_schema() as name`.execute(ctx.database.db);
    const fixture = [{
      user_id: "123", title: "Reader's \\ book", author: null, started_at: "2026-01-01T00:00:00Z",
      finished_at: null, rating: null, review: "first\nsecond",
    }];
    const seed = composeSeedSql(fixture, row.rows[0]!.name);
    await sql.raw(seed).execute(ctx.database.db);
    const original = await ctx.database.db.selectFrom("reading").select(["title", "review"]).executeTakeFirstOrThrow();
    expect(original).toEqual({ title: "Reader's \\ book", review: "first\nsecond" });
    await ctx.database.db.updateTable("reading").set({ review: "edited" }).where("user_id", "=", "123").execute();
    await ctx.database.db.insertInto("reading").values({
      user_id: "456", title: "Unrelated", author: null, started_at: "2026-02-01T00:00:00Z",
      finished_at: null, rating: null, review: null, format: null,
    }).execute();
    await sql.raw(seed).execute(ctx.database.db);

    const rows = await ctx.database.db.selectFrom("reading").select(["title", "review"]).orderBy("title").execute();
    expect(rows).toEqual([
      { title: "Reader's \\ book", review: "edited" },
      { title: "Unrelated", review: null },
    ]);
  });

  it.skipIf(!process.env.TEST_DATABASE_URL)("rolls back the entire seed on an open-title conflict", async () => {
    const ctx = await createContext();
    const schema = await sql<{ name: string }>`select current_schema() as name`.execute(ctx.database.db);
    await ctx.database.db.insertInto("reading").values({
      user_id: "123", title: "Open", author: null, started_at: "2026-01-01T00:00:00Z",
      finished_at: null, rating: null, review: null, format: null,
    }).execute();
    const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await client.connect();
    try {
      const fixture = [
        { user_id: "456", title: "New", author: null, started_at: "2026-01-01T00:00:00Z", finished_at: null, rating: null, review: null },
        { user_id: "123", title: "Open", author: null, started_at: "2026-02-01T00:00:00Z", finished_at: null, rating: null, review: null },
      ];
      await expect(client.query(composeSeedSql(fixture, schema.rows[0]!.name))).rejects.toThrow();
      await client.query("ROLLBACK");
    } finally {
      await client.end();
    }
    const rows = await ctx.database.db.selectFrom("reading").select("title").execute();
    expect(rows).toEqual([{ title: "Open" }]);
  });
});
