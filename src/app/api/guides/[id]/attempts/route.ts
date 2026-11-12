import { z } from "zod";
import { jsonRes, withUser } from "@/server/api";
import { getSection, saveAttempt } from "@/server/repo";
import { problemsOf } from "@/lib/ast";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return await withUser(req, async (user) => {
    const body = z.object({ sectionKey: z.string().max(80), timed: z.boolean(), startedAt: z.string().max(40), durationS: z.number().int().min(0).max(86400), marks: z.record(z.string().max(80), z.number().min(0).max(100)) }).parse(await req.json());
    const section = await getSection(user.id, id, body.sectionKey);
    if (!section) return jsonRes({ error: "Not found." }, 404);
    // Scores are recomputed server-side against the paper's own marks.
    const problems = problemsOf(section.content);
    let score = 0;
    let max = 0;
    const detail: Record<string, number> = {};
    for (const p of problems) {
      const m = p.marks ?? 1;
      max += m;
      const got = Math.min(m, body.marks[p.id] ?? 0);
      detail[p.id] = got;
      score += got;
    }
    const attemptId = await saveAttempt(user.id, id, { sectionKey: body.sectionKey, timed: body.timed, startedAt: body.startedAt, finishedAt: new Date().toISOString(), durationS: body.durationS, score, maxScore: max, detail });
    return jsonRes({ attemptId, score, maxScore: max }, 201);
  });
}
