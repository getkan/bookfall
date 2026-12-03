import cors from "cors";
import express, { type ErrorRequestHandler, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { authenticate, generateToken, userForToken, type AuthUser } from "./auth.js";
import { changeReading, createReading, getReading, listReadings } from "./readings.js";
import { DbCache } from "./cache.js";
import type { Config } from "./config.js";
import type { Database } from "./db/index.js";
import { ApiError } from "./errors.js";
import { getReadingEvent, timelinePage } from "./services/timeline.js";

const LOGIN_WINDOW_MS = 3 * 60 * 1000;
const LOGIN_LIMIT = 10;

const guard = (check: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => { check(req, res).then(() => next(), next); };

const wrap = (handler: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => { handler(req, res).catch(next); };

export function frontendDirectoryFor(moduleUrl: string) {
  return resolve(fileURLToPath(new URL("../../dist/client/", moduleUrl)));
}

export function createApp(
  database: Database,
  config: Config,
  frontendDirectory = frontendDirectoryFor(import.meta.url),
) {
  const { db } = database;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustedProxies.length > 0 ? config.trustedProxies : false);

  app.use(
    cors({
      origin: (origin, callback) => callback(null, origin === config.frontendOrigin),
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS", "HEAD"],
      credentials: false,
    }),
  );
  app.use(express.json());

  app.get("/up", (_req, res) => { res.status(200).send("OK"); });

  const limitLogins = guard(async (req, res) => {
    const ip = req.ip;
    if (!ip) throw new Error("Login request has no peer IP");
    const count = await new DbCache(db).increment(`login-attempts:${ip}`, LOGIN_WINDOW_MS);
    if (count > LOGIN_LIMIT) {
      res.set("Retry-After", "180");
      throw new ApiError("rate_limited", "Too many login attempts; retry later", 429);
    }
  });

  app.post("/login", limitLogins, wrap(async (req, res) => {
    const { username, password } = (req.body ?? {}) as Record<string, unknown>;
    const user = await authenticate(db, username, password);
    if (!user?.is_admin) throw new ApiError("unauthorized", "Invalid admin credentials", 401);
    res.set("Cache-Control", "no-store").json({ token: generateToken(config.secretKeyBase, user) });
  }));

  const requireAdmin = guard(async (req) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.get("Authorization") ?? "");
    const user: AuthUser | undefined = match ? await userForToken(db, config.secretKeyBase, match[1]!) : undefined;
    if (!user) throw new ApiError("unauthorized", "Valid bearer authentication is required", 401);
    if (!user.is_admin) throw new ApiError("forbidden", "Admin access is required", 403);
  });
  app.use("/readings", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }, requireAdmin);

  app.get("/readings", wrap(async (_req, res) => {
    res.json({ readings: await listReadings(db) });
  }));

  app.get("/readings/:id", wrap(async (req, res) => {
    res.json({ reading: await getReading(db, String(req.params.id)) });
  }));

  app.post("/readings", wrap(async (req, res) => {
    res.status(201).json({ reading: await createReading(db, req.body) });
  }));

  app.patch("/readings/:id", wrap(async (req, res) => {
    res.json({ reading: await changeReading(database, String(req.params.id), req.get("If-Match"), { body: req.body }) });
  }));

  app.delete("/readings/:id", wrap(async (req, res) => {
    await changeReading(database, String(req.params.id), req.get("If-Match"), { remove: true });
    res.status(204).end();
  }));

  app.get("/reading_events", wrap(async (req, res) => {
    const raw = new URLSearchParams(req.url.split("?")[1] ?? "");
    for (const name of ["cursor", "before", "after"]) {
      if (raw.getAll(name).length > 1) {
        throw new ApiError("invalid_parameters", "Duplicate timeline parameters are not allowed", 400);
      }
    }
    const { cursor, before, after } = req.query;
    res.json(await timelinePage(db, config.secretKeyBase, { cursor, before, after }));
  }));

  app.get("/reading_events/:id", wrap(async (req, res) => {
    const id = String(req.params.id);
    const event = await getReadingEvent(db, id);
    if (!event) throw new ApiError("not_found", "Reading event not found", 404);
    res.json({ reading_event: event });
  }));

  const indexFile = join(frontendDirectory, "index.html");
  if (existsSync(indexFile)) {
    app.use(express.static(frontendDirectory, { index: false }));
    app.get(/^\/(?:|timeline(?:\/[^/]+)?|admin(?:\/reading\/[^/]+)?)\/?$/, (_req, res) => {
      res.sendFile(indexFile);
    });
  }

  app.use((_req, _res, next) => next(new ApiError("not_found", "Route not found", 404)));

  const onError: ErrorRequestHandler = (error: unknown, req: Request, res: Response, _next: NextFunction) => {
    void _next;
    if (error instanceof ApiError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
    } else if (["23505", "SQLITE_CONSTRAINT_UNIQUE"].includes(String((error as { code?: string }).code)) && req.path.startsWith("/readings")) {
      res.status(409).json({ error: { code: "duplicate_reading", message: "This reader already has this title open." } });
    } else if ((error as { type?: string }).type?.startsWith("entity.")) {
      const message = "Invalid request body";
      res.status(400).json({ error: { code: "invalid_parameters", message } });
    } else {
      console.error("Request failed", error instanceof Error ? error.name : "UnknownError");
      res.status(500).json({ error: { code: "internal_error", message: "Internal server error" } });
    }
  };
  app.use(onError);
  return app;
}
