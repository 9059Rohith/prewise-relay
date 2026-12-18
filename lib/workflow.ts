import { z } from "zod";

export const roles = ["Creator", "Reviewer"] as const;
export const states = [
  "Draft",
  "Submitted",
  "Approved",
  "Rejected",
  "Cancelled",
] as const;
export const actions = ["submit", "approve", "reject", "cancel"] as const;
export type Role = (typeof roles)[number];
export type Status = (typeof states)[number];
export type Action = (typeof actions)[number];
export type Actor = { id: string; role: Role; workspace: string };
export type Event = {
  status: Status;
  actor: Role;
  at: string;
  reason?: string;
};
export type Ticket = {
  id: string;
  title: string;
  description: string;
  status: Status;
  createdBy: string;
  version: number;
  updated: string;
  history: Event[];
};
export const draftSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a title.").max(100),
    description: z.string().trim().min(1, "Describe the request.").max(2000),
  })
  .strict();
export const changeSchema = z
  .object({
    action: z.enum(actions),
    version: z.number().int().positive(),
    reason: z
      .string()
      .trim()
      .max(500, "Use 500 characters or fewer.")
      .optional(),
  })
  .strict()
  .refine(
    (change) => !change.reason || ["reject", "cancel"].includes(change.action),
    {
      path: ["reason"],
      message: "A reason can accompany a rejection or cancellation.",
    },
  );
export class Problem extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const rules: Record<Action, { role: Role; from: Status[]; to: Status }> = {
  submit: { role: "Creator", from: ["Draft"], to: "Submitted" },
  approve: { role: "Reviewer", from: ["Submitted"], to: "Approved" },
  reject: { role: "Reviewer", from: ["Submitted"], to: "Rejected" },
  cancel: {
    role: "Creator",
    from: ["Draft", "Submitted", "Rejected"],
    to: "Cancelled",
  },
};
export function transition(
  actor: Actor,
  request: Pick<Ticket, "status" | "createdBy">,
  action: Action,
): Status {
  const rule = rules[action];
  if (
    actor.role !== rule.role ||
    (actor.role === "Creator" && actor.id !== request.createdBy)
  )
    throw new Problem(
      403,
      "FORBIDDEN",
      "Your role or ownership does not permit this action.",
    );
  if (!rule.from.includes(request.status))
    throw new Problem(
      409,
      "INVALID_TRANSITION",
      `Cannot ${action} a ${request.status.toLowerCase()} request.`,
    );
  return rule.to;
}
export function available(actor: Actor, item: Ticket): Action[] {
  return actions.filter((action) => {
    try {
      transition(actor, item, action);
      return true;
    } catch {
      return false;
    }
  });
}
export const stateLabels: Record<Status, string> = {
  Draft: "Draft",
  Submitted: "In review",
  Approved: "Approved",
  Rejected: "Rejected",
  Cancelled: "Cancelled",
};
export const actionLabels: Record<Action, string> = {
  submit: "Submit for review",
  approve: "Approve request",
  reject: "Reject",
  cancel: "Cancel request",
};
