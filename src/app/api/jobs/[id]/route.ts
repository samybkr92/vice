import { z } from "zod";
import { jsonRes, withUser } from "@/server/api";
import { cancelJob, getJob, jobEvents, jobNeedsKick, kick, retryJob } from "@/server/jobs";

export const runtime = "nodejs";
/** The worker runs in after(); this is how long the platform lets it live. */
export const maxDuration = 300;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    const job = await getJob(user.id, id);
    if (jobNeedsKick(job)) kick();
    const after = Number(new URL(req.url).searchParams.get("after") ?? 0) || 0;
    const { payload: _p, userId: _u, ...safe } = job;
    return jsonRes({ job: safe, events: (await jobEvents(user.id, id, after)) });
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    const { action } = z.object({ action: z.enum(["cancel", "retry"]) }).parse(await req.json());
    if (action === "cancel") await cancelJob(user.id, id);
    else await retryJob(user.id, id);
    return jsonRes({ ok: true });
  });
}
