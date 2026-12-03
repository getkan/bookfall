import { beforeEach, describe, expect, it } from "vitest";
import { syncBookEvents } from "../../src/server/services/bookEventSync.js";
import { loadStagingSeeds } from "../../src/server/services/stagingSeeds.js";
import { refreshTimeline } from "../../src/server/services/timeline.js";
import { createContext, insertBook, type TestContext } from "./helpers.js";

let ctx: TestContext;
beforeEach(async () => { ctx = await createContext(); });

const events = () => ctx.database.db.selectFrom("book_events").selectAll().orderBy("id").execute();

describe("book event sync", () => {
  it("projects events with a shared rank, idempotently, and reuses ranks on edits", async () => {
    const id = await insertBook(ctx, { started_at: "2026-01-01T12:00:00.000Z" });
    await syncBookEvents(ctx.database, () => 0);
    let rows = await events();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "START", start_rank: 1 });

    await syncBookEvents(ctx.database);
    expect(await events()).toEqual(rows);

    await ctx.database.db.updateTable("books")
      .set({ finished_at: "2026-02-01T12:00:00.000Z", updated_at: new Date().toISOString() })
      .where("id", "=", id).execute();
    await syncBookEvents(ctx.database, () => 0.99);
    rows = await events();
    expect(rows.map((r) => [r.type, r.start_rank])).toEqual([["START", 1], ["FINISH", 1]]);
  });

  it("prefers the least-used ranks on the same UTC day", async () => {
    for (let i = 0; i < 12; i++) await insertBook(ctx, { title: `B${i}`, started_at: "2026-01-04T12:00:00.000Z" });
    await syncBookEvents(ctx.database, () => 0.5);
    expect(new Set((await events()).map((e) => e.start_rank)).size).toBe(12);
  });

  it("records failures without advancing the watermark or keeping partial writes", async () => {
    await insertBook(ctx, { started_at: "2026-01-01T12:00:00.000Z" });
    await ctx.database.db.schema.dropTable("cache_entries").execute();
    await expect(syncBookEvents(ctx.database)).rejects.toThrow();
    const checkpoint = await ctx.database.db.selectFrom("task_checkpoints").selectAll().executeTakeFirstOrThrow();
    expect(checkpoint).toMatchObject({ status: "failed", processed_through: null, books_processed: 0 });
    expect(checkpoint.last_error).toBeTruthy();
    expect(await events()).toHaveLength(0);
  });
});

describe("timeline", () => {
  it("is empty when there are no events", async () => {
    const res = await ctx.api.get("/book-events");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ bounds: { first_date: null, last_date: null }, span: null, events: [], next_cursor: null });
  });

  async function seedSpanning() {
    await insertBook(ctx, { title: "Early", started_at: "2026-01-01T23:59:59.000Z", finished_at: "2026-03-15T00:00:00.000Z", rating: 5, review: "great" });
    await insertBook(ctx, { title: "Open", started_at: "2026-02-10T10:00:00.000Z", review: "hidden" });
    await syncBookEvents(ctx.database);
  }

  it("pages 30-day UTC spans forward, never splitting or losing events", async () => {
    await seedSpanning();
    const seen: number[] = [];
    let res = await ctx.api.get("/book-events");
    expect(res.body.bounds).toEqual({ first_date: "2026-01-01", last_date: "2026-03-15" });
    expect(res.body.span).toEqual({ from: "2026-01-01", through: "2026-01-30" });
    const revision = res.body.revision;
    let pages = 0;
    for (;;) {
      pages++;
      expect(res.body.revision).toBe(revision);
      seen.push(...res.body.events.map((e: { id: number }) => e.id));
      if (!res.body.next_cursor) break;
      res = await ctx.api.get("/book-events").query({ cursor: res.body.next_cursor });
    }
    expect(pages).toBe(3);
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
  });

  it("hides reviews of unfinished books and orders FINISH before START at equal times", async () => {
    await insertBook(ctx, { title: "A", started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-02T00:00:00.000Z", review: "r" });
    await insertBook(ctx, { title: "B", started_at: "2026-01-02T00:00:00.000Z", review: "secret" });
    await syncBookEvents(ctx.database);
    const res = await ctx.api.get("/book-events");
    expect(res.body.events.map((e: { title: string; type: string }) => `${e.title}:${e.type}`)).toEqual(["A:START", "A:FINISH", "B:START"]);
    expect(res.body.events[2].review).toBeNull();
    expect(res.body.events[1].review).toBe("r");
    expect(res.body.events[0].date).toBe("2026-01-01T00:00:00Z");
  });

  it("pages backward from a before anchor and clips out-of-range anchors", async () => {
    await seedSpanning();
    const back = await ctx.api.get("/book-events").query({ before: "2026-03-20T00:00:00Z" });
    expect(back.body.span).toEqual({ from: "2026-02-14", through: "2026-03-15" });
    const prev = await ctx.api.get("/book-events").query({ cursor: back.body.next_cursor });
    expect(prev.body.span).toEqual({ from: "2026-01-15", through: "2026-02-13" });

    const beyond = await ctx.api.get("/book-events").query({ after: "2027-01-01T00:00:00Z" });
    expect(beyond.body).toMatchObject({ span: null, events: [], next_cursor: null });
    expect(beyond.body.bounds.first_date).toBe("2026-01-01");
  });

  it("treats anchors as whole UTC days after offset normalisation", async () => {
    await seedSpanning();
    const res = await ctx.api.get("/book-events").query({ after: "2026-01-02T01:00:00+05:00" });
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
    const res = await ctx.api.get(`/book-events?${query}`);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
  });

  it("keeps pinned revisions immutable and returns 410 once unavailable", async () => {
    await seedSpanning();
    const first = await ctx.api.get("/book-events");
    await ctx.database.db.deleteFrom("book_events").execute();
    await refreshTimeline(ctx.database.db);

    const pinned = await ctx.api.get("/book-events").query({ cursor: first.body.next_cursor });
    expect(pinned.status).toBe(200);
    expect(pinned.body.revision).toBe(first.body.revision);

    const fresh = await ctx.api.get("/book-events");
    expect(fresh.body.revision).not.toBe(first.body.revision);
    expect(fresh.body.events).toEqual([]);

    await ctx.database.db.deleteFrom("cache_entries").execute();
    const gone = await ctx.api.get("/book-events").query({ cursor: first.body.next_cursor });
    expect(gone.status).toBe(410);
    expect(gone.body.error.code).toBe("revision_expired");
  });

  it("serves public event detail by event id", async () => {
    await insertBook(ctx, { started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-02T00:00:00.000Z", rating: 4, review: "nice" });
    await syncBookEvents(ctx.database);
    const [, finish] = await events();
    const res = await ctx.api.get(`/book-event/${finish!.id}`);
    expect(res.status).toBe(200);
    expect(res.body.book_event).toMatchObject({ id: finish!.id, type: "FINISH", rating: 4, review: "nice" });
    for (const id of ["999", "abc"]) {
      const missing = await ctx.api.get(`/book-event/${id}`);
      expect(missing.status).toBe(404);
      expect(missing.body.error).toEqual({ code: "not_found", message: "Book event not found" });
    }
  });
});

describe("staging seeds", () => {
  it("publishes a year's reading with mostly finished books across the year", async () => {
    await loadStagingSeeds(ctx.database);
    await syncBookEvents(ctx.database, () => 0);

    const allEvents: { type: "START" | "FINISH"; date: string; book_id: number; review: string | null }[] = [];
    let response = await ctx.api.get("/book-events");
    const bounds = response.body.bounds;
    for (;;) {
      expect(response.status).toBe(200);
      allEvents.push(...response.body.events);
      if (!response.body.next_cursor) break;
      response = await ctx.api.get("/book-events").query({ cursor: response.body.next_cursor });
    }

    const starts = allEvents.filter((event) => event.type === "START");
    const finishes = allEvents.filter((event) => event.type === "FINISH");
    expect(Date.parse(bounds.last_date) - Date.parse(bounds.first_date)).toBeGreaterThanOrEqual(365 * 86_400_000);
    expect(finishes.length).toBeGreaterThanOrEqual(starts.length * 0.8);
    expect(new Set(finishes.map((event) => event.date.slice(0, 7))).size).toBeGreaterThanOrEqual(12);
    expect(finishes.every((event) => event.review?.trim())).toBe(true);
    expect(new Set(finishes.map((event) => event.book_id)).size).toBe(finishes.length);
    for (const days of [14, 7, 1]) {
      expect(finishes.some((finish) => {
        const start = starts.find((event) => event.book_id === finish.book_id);
        return start && Date.parse(finish.date) - Date.parse(start.date) === days * 86_400_000;
      }), `a ${days}-day reading pair is published`).toBe(true);
    }
    expect(finishes.some((finish) =>
      starts.some((start) => start.book_id === finish.book_id && start.date.slice(0, 10) === finish.date.slice(0, 10)),
    ), "a same-day reading pair is published").toBe(true);
  });

  it("creates books once and leaves existing matches untouched", async () => {
    expect(await loadStagingSeeds(ctx.database)).toBe(20);
    await ctx.database.db.updateTable("books").set({ review: "edited" }).where("title", "=", "The Lantern Archive").execute();
    expect(await loadStagingSeeds(ctx.database)).toBe(0);
    const books = await ctx.database.db.selectFrom("books").selectAll().execute();
    expect(books).toHaveLength(20);
    expect(books.find((b) => b.title === "The Lantern Archive")!.review).toBe("edited");
    expect(await events()).toHaveLength(0);
  });
});
