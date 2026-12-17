import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { Problem } from "./workflow";
import type { DB, Query } from "./db";

interface Snapshot {
  space: Record<string, unknown>;
  requests: Record<string, unknown>[];
}
// A workspace is small and bounded. PostgreSQL evaluates the same queries and constraints
// as the network adapter. A private object is the durable commit point between invocations.
export async function checkpoint<T>(
  db: DB,
  space: string,
  write: boolean,
  work: (query: Query) => Promise<T>,
) {
  const path = "workspaces/" + space + ".json";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const blob = await get(path, { access: "private", useCache: false });
      const prior: Snapshot | null = blob?.stream
        ? await new Response(blob.stream).json()
        : null;
      return await db.transaction(async (q) => {
        if (prior) {
          await q(
            "INSERT INTO relay_spaces SELECT * FROM jsonb_populate_record(NULL::relay_spaces,$1::jsonb)",
            [JSON.stringify(prior.space)],
          );
          await q(
            "INSERT INTO relay_requests SELECT * FROM jsonb_populate_recordset(NULL::relay_requests,$1::jsonb)",
            [JSON.stringify(prior.requests)],
          );
        }
        const result = await work(q);
        if (write) {
          const [workspace] = await q(
            "SELECT * FROM relay_spaces WHERE id=$1",
            [space],
          );
          const requests = await q(
            "SELECT * FROM relay_requests WHERE workspace=$1",
            [space],
          );
          await put(path, JSON.stringify({ space: workspace, requests }), {
            access: "private",
            addRandomSuffix: false,
            contentType: "application/json",
            // Compression can mark the read ETag weak. Blob writes compare the original object tag.
            ...(blob
              ? {
                  ifMatch: blob.blob.etag.replace(/^W\//, ""),
                  allowOverwrite: true,
                }
              : { allowOverwrite: false }),
          });
        }
        await q("DELETE FROM relay_requests WHERE workspace=$1", [space]);
        await q("DELETE FROM relay_spaces WHERE id=$1", [space]);
        return result;
      });
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError)) throw e;
    }
  }
  throw new Problem(
    409,
    "WORKSPACE_BUSY",
    "Another update is in progress. Refresh and retry.",
  );
}
