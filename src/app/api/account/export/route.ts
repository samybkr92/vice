import { attachment, jsonRes, withUser } from "@/server/api";
import { rateLimit } from "@/server/db";
import { exportUserData } from "@/server/repo";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return await withUser(req, async (user) => {
    if (!(await rateLimit(`account-export:${user.id}`, 6, 3600))) return jsonRes({ error: "Too many exports. Try again later." }, 429);
    return new Response(JSON.stringify(await exportUserData(user.id), null, 2), { headers: { "content-type": "application/json", "content-disposition": attachment("study-grid-export.json"), "cache-control": "private, no-store" } });
  });
}
