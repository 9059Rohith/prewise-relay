import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { seed, list, create, update } from "../lib/db";
import { Problem, type Actor } from "../lib/workflow";
test("PostgreSQL roundtrip, workspace separation, history and concurrent decisions", async () => {
  process.env.RELAY_DATA_DIR = "memory://";
  delete process.env.DATABASE_URL;
  const space = randomUUID(),
    second = randomUUID();
  const creator: Actor = {
      workspace: space,
      id: space + ":Creator",
      role: "Creator",
    },
    reviewer: Actor = { ...creator, id: space + ":Reviewer", role: "Reviewer" };
  await seed(space);
  await seed(space);
  await seed(second);
  assert.equal((await list(creator)).length, 5);
  const t = await create(creator, {
    title: "Study access",
    description: "Provide read access for the study.",
  });
  assert.equal(t.status, "Draft");
  assert.equal(
    (await list(reviewer)).some((r) => r.id === t.id),
    false,
  );
  await assert.rejects(
    create(reviewer, t),
    (e) => e instanceof Problem && e.status === 403,
  );
  await assert.rejects(
    update({ ...reviewer, workspace: second }, t.id, "approve", 1),
    (e) => e instanceof Problem && e.status === 404,
  );
  await assert.rejects(
    update(creator, t.id, "submit", 2),
    (e) => e instanceof Problem && e.code === "STALE_VERSION",
  );
  const submitted = await update(creator, t.id, "submit", 1);
  assert.equal(submitted.version, 2);
  const results = await Promise.allSettled([
    update(reviewer, t.id, "approve", 2),
    update(reviewer, t.id, "reject", 2),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const item = (await list(creator)).find((r) => r.id === t.id)!;
  assert.equal(item.version, 3);
  assert.deepEqual(
    item.history.map((h) => h.actor),
    ["Creator", "Creator", "Reviewer"],
  );
  assert.equal(item.history.at(-1)?.status, item.status);
  const draft = await create(creator, {
    title: "Export report",
    description: "Prepare the trial results.",
  });
  await update(creator, draft.id, "submit", 1);
  await update(reviewer, draft.id, "reject", 2, "Identify the report owner.");
  await update(creator, draft.id, "cancel", 3, "Superseded by a new request.");
  const closed = (await list(creator)).find((r) => r.id === draft.id)!;
  assert.deepEqual(
    closed.history.map((e) => e.reason),
    [
      undefined,
      undefined,
      "Identify the report owner.",
      "Superseded by a new request.",
    ],
  );
});
