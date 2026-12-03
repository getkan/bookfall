import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ApiError, request } from "../../src/client/api.ts";

test("sends a bearer token and surfaces API errors", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_path, options) => {
      assert.equal(new Headers(options?.headers).get("Authorization"), "Bearer secret");
      return Response.json({ error: { code: "revision_expired", message: "Restart required" } }, { status: 410 });
    };
    await assert.rejects(request("/reading_events", {}, "secret"), (error: unknown) =>
      error instanceof ApiError && error.status === 410 && error.code === "revision_expired" && error.message === "Restart required");
  } finally {
    globalThis.fetch = original;
  }
});
