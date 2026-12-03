import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("Vite proxies API requests to the default or configured backend", () => {
  const script = `
    import config from "./vite.config.mjs";
    console.log(JSON.stringify(config.server.proxy));
  `;
  for (const [current, legacy, expected] of [
    [undefined, undefined, "http://localhost:3001"],
    ["http://api:3001", undefined, "http://api:3001"],
    [undefined, "http://legacy:3001", "http://legacy:3001"],
    ["http://api:3001", "http://legacy:3001", "http://api:3001"],
  ]) {
    const env = { ...process.env };
    delete env.MISS_MICROS_BOOKFALL_API_PROXY_TARGET;
    delete env.BOOKFALL_API_PROXY_TARGET;
    if (current) env.MISS_MICROS_BOOKFALL_API_PROXY_TARGET = current;
    if (legacy) env.BOOKFALL_API_PROXY_TARGET = legacy;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      env, encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    const proxy: Record<string, string> = JSON.parse(result.stdout);
    for (const route of ["/login", "/readings", "/reading_events", "/up"]) {
      assert.equal(proxy[route], expected);
    }
  }
});
