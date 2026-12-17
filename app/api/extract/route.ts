import { z } from "zod";
import { readBody, endpoint, requireActor } from "@/lib/http";
import { reserveExtraction } from "@/lib/db";
import { extract } from "@/lib/extract";
import { Problem } from "@/lib/workflow";
export const maxDuration = 60;
export const POST = (req: Request) =>
  endpoint(async () => {
    const actor = await requireActor();
    if (actor.role !== "Creator")
      throw new Problem(403, "FORBIDDEN", "Only creators can prepare a draft.");
    const { note } = await readBody(
      req,
      z.object({ note: z.string().trim().min(10).max(2500) }).strict(),
    );
    await reserveExtraction(actor.workspace);
    return extract(note);
  });
