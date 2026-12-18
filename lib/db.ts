import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import {
  Problem,
  transition,
  type Actor,
  type Ticket,
  type Action,
  type Status,
  type Role,
} from "./workflow";

export type Query = (
  sql: string,
  params?: unknown[],
) => Promise<Record<string, unknown>[]>;
export interface DB {
  query: Query;
  transaction<T>(work: (query: Query) => Promise<T>): Promise<T>;
}
async function connect(): Promise<DB> {
  let db: DB;
  if (process.env.DATABASE_URL) {
    const { default: postgres } = await import("postgres");
    const pool = postgres(process.env.DATABASE_URL, {
      max: 2,
      prepare: false,
      idle_timeout: 15,
    });
    const adapter =
      (client: Pick<typeof pool, "unsafe">): Query =>
      async (sql, params = []) =>
        Array.from(
          await client.unsafe(
            sql,
            params as Parameters<typeof client.unsafe>[1],
          ),
        );
    db = {
      query: adapter(pool),
      transaction: async <T>(work: (q: Query) => Promise<T>) =>
        (await pool.begin((tx) => work(adapter(tx)))) as T,
    };
  } else {
    if (process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN)
      throw Error("A durable store is required on Vercel.");
    const { PGlite } = await import("@electric-sql/pglite");
    const path = process.env.VERCEL
      ? "memory://"
      : process.env.RELAY_DATA_DIR || join(process.cwd(), ".relay", "postgres");
    if (path !== "memory://") await mkdir(path, { recursive: true });
    const pg = new PGlite(path);
    db = {
      query: async (sql, p) =>
        (await pg.query<Record<string, unknown>>(sql, p)).rows,
      transaction: (work) =>
        pg.transaction((tx) =>
          work(
            async (sql, p) =>
              (await tx.query<Record<string, unknown>>(sql, p)).rows,
          ),
        ),
    };
  }
  await db.transaction(async (q) => {
    await q("SELECT pg_advisory_xact_lock(824720)");
    await q(
      "CREATE TABLE IF NOT EXISTS relay_spaces (id uuid PRIMARY KEY, extracts integer NOT NULL DEFAULT 0)",
    );
    await q(`CREATE TABLE IF NOT EXISTS relay_requests (
      id uuid PRIMARY KEY, workspace uuid NOT NULL REFERENCES relay_spaces(id), title text NOT NULL,
      description text NOT NULL, status text NOT NULL CHECK(status IN ('Draft','Submitted','Approved','Rejected','Cancelled')),
      "createdBy" text NOT NULL, version integer NOT NULL DEFAULT 1, updated timestamptz NOT NULL, history jsonb NOT NULL)`);
    await q(
      "CREATE INDEX IF NOT EXISTS relay_workspace_updated ON relay_requests(workspace, updated DESC)",
    );
  });
  return db;
}
const local = globalThis as typeof globalThis & {
  relayConnection?: Promise<DB>;
};
export function database(): Promise<DB> {
  return (local.relayConnection ??= connect().catch((err) => {
    delete local.relayConnection;
    throw err;
  }));
}
async function inWorkspace<T>(
  space: string,
  write: boolean,
  work: (q: Query) => Promise<T>,
) {
  const db = await database();
  if (process.env.VERCEL && !process.env.DATABASE_URL) {
    const { checkpoint } = await import("./checkpoint");
    return checkpoint(db, space, write, work);
  }
  return db.transaction(work);
}
const examples: [string, string, Status[]][] = [
  [
    "Research workspace access",
    "Grant read-only access to the research workspace so the design team can review the latest interview notes.",
    ["Draft"],
  ],
  [
    "Update the onboarding guide",
    "Publish the revised onboarding checklist and replace the outdated screenshots in the team handbook.",
    ["Draft", "Submitted"],
  ],
  [
    "Approve the prototype budget",
    "Approve the prototype budget for a two-week usability study with eight participants.",
    ["Draft", "Submitted", "Approved"],
  ],
  [
    "Refresh the release checklist",
    "Add a rollback verification step to the checklist before the next release.",
    ["Draft"],
  ],
  [
    "Extend analytics retention",
    "Extend staging analytics retention from seven days to thirty days for the migration review.",
    ["Draft", "Submitted", "Rejected"],
  ],
];
async function insert(
  q: Query,
  workspace: string,
  title: string,
  description: string,
  sequence: Status[],
  end: number,
) {
  const history = sequence.map((status, i) => ({
    status,
    actor: (["Approved", "Rejected"].includes(status)
      ? "Reviewer"
      : "Creator") as Role,
    at: new Date(end - (sequence.length - 1 - i) * 60000).toISOString(),
  }));
  const [row] = await q(
    `INSERT INTO relay_requests (id,workspace,title,description,status,"createdBy",version,updated,history)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) RETURNING id,title,description,status,"createdBy",version,updated,history`,
    [
      randomUUID(),
      workspace,
      title,
      description,
      sequence.at(-1),
      workspace + ":Creator",
      history.length,
      history.at(-1)!.at,
      JSON.stringify(history),
    ],
  );
  return row as unknown as Ticket;
}
export async function seed(workspace: string) {
  await inWorkspace(workspace, true, async (q) => {
    const rows = await q(
      "INSERT INTO relay_spaces(id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING id",
      [workspace],
    );
    if (!rows.length) return;
    for (const [i, [title, desc, sequence]] of examples.entries())
      await insert(
        q,
        workspace,
        title,
        desc,
        sequence,
        Date.now() - (1 + i * 8) * 3600000,
      );
  });
}
export async function list(actor: Actor) {
  const rows = await inWorkspace(actor.workspace, false, (q) =>
    q(
      `SELECT id,title,description,status,"createdBy",version,updated,history FROM relay_requests
    WHERE workspace=$1 AND (($2='Creator' AND "createdBy"=$3) OR ($2='Reviewer' AND history @> '[{"status":"Submitted"}]'::jsonb)) ORDER BY updated DESC,id`,
      [actor.workspace, actor.role, actor.id],
    ),
  );
  return rows as unknown as Ticket[];
}
export async function create(
  actor: Actor,
  draft: { title: string; description: string },
) {
  if (actor.role !== "Creator")
    throw new Problem(403, "FORBIDDEN", "Only creators can draft requests.");
  return inWorkspace(actor.workspace, true, async (q) => {
    await q("SELECT id FROM relay_spaces WHERE id=$1 FOR UPDATE", [
      actor.workspace,
    ]);
    const [count] = await q(
      "SELECT count(*) AS n FROM relay_requests WHERE workspace=$1",
      [actor.workspace],
    );
    if (Number(count.n) >= 100)
      throw new Problem(
        429,
        "WORKSPACE_LIMIT",
        "This demo workspace has reached its 100-request limit.",
      );
    return insert(
      q,
      actor.workspace,
      draft.title,
      draft.description,
      ["Draft"],
      Date.now(),
    );
  });
}
export async function update(
  actor: Actor,
  id: string,
  action: Action,
  version: number,
  reason?: string,
) {
  return inWorkspace(actor.workspace, true, async (q) => {
    const [row] = await q(
      "SELECT * FROM relay_requests WHERE workspace=$1 AND id=$2 FOR UPDATE",
      [actor.workspace, id],
    );
    if (!row)
      throw new Problem(404, "NOT_FOUND", "This request could not be found.");
    const item = row as unknown as Ticket;
    const status = transition(actor, item, action);
    if (version !== item.version)
      throw new Problem(
        409,
        "STALE_VERSION",
        "This request changed. Refresh and try again.",
      );
    const at = new Date().toISOString();
    const [saved] = await q(
      `UPDATE relay_requests SET status=$1,version=version+1,updated=$2,history=history || $3::jsonb
      WHERE workspace=$4 AND id=$5 RETURNING id,title,description,status,"createdBy",version,updated,history`,
      [
        status,
        at,
        JSON.stringify([
          { status, actor: actor.role, at, ...(reason && { reason }) },
        ]),
        actor.workspace,
        id,
      ],
    );
    return saved as unknown as Ticket;
  });
}
export async function reserveExtraction(space: string) {
  const rows = await inWorkspace(space, true, (q) =>
    q(
      "UPDATE relay_spaces SET extracts=extracts+1 WHERE id=$1 AND extracts<10 RETURNING id",
      [space],
    ),
  );
  if (!rows.length)
    throw new Problem(
      429,
      "EXTRACTION_LIMIT",
      "This workspace has used its ten AI previews. Manual drafts are still available.",
    );
}
