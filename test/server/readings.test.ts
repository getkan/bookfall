import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "kysely";
import { bearer, createContext, type TestContext } from "./helpers.js";

let ctx: TestContext;
beforeEach(async () => { ctx = await createContext(); });

const create = (reading: unknown) => ctx.api.post("/readings").set(bearer(ctx.token)).send({ reading });

describe("canonical reading CRUD", () => {
  it("uses the bot row for admin writes and keeps its Discord owner out of public events", async () => {
    const owner = "900000000000000001";
    const result = await create({ user_id: owner, title: "Bot record", started_at: "2026-01-01T12:00:00Z", format: "Paper" });
    expect(result.status).toBe(201);
    const row = result.body.reading;
    expect(row).toMatchObject({ id: expect.any(String), version: expect.any(String), author: null, format: "Paper" });
    await ctx.database.db.updateTable("reading").set({ finished_at: "2026-01-02T12:00:00Z", review: "finished review" }).where("id", "=", row.id).execute();
    const stale = await ctx.api.patch(`/readings/${row.id}`).set(bearer(ctx.token)).set("If-Match", `"${row.version}"`).send({ reading: { title: "Late edit" } });
    expect(stale.status).toBe(409);
    const timeline = await ctx.api.get("/reading_events").expect(200);
    expect(timeline.body.reading_events.map((e: { type: string }) => e.type)).toEqual(["START", "FINISH"]);
    for (const event of timeline.body.reading_events) {
      expect(event).not.toHaveProperty("user_id");
      expect(event).not.toHaveProperty("review");
      const detail = await ctx.api.get(`/reading_events/${event.id}`).expect(200);
      expect(detail.body.reading_event).toEqual(event.type === "FINISH" ? { ...event, review: "finished review" } : event);
    }
    expect(JSON.stringify(timeline.body)).not.toContain(owner);
  });
  it("creates, reads, lists and deletes a book", async () => {
    const created = await create({ user_id: "123", title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 4, review: "ok" });
    expect(created.status).toBe(201);
    expect(created.body.reading).toMatchObject({
      id: expect.any(String), user_id: "123", title: "T", author: "A",
      started_at: "2026-01-01T00:00:00.000Z", finished_at: null,
    });
    const { id, version } = created.body.reading;

    const done = await ctx.api.patch(`/readings/${id}`).set(bearer(ctx.token)).set("If-Match", `"${version}"`).send({ reading: { finished_at: "2026-02-01T00:00:00Z" } });
    expect(done.body.reading).toMatchObject({ title: "T", rating: 4, review: "ok", finished_at: "2026-02-01T00:00:00.000Z" });

    expect((await ctx.api.get(`/readings/${id}`).set(bearer(ctx.token))).body.reading.rating).toBe(4);
    expect((await ctx.api.get("/readings").set(bearer(ctx.token))).body.readings).toHaveLength(1);
    const remove = () => ctx.api.delete(`/readings/${id}`).set(bearer(ctx.token));
    await remove().expect(428);
    await remove().set("If-Match", `"${version}"`).expect(409);
    await remove().set("If-Match", `"${done.body.reading.version}"`).expect(204);
    expect((await ctx.api.get(`/readings/${id}`).set(bearer(ctx.token))).status).toBe(404);
    expect((await ctx.api.get("/reading_events")).body.reading_events).toEqual([]);
  });

  it.each([
    [{ author: "A", started_at: "2026-01-01T00:00:00Z" }, "required"],
    [{ title: "T", author: "A", started_at: "nope" }, "Invalid started_at"],
    [{ title: "T", author: "A", started_at: "2026-01-02T00:00:00Z", finished_at: "2026-01-01T00:00:00Z" }, "Finished at"],
    [{ title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 6 }, "Rating"],
    [{ title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", rating: 3.5 }, "Rating"],
  ])("returns 422 for %j", async (book, message) => {
    const res = await create({ user_id: "123", ...book });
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
    const bad = await ctx.api.post("/readings").set(bearer(ctx.token)).set("Content-Type", "application/json").send("{oops");
    expect(bad.status).toBe(400);
    expect((await ctx.api.get("/readings/999").set(bearer(ctx.token))).status).toBe(404);
    expect((await ctx.api.get("/readings/abc").set(bearer(ctx.token))).status).toBe(404);
  });

  it("rejects unpermitted attributes", async () => {
    const res = await create({ id: 999, title: "T", author: "A", started_at: "2026-01-01T00:00:00Z", extra: { a: 1 } });
    expect(res.status).toBe(400);
  });

  it("enforces bot ownership and the one-open-title rule", async () => {
    const data = { title: "A Title", user_id: "123", started_at: "2026-01-01" };
    const created = await create(data).expect(201);
    await create({ ...data, title: "a title" }).expect(409);
    await create({ ...data, user_id: "not-an-id" }).expect(422);
    await ctx.api.patch(`/readings/${created.body.reading.id}`).set(bearer(ctx.token))
      .set("If-Match", `"${created.body.reading.version}"`).send({ reading: { user_id: "456" } }).expect(422);
    await ctx.api.post("/readings").send({ reading: data }).expect(401);
    await ctx.api.delete(`/readings/${created.body.reading.id}`).expect(401);
  });

  it("keeps a BIGINT bot ID exact through the list, detail and editor", async () => {
    const id = "9007199254740993";
    const override = ctx.database.dialect === "postgres" ? sql`OVERRIDING SYSTEM VALUE` : sql``;
    await sql`INSERT INTO reading (id, user_id, title, started_at) ${override}
      VALUES (${id}, '123', 'Large ID', '2026-02-01T00:00:00Z')`.execute(ctx.database.db);
    const page = await ctx.api.get("/reading_events").expect(200);
    expect(page.body.reading_events[0]).toMatchObject({ id: `${id}-start`, reading_id: id });
    await ctx.api.get(`/reading_events/${id}-start`).expect(200);
    const admin = await ctx.api.get(`/readings/${id}`).set(bearer(ctx.token)).expect(200);
    expect(admin.body.reading.id).toBe(id);
    await ctx.api.get(`/readings/${BigInt(id) - 1n}`).set(bearer(ctx.token)).expect(404);
  });
});
