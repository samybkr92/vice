import { z } from "zod";
import { jsonRes, withUser } from "@/server/api";
import { cancelJob, getJob, jobEvents, kick, retryJob } from "@/server/jobs";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(req, (user) => {
    const job = getJob(user.id, id);
    if (job.status === "queued") kick();
    const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
    const { payload: _p, userId: _u, ...safe } = job;
    return jsonRes({ job: safe, events: jobEvents(user.id, id, after) });
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withUser(req, async (user) => {
    const { action } = z.object({ action: z.enum(["cancel", "retry"]) }).parse(await req.json());
    if (action === "cancel") cancelJob(user.id, id);
    else retryJob(user.id, id);
    return jsonRes({ ok: true });
  });
}
