import test from "node:test";
import assert from "node:assert/strict";
import { extract } from "../lib/extract";
import { sourceTitle } from "../public/source-title.mjs";
test("accept grounded summary and preserve case", () =>
  assert.deepEqual(
    sourceTitle("dashboard access", "Please grant dashboard access."),
    { title: "Dashboard access", usedExcerpt: false },
  ));
test("replace unsupported model text with source language", () =>
  assert.deepEqual(
    sourceTitle(
      "Buy a synchronization tool.",
      "Please grant read-only access. Complete this by Friday.",
    ),
    { title: "Grant read-only access", usedExcerpt: true },
  ));
test("empty or oversize output produces a bounded title", () => {
  const note = "Review the budget for ".repeat(50);
  for (const candidate of ["", note])
    assert.ok(sourceTitle(candidate, note).title.length <= 100);
});

test("a summary must preserve negation, conditions and timing", () => {
  for (const note of [
    "Do not grant access until the manager signs off.",
    "Grant access only if an owner is assigned.",
    "Do the audit. Never grant access without approval.",
  ]) {
    const result = sourceTitle("grant access", note);
    assert.equal(result.usedExcerpt, true);
    assert.match(result.title, /not|only if|never/i);
  }
});
test("a punctuation-only note still produces editable, valid text", () => {
  assert.ok(sourceTitle("", "..........").title.length > 0);
});

test("server inference preserves source facts even when a provider invents a date", async (t) => {
  const note = "Review billing access. The renewal date is still unknown.";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      message: {
        content: JSON.stringify({
          title: "Renew on Friday",
          description: "Approved through June.",
        }),
      },
    }),
  );
  const previous = process.env.AI_GATEWAY_API_KEY;
  delete process.env.AI_GATEWAY_API_KEY;
  try {
    const draft = await extract(note);
    assert.equal(draft.title, "Review billing access");
    assert.equal(draft.description, note);
    assert.equal(draft.usedExcerpt, true);
  } finally {
    if (previous !== undefined) process.env.AI_GATEWAY_API_KEY = previous;
  }
});
