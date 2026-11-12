import { jsonRes, withUser } from "@/server/api";
import { config } from "@/server/config";
import { rateLimit } from "@/server/db";
import { UploadLimit, storeUpload } from "@/server/uploads";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Authenticated upload into private storage. One file per request keeps memory bounded and errors per-file. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  return await withUser(req, async (user) => {
    if (!(await rateLimit(`upload:${user.id}`, 300, 3600))) return jsonRes({ error: "Upload limit reached for this hour. Try again later." }, 429);
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > config.maxUploadBytes + 64 * 1024) return jsonRes({ error: `Files can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB.` }, 413);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return jsonRes({ error: "No file was received." }, 400);
    try {
      return jsonRes(await storeUpload(user.id, projectId, file.name, new Uint8Array(await file.arrayBuffer())), 201);
    } catch (e) {
      if (e instanceof UploadLimit) return jsonRes({ error: e.message }, e.status);
      throw e;
    }
  });
}
