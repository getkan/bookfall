import { beforeEach, describe, expect, it } from "vitest";
import { toIso } from "../../src/server/db/schema.js";
import { bearer, createContext, insertBook, type TestContext } from "./helpers.js";

let ctx: TestContext;
beforeEach(async () => { ctx = await createContext(); });

const create = (book: unknown) => ctx.api.post("/books").set(bearer(ctx.token)).send({ book });

describe("books CRUD", () => {
  it("creates, reads, lists and deletes a book", async () => {
    const created = await create({ title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 4, review: "ok" });
    expect(created.status).toBe(201);
    // Unfinished books hide rating and review.
    expect(created.body.book).toEqual({
      id: expect.any(Number), user_id: null, title: "T", author: "A",
      started_at: "2026-01-01T00:00:00.000Z", finished_at: null,
    });
    const id = created.body.book.id;

    const done = await ctx.api.patch(`/books/${id}`).set(bearer(ctx.token)).send({ book: { finished_at: "2026-02-01T00:00:00Z" } });
    expect(done.body.book).toMatchObject({ title: "T", rating: 4, review: "ok", finished_at: "2026-02-01T00:00:00.000Z" });

    expect((await ctx.api.get(`/books/${id}`).set(bearer(ctx.token))).body.book.rating).toBe(4);
    expect((await ctx.api.get("/books").set(bearer(ctx.token))).body.books).toHaveLength(1);
    expect((await ctx.api.delete(`/books/${id}`).set(bearer(ctx.token))).status).toBe(204);
    expect((await ctx.api.get(`/books/${id}`).set(bearer(ctx.token))).status).toBe(404);
  });

  it.each([
    [{ author: "A", started_at: "2026-01-01T00:00:00Z" }, "Title can't be blank"],
    [{ title: "T", author: "A", started_at: "nope" }, "Started at is invalid"],
    [{ title: "T", author: "A", started_at: "2026-01-02T00:00:00Z", finished_at: "2026-01-01T00:00:00Z" }, "Finished at"],
    [{ title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 6 }, "Rating"],
    [{ title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 3.5 }, "Rating"],
  ])("returns 422 for %j", async (book, message) => {
    const res = await create(book);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("validation_failed");
    expect(res.body.error.message).toContain(message);
  });

  it.each([[undefined], [{}], ["x"], [[1]], [{ title: { nested: true } }], [{ title: 5 }]])("returns 400 for body %j", async (book) => {
    const res = await create(book);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_parameters");
  });

  it("returns 400 for malformed JSON and 404 for missing or non-numeric ids", async () => {
    const bad = await ctx.api.post("/books").set(bearer(ctx.token)).set("Content-Type", "application/json").send("{oops");
    expect(bad.status).toBe(400);
    expect((await ctx.api.get("/books/999").set(bearer(ctx.token))).status).toBe(404);
    expect((await ctx.api.get("/books/abc").set(bearer(ctx.token))).status).toBe(404);
  });

  it("ignores unpermitted attributes", async () => {
    const res = await create({ id: 999, title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", extra: { a: 1 } });
    expect(res.status).toBe(201);
    expect(res.body.book.id).not.toBe(999);
  });

  it("updates existing events and removes FINISH when finished_at is cleared", async () => {
    const id = await insertBook(ctx, { started_at: "2026-01-01T00:00:00.000Z", finished_at: "2026-01-05T00:00:00.000Z" });
    await ctx.database.db.insertInto("book_events").values([
      { book_id: id, type: "START", date: "2026-01-01T00:00:00.000Z", start_rank: 3 },
      { book_id: id, type: "FINISH", date: "2026-01-05T00:00:00.000Z", start_rank: 3 },
    ]).execute();

    await ctx.api.patch(`/books/${id}`).set(bearer(ctx.token)).send({ book: { started_at: "2026-01-02T00:00:00Z" } });
    let events = await ctx.database.db.selectFrom("book_events").selectAll().orderBy("type").execute();
    expect(events.map((e) => [e.type, toIso(e.date)])).toEqual([["FINISH", "2026-01-05T00:00:00.000Z"], ["START", "2026-01-02T00:00:00.000Z"]]);

    await ctx.api.patch(`/books/${id}`).set(bearer(ctx.token)).send({ book: { finished_at: null } });
    events = await ctx.database.db.selectFrom("book_events").selectAll().execute();
    expect(events.map((e) => e.type)).toEqual(["START"]);

    await ctx.api.delete(`/books/${id}`).set(bearer(ctx.token));
    expect(await ctx.database.db.selectFrom("book_events").selectAll().execute()).toHaveLength(0);
  });
});
