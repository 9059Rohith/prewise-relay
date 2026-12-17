import { randomUUID } from "node:crypto";
import { z } from "zod";
import { current, endpoint, readBody, setActor } from "@/lib/http";
import { seed } from "@/lib/db";
import { roles } from "@/lib/workflow";
export const POST = (req: Request) =>
  endpoint(async () => {
    const { role } = await readBody(
      req,
      z.object({ role: z.enum(roles).optional() }).strict(),
    );
    const previous = await current();
    const space = previous?.workspace ?? randomUUID();
    if (!previous) await seed(space);
    const next = role ?? previous?.role ?? "Creator";
    await setActor(space, next);
    return { workspace: space, id: space + ":" + next, role: next };
  });
