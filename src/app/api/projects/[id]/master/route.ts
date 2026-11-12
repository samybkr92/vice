import { attachment, jsonRes, withUser } from "@/server/api";
import { rateLimit } from "@/server/db";
import { exportMasterHtml } from "@/server/export";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    if (!(await rateLimit(`export:${user.id}`, 60, 600))) return jsonRes({ error: "Too many exports. Try again in a few minutes." }, 429);
    const out = await exportMasterHtml(user.id, id);
    if (!out) return jsonRes({ error: "No module guide has been generated yet." }, 409);
    const inline = new URL(req.url).searchParams.get("view") === "1";
    return new Response(out.html, {
      headers: {
        "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ...(inline ? {} : { "content-disposition": attachment(out.filename) }),
      },
    });
  });
}
