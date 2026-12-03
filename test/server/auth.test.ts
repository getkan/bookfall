import { beforeEach, describe, expect, it } from "vitest";
import { generateToken } from "../../src/server/auth.js";
import { provisionAdmin } from "../../src/server/services/adminProvisioning.js";
import { bearer, createContext, flag, type TestContext } from "./helpers.js";

let ctx: TestContext;
beforeEach(async () => { ctx = await createContext(); });

describe("login", () => {
  it("returns a token for admin credentials with no-store caching", async () => {
    const res = await ctx.api.post("/login").send({ username: "admin", password: "secret-pass" });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(typeof res.body.token).toBe("string");
  });

  it.each([
    [{ username: "admin", password: "wrong" }],
    [{ username: "reader", password: "reader-pass" }],
    [{ username: "admin", password: "" }],
    [{ username: ["admin"], password: ["secret-pass"] }],
    [{}],
  ])("rejects invalid credentials %j", async (body) => {
    const res = await ctx.api.post("/login").send(body);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthorized");
  });

  it("limits attempts to 10 per IP regardless of success", async () => {
    // The helper already used one attempt.
    for (let i = 0; i < 9; i++) await ctx.api.post("/login").send({ username: "admin", password: "x" });
    const res = await ctx.api.post("/login").send({ username: "admin", password: "secret-pass" });
    expect(res.status).toBe(429);
    expect(res.headers["retry-after"]).toBe("180");
    expect(res.body.error.code).toBe("rate_limited");
  });
});

describe("bearer authorization", () => {
  it.each([[undefined], ["Bearer"], ["Bearer nonsense"], ["Basic abc"]])("rejects header %s", async (header) => {
    const req = ctx.api.get("/readings");
    const res = header ? await req.set("Authorization", header) : await req;
    expect(res.status).toBe(401);
  });

  it("rejects tampered and expired tokens", async () => {
    const tampered = `${ctx.token.slice(0, -2)}xx`;
    expect((await ctx.api.get("/readings").set(bearer(tampered))).status).toBe(401);

    const admin = await ctx.database.db.selectFrom("bookfall_users").selectAll().where("username", "=", "admin").executeTakeFirstOrThrow();
    const old = generateToken(ctx.config.secretKeyBase, { ...admin, is_admin: true }, Date.now() - 13 * 3600_000);
    expect((await ctx.api.get("/readings").set(bearer(old))).status).toBe(401);
  });

  it("revokes tokens on password change and checks the current role", async () => {
    const { hashPassword } = await import("../../src/server/auth.js");
    await ctx.database.db.updateTable("bookfall_users").set({ is_admin: flag(ctx.database, false) }).where("username", "=", "admin").execute();
    const demoted = await ctx.api.get("/readings").set(bearer(ctx.token));
    expect(demoted.status).toBe(403);
    expect(demoted.body.error.code).toBe("forbidden");

    await ctx.database.db.updateTable("bookfall_users").set({ is_admin: flag(ctx.database, true), password_digest: hashPassword("new-pass") }).where("username", "=", "admin").execute();
    expect((await ctx.api.get("/readings").set(bearer(ctx.token))).status).toBe(401);
  });
});

describe("admin provisioning", () => {
  it("creates one admin, never overwrites, and rejects concurrent duplicates", async () => {
    const fresh = await createContext();
    await fresh.database.db.deleteFrom("bookfall_users").execute();
    const env = { ADMIN_USERNAME: "boss", ADMIN_PASSWORD: "pw" };
    const results = await Promise.allSettled([provisionAdmin(fresh.database, env), provisionAdmin(fresh.database, env)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const users = await fresh.database.db.selectFrom("bookfall_users").selectAll().execute();
    expect(users).toHaveLength(1);
    expect(users[0]!.password_digest).not.toContain("pw");
  });

  it("requires credentials in the environment", async () => {
    await expect(provisionAdmin(ctx.database, {})).rejects.toThrow("must be set");
  });
});
