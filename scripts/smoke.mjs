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
  assert.ok(
    [expected].flat().includes(response.status),
    JSON.stringify({ status: response.status, result }),
  );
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
const { data: race } = await call(
  "/api/requests",
  "POST",
  {
    title: "Competing review decisions",
    description: "Two reviewers opened the same version.",
  },
  201,
);
const racePath = "/api/requests/" + race.id;
await call(racePath, "PATCH", { action: "submit", version: 1 }, 200);
await call("/api/session", "POST", { role: "Reviewer" }, 200);
const attempts = await Promise.all([
  call(racePath, "PATCH", { action: "approve", version: 2 }, [200, 409]),
  call(
    racePath,
    "PATCH",
    { action: "reject", version: 2, reason: "Missing owner." },
    [200, 409],
  ),
]);
assert.equal(attempts.filter((r) => r.data).length, 1);
const final = (await call("/api/requests", "GET", undefined, 200)).data.find(
  (r) => r.id === race.id,
);
assert.equal(final.version, 3);
assert.equal(final.history.length, 3);
assert.equal(final.status, attempts.find((r) => r.data).data.status);
assert.equal(
  final.history.at(-1).reason,
  final.status === "Rejected" ? "Missing owner." : undefined,
);
console.log(
  "Passed HTTP validation, permissions, persistence, and competing approval and rejection.",
);
