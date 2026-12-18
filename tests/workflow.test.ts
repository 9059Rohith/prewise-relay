import test from "node:test";
import assert from "node:assert/strict";
import {
  actions,
  roles,
  states,
  transition,
  draftSchema,
  changeSchema,
  Problem,
  type Action,
  type Role,
  type Status,
} from "../lib/workflow";
type Decisions = Partial<Record<Action, Status>>;
const expected: Record<Role, Partial<Record<Status, Decisions>>> = {
  Creator: {
    Draft: { submit: "Submitted", cancel: "Cancelled" },
    Submitted: { cancel: "Cancelled" },
    Rejected: { cancel: "Cancelled" },
  },
  Reviewer: { Submitted: { approve: "Approved", reject: "Rejected" } },
};
for (const role of roles)
  for (const status of states)
    for (const action of actions) {
      test(role + " / " + status + " / " + action, () => {
        const run = () =>
          transition(
            { id: "a", role, workspace: "w" },
            { createdBy: "a", status },
            action,
          );
        const next = expected[role]?.[status]?.[action];
        if (next) assert.equal(run(), next);
        else assert.throws(run, Problem);
      });
    }
test("creator ownership", () =>
  assert.throws(
    () =>
      transition(
        { id: "b", role: "Creator", workspace: "w" },
        { createdBy: "a", status: "Draft" },
        "submit",
      ),
    (e) => e instanceof Problem && e.status === 403,
  ));
test("input bounds and client-controlled properties", () => {
  for (const bad of [
    { title: " ", description: "a" },
    { title: "a", description: "" },
    { title: "a", description: "x".repeat(2001) },
    { title: "a", description: "a", status: "Approved" },
  ])
    assert.equal(draftSchema.safeParse(bad).success, false);
  assert.deepEqual(draftSchema.parse({ title: " ok ", description: " hi " }), {
    title: "ok",
    description: "hi",
  });
  assert.equal(
    changeSchema.safeParse({ action: "approve", version: 0 }).success,
    false,
  );
});

test("decision reasons are optional, bounded and scoped to rejection or cancellation", () => {
  const change = { action: "reject", version: 2 };
  assert.equal(
    changeSchema.parse({ ...change, reason: "  Add an owner.  " }).reason,
    "Add an owner.",
  );
  assert.equal(
    changeSchema.safeParse({ ...change, reason: "a".repeat(501) }).success,
    false,
  );
  assert.equal(
    changeSchema.safeParse({ ...change, action: "submit", reason: "why" })
      .success,
    false,
  );
  assert.equal(changeSchema.safeParse(change).success, true);
});
