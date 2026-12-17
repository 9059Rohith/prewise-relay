import { endpoint, readBody, requireActor } from "@/lib/http";
import { create, list } from "@/lib/db";
import { draftSchema } from "@/lib/workflow";
export const GET = () => endpoint(async () => list(await requireActor()));
export const POST = (req: Request) =>
  endpoint(
    async () => create(await requireActor(), await readBody(req, draftSchema)),
    201,
  );
