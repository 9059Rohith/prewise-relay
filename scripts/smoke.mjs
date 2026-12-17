// Run against a started local app or a deployment. Creates one isolated demo workspace.
import assert from "node:assert/strict";
const base = process.argv[2] || "http://localhost:3000";
let cookie = "";
async function call(path, method, body, expected) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      "content-type": "application/json",
      origin: new URL(base).origin,
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const token = response.headers.get("set-cookie");
  if (token) cookie = token.split(";")[0];
  const result = await response.json();
  assert.equal(response.status, expected, JSON.stringify(result));
  return result;
}
await call("/api/requests", "GET", undefined, 401);
await call("/api/session", "POST", {}, 200);
assert.equal(
  (await call("/api/requests", "GET", undefined, 200)).data.length,
  5,
);
assert.equal(
  (await call("/api/requests", "POST", { title: "  ", description: "x" }, 422))
    .error.code,
  "VALIDATION_ERROR",
);
const { data: d } = await call(
  "/api/requests",
  "POST",
  { title: "QA access request", description: "Verify the review lifecycle." },
  201,
);
const path = "/api/requests/" + d.id;
await call(path, "PATCH", { action: "approve", version: 1 }, 403);
await call(path, "PATCH", { action: "submit", version: 4 }, 409);
await call(path, "PATCH", { action: "submit", version: 1 }, 200);
await call("/api/session", "POST", { role: "Reviewer" }, 200);
await call(
  "/api/requests",
  "POST",
  { title: "Wrong role", description: "Wrong role" },
  403,
);
const decision = (
  await call(path, "PATCH", { action: "approve", version: 2 }, 200)
).data;
assert.deepEqual(
  decision.history.map((e) => e.status),
  ["Draft", "Submitted", "Approved"],
);
await call("/api/session", "POST", { role: "Creator" }, 200);
await call(path, "PATCH", { action: "cancel", version: 3 }, 409);
const saved = (await call("/api/requests", "GET", undefined, 200)).data.find(
  (x) => x.id === d.id,
);
assert.equal(saved.status, "Approved");
assert.equal(saved.version, 3);
console.log(
  "Passed HTTP validation, permissions, stale versions, persistence and decision history.",
);
