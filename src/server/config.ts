import { isIP } from "node:net";

export interface Config {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  secretKeyBase: string;
  frontendOrigin: string;
  trustedProxies: string[];
  dbPoolMax: number;
}

const DEV_SECRET = "development-only-secret-key-base-do-not-use-in-production";

export function parseFrontendOrigin(origin: string): string {
  const invalid = new Error("FRONTEND_ORIGIN must be one HTTP(S) origin without a path or wildcard");
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw invalid;
  }
  const valid =
    ["http:", "https:"].includes(url.protocol) &&
    url.host !== "" &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    !origin.includes("*") &&
    url.origin === origin;
  if (!valid) throw invalid;
  return origin;
}

export function parseTrustedProxies(value: string | undefined): string[] {
  const entries = (value ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
  for (const entry of entries) {
    const [address, prefix, ...rest] = entry.split("/");
    const family = address ? isIP(address) : 0;
    const maxPrefix = family === 4 ? 32 : 128;
    const validPrefix = prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= maxPrefix);
    if (!address || !family || rest.length > 0 || !validPrefix) {
      throw new Error(`TRUSTED_PROXY_CIDRS contains an invalid entry: ${entry}`);
    }
  }
  return entries;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const nodeEnv = env.NODE_ENV || "development";
  const production = nodeEnv === "production";

  const frontendOrigin = env.FRONTEND_ORIGIN;
  if (production && !frontendOrigin) throw new Error("FRONTEND_ORIGIN must be set in production");

  const secretKeyBase = env.SECRET_KEY_BASE || (production ? undefined : DEV_SECRET);
  if (!secretKeyBase) throw new Error("SECRET_KEY_BASE must be set in production");

  const databaseUrl = env.DATABASE_URL || (production ? undefined : `sqlite:db/${nodeEnv}.sqlite3`);
  if (!databaseUrl) throw new Error("DATABASE_URL must be set in production");
  if (production && !/^postgres(ql)?:\/\//.test(databaseUrl)) throw new Error("Production requires a PostgreSQL DATABASE_URL");

  return {
    nodeEnv,
    port: Number(env.PORT) || 3001,
    databaseUrl,
    secretKeyBase,
    frontendOrigin: parseFrontendOrigin(frontendOrigin || "http://localhost:3000"),
    trustedProxies: parseTrustedProxies(env.TRUSTED_PROXY_CIDRS),
    dbPoolMax: Number(env.DB_POOL_MAX) || 3,
  };
}
