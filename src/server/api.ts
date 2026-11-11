import "server-only";
import { ZodError } from "zod";
import { currentUser, sameOrigin, type User } from "./auth";
import { UploadRejected } from "./extract";
import { NotFound } from "./repo";

export const jsonRes = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** Auth + CSRF + uniform errors for route handlers. A missing row and someone else's row both return 404. */
export async function withUser(req: Request, fn: (user: User) => Promise<Response> | Response): Promise<Response> {
  const user = await currentUser();
  if (!user) return jsonRes({ error: "Sign in to continue." }, 401);
  if (req.method !== "GET" && req.method !== "HEAD" && !(await sameOrigin(req))) return jsonRes({ error: "Cross-site request refused." }, 403);
  try {
    return await fn(user);
  } catch (e) {
    if (e instanceof NotFound) return jsonRes({ error: "Not found." }, 404);
    if (e instanceof ZodError) return jsonRes({ error: "Invalid request." }, 400);
    if (e instanceof UploadRejected) return jsonRes({ error: e.message }, 415);
    console.error("[api]", e instanceof Error ? e.message : e);
    return jsonRes({ error: "Something went wrong on our side." }, 500);
  }
}

/** Safe Content-Disposition filename (ASCII fallback + RFC 5987). */
export function attachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\/]/g, "_").slice(0, 120) || "file";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename.slice(0, 120))}`;
}
