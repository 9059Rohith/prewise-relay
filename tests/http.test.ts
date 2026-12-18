import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { readBody } from "../lib/http";
import { Problem } from "../lib/workflow";

for (const [origin, allowed] of [
  ["http://127.0.0.1:3218", true],
  ["http://127.0.0.1:3999", false],
  ["https://example.org", false],
] as const) {
  test("normalized local route with browser origin " + origin, async () => {
    const req = new Request("http://localhost:3218/api/session", {
      method: "POST",
      body: "{}",
      headers: {
        origin,
        host: "127.0.0.1:3218",
        "content-type": "application/json",
      },
    });
    const result = readBody(req, z.object({}).strict());
    if (allowed) assert.deepEqual(await result, {});
    else
      await assert.rejects(
        result,
        (e) => e instanceof Problem && e.code === "ORIGIN_DENIED",
      );
  });
}
