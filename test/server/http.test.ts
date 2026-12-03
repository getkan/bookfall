import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import request from "supertest";
import { createApp, frontendDirectoryFor } from "../../src/server/app.js";
import { loadConfig } from "../../src/server/config.js";
import { createContext } from "./helpers.js";

describe("health and routing", () => {
  it("finds the same SPA build from source and compiled server modules", () => {
    const expected = resolve("dist/client");
    for (const modulePath of ["src/server/app.ts", "dist/server/app.js"]) {
      expect(frontendDirectoryFor(pathToFileURL(resolve(modulePath)).href)).toBe(expected);
    }
  });

  it("reports health and returns JSON 404s", async () => {
    const ctx = await createContext();
    expect((await ctx.api.get("/up")).status).toBe(200);
    const res = await ctx.api.get("/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });

  it("serves the SPA for application routes without swallowing API 404s", async () => {
    const ctx = await createContext();
    const directory = await mkdtemp(join(tmpdir(), "bookfall-spa-"));
    try {
      await writeFile(join(directory, "index.html"), "<div>Bookfall SPA</div>");
      await writeFile(join(directory, "asset.js"), "export {};");
      const api = request(createApp(ctx.database, ctx.config, directory));
      for (const path of ["/", "/timeline", "/timeline/42", "/admin", "/admin/reading/add", "/admin/reading/42"]) {
        expect((await api.get(path)).text).toContain("Bookfall SPA");
      }
      expect((await api.get("/asset.js")).status).toBe(200);
      expect((await api.get("/reading_events/missing")).body.error.code).toBe("not_found");
      expect((await api.get("/unknown")).body.error.code).toBe("not_found");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

describe("PostgreSQL migration isolation", () => {
  it.skipIf(!process.env.TEST_DATABASE_URL)("migrates separate schemas in the same database", async () => {
    const first = await createContext();
    const second = await createContext();

    await first.database.db.insertInto("reading").values({
      user_id: "123", title: "First schema", author: null, started_at: "2026-01-01",
      finished_at: null, rating: null, review: null, format: null,
    }).execute();
    expect(await first.database.db.selectFrom("reading").select("id").execute()).toHaveLength(1);
    expect(await second.database.db.selectFrom("reading").select("id").execute()).toHaveLength(0);
  });
});

describe("CORS", () => {
  it("allows only the configured origin, including Authorization preflight", async () => {
    const ctx = await createContext({ FRONTEND_ORIGIN: "https://app.example.com" });
    const preflight = await ctx.api.options("/readings")
      .set("Origin", "https://app.example.com")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("https://app.example.com");
    expect(preflight.headers["access-control-allow-headers"]).toMatch(/authorization/i);
    expect(preflight.headers["access-control-allow-credentials"]).toBeUndefined();

    const rejected = await ctx.api.get("/reading_events").set("Origin", "https://evil.example.com");
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
    expect((await ctx.api.get("/readings").set("Origin", "https://app.example.com")).status).toBe(401);
  });
});

describe("configuration", () => {
  it.each(["https://x.example.com/", "https://x.example.com/path", "ftp://x.example.com", "https://*.example.com", "not a url", "https://u:p@x.example.com"])(
    "rejects FRONTEND_ORIGIN %s", (origin) => {
      expect(() => loadConfig({ NODE_ENV: "test", FRONTEND_ORIGIN: origin })).toThrow("FRONTEND_ORIGIN");
    });

  it("requires production settings and validates trusted proxies", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow("FRONTEND_ORIGIN");
    expect(() => loadConfig({ NODE_ENV: "production", FRONTEND_ORIGIN: "https://a.example.com" })).toThrow("SECRET_KEY_BASE");
    expect(() => loadConfig({ NODE_ENV: "test", TRUSTED_PROXY_CIDRS: "10.0.0.0/33" })).toThrow("TRUSTED_PROXY_CIDRS");
    expect(() => loadConfig({ NODE_ENV: "test", TRUSTED_PROXY_CIDRS: "nope" })).toThrow("TRUSTED_PROXY_CIDRS");
    expect(loadConfig({ NODE_ENV: "test", TRUSTED_PROXY_CIDRS: "10.0.0.0/8, ::1" }).trustedProxies).toEqual(["10.0.0.0/8", "::1"]);
  });

  it("uses forwarded client IPs only from trusted peers for login limiting", async () => {
    const untrusted = await createContext();
    for (let i = 0; i < 12; i++) {
      await untrusted.api.post("/login").set("X-Forwarded-For", `1.1.1.${i}`).send({ username: "a", password: "b" });
    }
    const limited = await untrusted.api.post("/login").set("X-Forwarded-For", "9.9.9.9").send({ username: "a", password: "b" });
    expect(limited.status).toBe(429);

    const trusted = await createContext({ TRUSTED_PROXY_CIDRS: "127.0.0.1, ::1, ::ffff:127.0.0.1" });
    for (let i = 0; i < 12; i++) {
      await trusted.api.post("/login").set("X-Forwarded-For", `1.1.1.${i}`).send({ username: "a", password: "b" });
    }
    const other = await trusted.api.post("/login").set("X-Forwarded-For", "9.9.9.9").send({ username: "a", password: "b" });
    expect(other.status).toBe(401);
  });
});
