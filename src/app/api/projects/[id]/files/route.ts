import { jsonRes, withUser } from "@/server/api";
import { config } from "@/server/config";
import { rateLimit } from "@/server/db";
import { PART_BYTES, UploadLimit, storeUpload, storeUploadPart } from "@/server/uploads";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Authenticated upload into private storage. One file per request keeps memory bounded and errors per-file.
 * Files over a few MB come as raw parts (x-upload-id / x-part / x-parts headers) because the platform caps request bodies.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  return await withUser(req, async (user) => {
    const uploadId = req.headers.get("x-upload-id");
    if (uploadId) {
      const part = Number(req.headers.get("x-part"));
      if (part === 0 && !(await rateLimit(`upload:${user.id}`, 300, 3600))) return jsonRes({ error: "Upload limit reached for this hour. Try again later." }, 429);
      if (Number(req.headers.get("content-length") ?? 0) > PART_BYTES + 1024) return jsonRes({ error: "Upload part too large." }, 413);
      const bytes = new Uint8Array(await req.arrayBuffer());
      let name = "upload";
      try { name = decodeURIComponent(req.headers.get("x-filename") ?? "upload"); } catch { /* keep default */ }
      try {
        const r = await storeUploadPart(user.id, projectId, { uploadId, part, parts: Number(req.headers.get("x-parts")), name, bytes });
        return jsonRes(r, r.done ? 201 : 202);
      } catch (e) {
        if (e instanceof UploadLimit) return jsonRes({ error: e.message }, e.status);
        throw e;
      }
    }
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
