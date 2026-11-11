import { jsonRes, withUser } from "@/server/api";
import { getGuide, searchGuide } from "@/server/repo";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(req, (user) => {
    getGuide(user.id, id);
    return jsonRes({ results: searchGuide(user.id, id, new URL(req.url).searchParams.get("q") ?? "") });
  });
}
