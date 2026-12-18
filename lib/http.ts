import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { Problem, roles, type Actor, type Role } from "./workflow";
const cookieName = "relay_session";
const claim = z
  .object({ space: z.uuid(), role: z.enum(roles), exp: z.number().int() })
  .strict();
const volatile = globalThis as typeof globalThis & { relaySecret?: string };
function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.VERCEL) throw Error("Missing session secret");
  return (volatile.relaySecret ??= randomBytes(48).toString("hex"));
}
function signature(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}
export async function current(): Promise<Actor | null> {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [payload, mac, extra] = token.split(".");
  if (!payload || !mac || extra || mac.length !== 43) return null;
  const correct = Buffer.from(signature(payload)),
    provided = Buffer.from(mac);
  if (correct.length !== provided.length || !timingSafeEqual(correct, provided))
    return null;
  try {
    const c = claim.parse(
      JSON.parse(Buffer.from(payload, "base64url").toString()),
    );
    if (c.exp < Date.now()) return null;
    return { id: c.space + ":" + c.role, role: c.role, workspace: c.space };
  } catch {
    return null;
  }
}
export async function setActor(space: string, role: Role) {
  const age = 7 * 86400;
  const payload = Buffer.from(
    JSON.stringify({ space, role, exp: Date.now() + age * 1000 }),
  ).toString("base64url");
  (await cookies()).set(cookieName, payload + "." + signature(payload), {
    httpOnly: true,
    secure: !!process.env.VERCEL,
    sameSite: "lax",
    path: "/",
    maxAge: age,
  });
}
export async function requireActor() {
  const a = await current();
  if (!a)
    throw new Problem(
      401,
      "SESSION_REQUIRED",
      "Open the demo workspace first.",
    );
  return a;
}
export async function readBody<T>(
  req: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  const origin = req.headers.get("origin");
  const url = new URL(req.url);
  // Next normalizes loopback URLs to localhost. The browser keeps its original loopback host.
  const localHost = req.headers.get("host");
  const sameLoopback =
    !process.env.VERCEL &&
    url.hostname === "localhost" &&
    localHost === ["127.0.0.1", url.port].filter(Boolean).join(":") &&
    origin === url.protocol + "//" + localHost;
  if (origin && origin !== url.origin && !sameLoopback)
    throw new Problem(
      403,
      "ORIGIN_DENIED",
      "Cross-site requests are not accepted.",
    );
  if (
    !req.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new Problem(415, "JSON_REQUIRED", "Use application/json.");
  const reader = req.body?.getReader();
  let length = 0;
  const chunks: Uint8Array[] = [];
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 20000) {
        await reader.cancel();
        throw new Problem(413, "BODY_TOO_LARGE", "Request body is too large.");
      }
      chunks.push(value);
    }
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Problem(400, "INVALID_JSON", "The body must contain valid JSON.");
  }
  return schema.parse(body);
}
export async function endpoint(fn: () => Promise<unknown>, status = 200) {
  const json = (body: unknown, s: number) =>
    Response.json(body, {
      status: s,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    return json({ data: await fn() }, status);
  } catch (e) {
    if (e instanceof z.ZodError)
      return json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Please check the marked fields.",
            fields: e.issues.map((i) => ({
              field: i.path.join("."),
              message: i.message,
            })),
          },
        },
        422,
      );
    if (e instanceof Problem)
      return json({ error: { code: e.code, message: e.message } }, e.status);
    console.error(
      "Relay operation failed",
      e instanceof Error ? e.name : "UnknownError",
    );
    return json(
      {
        error: {
          code: "SERVER_ERROR",
          message: "The operation could not be completed. Please try again.",
        },
      },
      500,
    );
  }
}
