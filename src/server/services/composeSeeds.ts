import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { localReadings } from "../seeds/readings.js";
import type { SeedReading } from "../seeds/readings.js";

const container = "miss-micros-bookfall-local_postgres_1";
const projectRoot = fileURLToPath(new URL("../../../", import.meta.url));

export function composeSeedSql(readings: SeedReading[], schema: string): string {
  const json = JSON.stringify(readings).replaceAll("\\", "\\\\").replaceAll("'", "''");
  const quotedSchema = `"${schema.replaceAll('"', '""')}"`;
  return `
BEGIN;
SELECT pg_advisory_xact_lock(200123, 1947);
WITH samples AS (
  SELECT * FROM jsonb_to_recordset(E'${json}'::jsonb) AS sample(
    user_id text, title text, author text, format text,
    started_at timestamptz, finished_at timestamptz, rating integer, review text
  )
), inserted AS (
  INSERT INTO ${quotedSchema}.reading (user_id, title, author, format, started_at, finished_at, rating, review)
  SELECT user_id, title, author, format, started_at, finished_at, rating, review
  FROM samples sample
  WHERE NOT EXISTS (
    SELECT 1 FROM ${quotedSchema}.reading existing
    WHERE existing.user_id = sample.user_id AND existing.title = sample.title
      AND existing.started_at = sample.started_at
  )
  RETURNING id
)
SELECT count(*) FROM inserted;
COMMIT;
`;
}

function podman(args: string[], input?: string): string {
  const result = spawnSync("podman", ["--remote=false", ...args], { encoding: "utf8", input });
  if (result.error) throw new Error(`Could not run local Podman: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`Local Podman failed (${result.signal ?? result.status}): ${result.stderr.trim()}`);
  }
  return result.stdout;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function seedComposeDatabase(env: NodeJS.ProcessEnv): number {
  if (env.VERCEL || (env.NODE_ENV && env.NODE_ENV !== "development")) {
    throw new Error("Compose sample seeding is for local development only");
  }
  const inspected = podman([
    "inspect", "--format", "{{.State.Running}}\n{{.Config.Image}}\n{{json .Config.Labels}}\n{{.Id}}", container,
  ]).trim().split("\n");
  let labels: unknown;
  try {
    labels = JSON.parse(inspected[2] ?? "null");
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("Invalid local Podman inspect output");
    throw error;
  }
  if (
    inspected.length !== 4 || inspected[0] !== "true" || inspected[1] !== "docker.io/library/postgres:17" ||
    !/^[a-f0-9]{64}$/.test(inspected[3] ?? "") ||
    !isRecord(labels) || labels["com.docker.compose.project"] !== "miss-micros-bookfall-local" ||
    labels["com.docker.compose.service"] !== "postgres" ||
    typeof labels["com.docker.compose.project.working_dir"] !== "string" ||
    !existsSync(labels["com.docker.compose.project.working_dir"]) ||
    realpathSync(labels["com.docker.compose.project.working_dir"]) !== realpathSync(projectRoot)
  ) {
    throw new Error("Container is not this project's local Compose database");
  }
  const output = podman([
    "exec", "-i", inspected[3]!, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
    "-h", "/var/run/postgresql", "-p", "5432", "-U", "bookfall", "-d", "bookfall",
  ], composeSeedSql(localReadings, "public")).trim();
  const count = Number(output);
  if (!/^\d+$/.test(output) || !Number.isSafeInteger(count)) {
    throw new Error("Compose PostgreSQL seed returned an invalid result");
  }
  return count;
}
