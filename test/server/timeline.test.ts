import { beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { loadLocalSeeds } from "../../src/server/services/localSeeds.js";
import { refreshTimeline } from "../../src/server/services/timeline.js";
import { createContext, insertReading, type TestContext } from "./helpers.js";

let ctx: TestContext;

describe("timeline", () => {
  beforeEach(async () => { ctx = await createContext(); });
  it("preserves stable event identities and ranks when the bot completes a reading", async () => {
    const id = await insertReading(ctx, { started_at: "2026-01-01T12:00:00Z" });
    const before = await ctx.api.get("/reading_events");
    const [start] = before.body.reading_events;
    await ctx.database.db.updateTable("reading").set({ finished_at: "2026-01-02T12:00:00Z" }).where("id", "=", id).execute();
    const after = await ctx.api.get("/reading_events");
    expect(after.body.reading_events[0]).toEqual(start);
    expect(after.body.reading_events[1]).toMatchObject({ id: `${id}-finish`, reading_id: id, start_rank: start.start_rank });
    expect(after.body.revision).not.toBe(before.body.revision);
    expect((await ctx.api.get("/reading_events")).body.revision).toBe(after.body.revision);
  });
  it("is empty when there are no events", async () => {
    const res = await ctx.api.get("/reading_events");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ bounds: { first_date: null, last_date: null }, span: null, reading_events: [], next_cursor: null });
  });

  async function seedSpanning() {
    await insertReading(ctx, { title: "Early", started_at: "2026-01-01T23:59:59.000Z", finished_at: "2026-03-15T00:00:00.000Z", rating: 5, review: "great" });
    await insertReading(ctx, { title: "Open", started_at: "2026-02-10T10:00:00.000Z", review: "hidden" });
  }

  it("pages 30-day UTC spans forward, never splitting or losing events", async () => {
    await seedSpanning();
    const seen: string[] = [];
    let res = await ctx.api.get("/reading_events");
    expect(res.body.bounds).toEqual({ first_date: "2026-01-01", last_date: "2026-03-15" });
    expect(res.body.span).toEqual({ from: "2026-01-01", through: "2026-01-30" });
    const revision = res.body.revision;
    let pages = 0;
    for (;;) {
      pages++;
      expect(res.body.revision).toBe(revision);
      seen.push(...res.body.reading_events.map((e: { id: string }) => e.id));
      if (!res.body.next_cursor) break;
      res = await ctx.api.get("/reading_events").query({ cursor: res.body.next_cursor });
    }
    expect(pages).toBe(3);
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
  });

  it("keeps private fields out of both event types and orders FINISH before START at equal times", async () => {
    await insertReading(ctx, { title: "A", started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-02T00:00:00.000Z", review: "r" });
    await insertReading(ctx, { title: "B", started_at: "2026-01-02T00:00:00.000Z", review: "secret" });
    const res = await ctx.api.get("/reading_events");
    expect(res.body.reading_events.map((e: { title: string; type: string }) => `${e.title}:${e.type}`)).toEqual(["A:START", "A:FINISH", "B:START"]);
    expect(res.body.reading_events.every((event: object) => !("review" in event) && !("user_id" in event))).toBe(true);
    expect(res.body.reading_events[0].date).toBe("2026-01-01T00:00:00Z");
  });

  it("pages backward from a before anchor and clips out-of-range anchors", async () => {
    await seedSpanning();
    const back = await ctx.api.get("/reading_events").query({ before: "2026-03-20T00:00:00Z" });
    expect(back.body.span).toEqual({ from: "2026-02-14", through: "2026-03-15" });
    const prev = await ctx.api.get("/reading_events").query({ cursor: back.body.next_cursor });
    expect(prev.body.span).toEqual({ from: "2026-01-15", through: "2026-02-13" });

    const beyond = await ctx.api.get("/reading_events").query({ after: "2027-01-01T00:00:00Z" });
    expect(beyond.body).toMatchObject({ span: null, reading_events: [], next_cursor: null });
    expect(beyond.body.bounds.first_date).toBe("2026-01-01");
  });

  it("treats anchors as whole UTC days after offset normalisation", async () => {
    await seedSpanning();
    const res = await ctx.api.get("/reading_events").query({ after: "2026-01-02T01:00:00+05:00" });
    expect(res.body.span.from).toBe("2026-01-01");
  });

  it.each([
    ["before=2026-01-01T00:00:00Z&after=2026-01-01T00:00:00Z", 400, "invalid_parameters"],
    ["cursor=abc&after=2026-01-01T00:00:00Z", 400, "invalid_parameters"],
    ["after=", 400, "invalid_parameters"],
    ["after=2026-01-01T00:00:00Z&after=2026-01-02T00:00:00Z", 400, "invalid_parameters"],
    ["after=2026-01-01", 400, "invalid_timestamp"],
    ["after=2026-02-30T00:00:00Z", 400, "invalid_timestamp"],
    ["cursor=garbage", 400, "invalid_cursor"],
  ])("rejects %s", async (query, status, code) => {
    const res = await ctx.api.get(`/reading_events?${query}`);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("keeps pinned revisions immutable and returns 410 once unavailable", async () => {
    await seedSpanning();
    const first = await ctx.api.get("/reading_events");
    await ctx.database.db.deleteFrom("reading").execute();
    await refreshTimeline(ctx.database.db);

    const pinned = await ctx.api.get("/reading_events").query({ cursor: first.body.next_cursor });
    expect(pinned.status).toBe(200);
    expect(pinned.body.revision).toBe(first.body.revision);

    const fresh = await ctx.api.get("/reading_events");
    expect(fresh.body.revision).not.toBe(first.body.revision);
    expect(fresh.body.reading_events).toEqual([]);

    await ctx.database.db.deleteFrom("bookfall_cache_entries").execute();
    const gone = await ctx.api.get("/reading_events").query({ cursor: first.body.next_cursor });
    expect(gone.status).toBe(410);
    expect(gone.body.error.code).toBe("revision_expired");
  });

  it("serves public event detail by event id", async () => {
    const id = await insertReading(ctx, { started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-02T00:00:00.000Z", rating: 4, review: "nice" });
    await ctx.database.db.updateTable("reading").set({ format: "Audiobook" }).where("id", "=", id).execute();
    const res = await ctx.api.get(`/reading_events/${id}-finish`);
    expect(res.status).toBe(200);
    expect(res.body.reading_event).toMatchObject({ id: `${id}-finish`, type: "FINISH", rating: 4, format: "Audiobook", review: "nice" });
    expect(res.body.reading_event).not.toHaveProperty("user_id");
    await ctx.database.db.updateTable("reading").set({ review: "updated review" }).where("id", "=", id).execute();
    expect((await ctx.api.get(`/reading_events/${id}-finish`)).body.reading_event.review).toBe("updated review");
    const start = await ctx.api.get(`/reading_events/${id}-start`);
    expect(start.body.reading_event).not.toHaveProperty("review");
    const unfinishedId = await insertReading(ctx, { started_at: "2026-01-03T00:00:00.000Z", review: "not yet public" });
    expect((await ctx.api.get(`/reading_events/${unfinishedId}-start`)).body.reading_event).not.toHaveProperty("review");
    const noReviewId = await insertReading(ctx, { started_at: "2026-01-03T00:00:00.000Z", finished_at: "2026-01-04T00:00:00.000Z" });
    expect((await ctx.api.get(`/reading_events/${noReviewId}-finish`)).body.reading_event.review).toBeNull();
    for (const id of ["999", "abc"]) {
      const missing = await ctx.api.get(`/reading_events/${id}`);
      expect(missing.status).toBe(404);
      expect(missing.body.error).toEqual({ code: "not_found", message: "Reading event not found" });
    }
  });
});

describe("local reading seeds", () => {
  beforeEach(async () => { ctx = await createContext({ DATABASE_URL: "sqlite::memory:" }); });
  it.each(["dev:setup", "db:seed"])("refuses %s before opening a PostgreSQL connection", command => {
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/server/cli.ts", command], {
      env: { PATH: process.env.PATH, NODE_ENV: "development", DATABASE_URL: "postgresql://127.0.0.1:1/disposable" },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Local setup and sample seeds require development mode and a local SQLite database");
  });
  it("publishes a year's reading with mostly finished books across the year", async () => {
    await loadLocalSeeds(ctx.database);

    const allEvents: { type: "START" | "FINISH"; date: string; reading_id: string }[] = [];
    let response = await ctx.api.get("/reading_events");
    const bounds = response.body.bounds;
    for (;;) {
      expect(response.status).toBe(200);
      allEvents.push(...response.body.reading_events);
      if (!response.body.next_cursor) break;
      response = await ctx.api.get("/reading_events").query({ cursor: response.body.next_cursor });
    }

    const starts = allEvents.filter((event) => event.type === "START");
    const finishes = allEvents.filter((event) => event.type === "FINISH");
    expect(Date.parse(bounds.last_date) - Date.parse(bounds.first_date)).toBeGreaterThanOrEqual(365 * 86_400_000);
    expect(finishes.length).toBeGreaterThanOrEqual(starts.length * 0.8);
    expect(new Set(finishes.map((event) => event.date.slice(0, 7))).size).toBeGreaterThanOrEqual(12);
    expect(new Set(finishes.map((event) => event.reading_id)).size).toBe(finishes.length);
    for (const days of [14, 7, 1]) {
      expect(finishes.some((finish) => {
        const start = starts.find((event) => event.reading_id === finish.reading_id);
        return start && Date.parse(finish.date) - Date.parse(start.date) === days * 86_400_000;
      }), `a ${days}-day reading pair is published`).toBe(true);
    }
    expect(finishes.some((finish) =>
      starts.some((start) => start.reading_id === finish.reading_id && start.date.slice(0, 10) === finish.date.slice(0, 10)),
    ), "a same-day reading pair is published").toBe(true);
  });

  it("creates books once and leaves existing matches untouched", async () => {
    expect(await loadLocalSeeds(ctx.database)).toBe(20);
    await ctx.database.db.updateTable("reading").set({ review: "edited" }).where("title", "=", "The Lantern Archive").execute();
    expect(await loadLocalSeeds(ctx.database)).toBe(0);
    const books = await ctx.database.db.selectFrom("reading").selectAll().execute();
    expect(books).toHaveLength(20);
    expect(books.find((b) => b.title === "The Lantern Archive")!.review).toBe("edited");
    expect(books.every(row => /^\d+$/.test(row.user_id))).toBe(true);
  });
});
