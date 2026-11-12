import { z } from "zod";
import { jsonRes, withUser } from "@/server/api";
import { rateLimit } from "@/server/db";
import { getUserPrefs, saveUserPrefs } from "@/server/repo";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return await withUser(req, async (user) => jsonRes(await getUserPrefs(user.id)));
}

/** Autosave endpoint. 409 carries the server copy when another device saved first. */
export async function PUT(req: Request) {
  return await withUser(req, async (user) => {
    if (!(await rateLimit(`prefs:${user.id}`, 240, 600))) return jsonRes({ error: "Saving too fast. Your last change will be saved shortly." }, 429);
    const body = z.object({ prefs: z.unknown(), baseRevision: z.number().int().min(0) }).parse(await req.json());
    const res = await saveUserPrefs(user.id, body.prefs, body.baseRevision);
    return jsonRes(res, res.ok ? 200 : 409);
  });
}
