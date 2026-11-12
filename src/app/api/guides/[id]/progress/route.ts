import { z } from "zod";
import { jsonRes, withUser } from "@/server/api";
import { getGuide, getProgress, saveProgress } from "@/server/repo";

export const runtime = "nodejs";

const Data = z.object({
  lastSection: z.string().max(80).optional(),
  doneSections: z.array(z.string().max(80)).max(500),
  doneProblems: z.array(z.string().max(160)).max(5000),
  bookmarks: z.array(z.object({ key: z.string().max(80), anchor: z.string().max(160).optional(), label: z.string().max(200), at: z.string().max(40) })).max(300),
  notes: z.record(z.string().max(80), z.string().max(8000)),
});

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    await getGuide(user.id, id);
    return jsonRes(await getProgress(user.id, id));
  });
}
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    const body = z.object({ data: Data, baseRevision: z.number().int().min(0) }).parse(await req.json());
    const res = await saveProgress(user.id, id, body.data, body.baseRevision);
    return jsonRes(res, res.ok ? 200 : 409);
  });
}
