import { attachment, withUser } from "@/server/api";
import { getFile } from "@/server/repo";
import { storage } from "@/server/storage";

export const runtime = "nodejs";

/** Owner-only download of an original. Always an attachment so nothing uploaded renders on our origin. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    const f = await getFile(user.id, id);
    const bytes = await storage().get(f.storageKey);
    return new Response(Buffer.from(bytes), {
      headers: { "content-type": "application/octet-stream", "content-disposition": attachment(f.filename), "x-content-type-options": "nosniff", "cache-control": "private, no-store", "content-security-policy": "default-src 'none'; sandbox" },
    });
  });
}
