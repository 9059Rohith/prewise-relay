import { z } from "zod";
import { endpoint, readBody, requireActor } from "@/lib/http";
import { update } from "@/lib/db";
import { changeSchema } from "@/lib/workflow";
export const PATCH = (req: Request, ctx: RouteContext<"/api/requests/[id]">) =>
  endpoint(async () => {
    const actor = await requireActor();
    const { id } = await ctx.params;
    const { action, version, reason } = await readBody(req, changeSchema);
    return update(actor, z.uuid().parse(id), action, version, reason);
  });
