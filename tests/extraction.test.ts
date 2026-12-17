import test from "node:test";
import assert from "node:assert/strict";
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
