import { attachment, jsonRes, withUser } from "@/server/api";
import { rateLimit } from "@/server/db";
import { exportGuideHtml } from "@/server/export";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    if (!(await rateLimit(`export:${user.id}`, 60, 600))) return jsonRes({ error: "Too many exports. Try again in a few minutes." }, 429);
    const { html, filename } = await exportGuideHtml(user.id, id);
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff",
        // The document has no scripts; the header enforces it even if a renderer bug ever let markup through.
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ...(inline ? {} : { "content-disposition": attachment(filename) }),
      },
    });
  });
}
