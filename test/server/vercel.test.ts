import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createContext, insertReading } from "./helpers.js";

afterEach(() => {
  vi.doUnmock("../../src/server/db/index.js");
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Vercel function entry point", () => {
  it("uses one configured database for the existing API without migrating or seeding", async () => {
    const ctx = await createContext();
    const readingId = await insertReading(ctx, { started_at: "2026-01-02T00:00:00Z" });
    const createDatabase = vi.fn(() => ctx.database);
    vi.doMock("../../src/server/db/index.js", async (importOriginal) => ({
      ...await importOriginal<typeof import("../../src/server/db/index.js")>(),
      createDatabase,
    }));
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", "sqlite::memory:");
    vi.stubEnv("DB_POOL_MAX", "2");
    vi.stubEnv("SECRET_KEY_BASE", ctx.config.secretKeyBase);
    vi.stubEnv("FRONTEND_ORIGIN", ctx.config.frontendOrigin);

    const { default: app } = await import("../../api/index.js");
    const api = request(app);
    expect((await api.get("/up")).text).toBe("OK");
    expect((await api.get("/readings")).status).toBe(401);
    const event = await api.get(`/reading_events/${readingId}-start`);
    expect(event.status).toBe(200);
    expect(event.body.reading_event.id).toBe(`${readingId}-start`);
    expect((await api.get("/readings").set("Authorization", `Bearer ${ctx.token}`)).status).toBe(200);
    expect(await ctx.database.db.selectFrom("reading").select("id").execute()).toHaveLength(1);
    expect(createDatabase).toHaveBeenCalledOnce();
    expect(createDatabase).toHaveBeenCalledWith("sqlite::memory:", { poolMax: 2 });
  });
});
