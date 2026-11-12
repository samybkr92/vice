import "server-only";
import { classifyPrompt } from "../ai/prompts";
import { ProviderError, generateStructured, getProvider } from "../ai/provider";
import { analyzeModule, type QuestionOverride, type SourceFile } from "../analysis";
import type { JobCtx } from "../jobs";
import { filePages, isUsable, listFiles, listModules, saveAnalysis, type FileRec, type SourceMapEntry } from "../repo";

/** Only this module's usable files, with stable short refs (F1, F2...) used for citations. */
export async function moduleSources(userId: string, projectId: string, moduleId: string): Promise<{ files: SourceFile[]; map: Record<string, SourceMapEntry>; corrections: (FileRec & { ref: string })[] }> {
  const mine = (await listFiles(userId, projectId)).filter((f) => f.moduleId === moduleId && isUsable(f));
  const map: Record<string, SourceMapEntry> = {};
  const files: SourceFile[] = await Promise.all(mine.map(async (f, i) => {
    const ref = `F${i + 1}`;
    map[ref] = { fileId: f.id, filename: f.filename, kind: f.kind, year: f.year };
    return { id: f.id, ref, filename: f.filename, kind: f.kind, year: f.year, series: f.series, pages: (await filePages(userId, f.id)).filter((p) => p.quality > 0).map((p) => ({ pageNo: p.pageNo, text: p.text })) };
  }));
  return { files, map, corrections: mine.map((f, i) => ({ ...f, ref: `F${i + 1}` })).filter((f) => f.kind === "correction") };
}

/** Stage 1, one module at a time. Modules never share evidence. */
export async function analyzeJob(ctx: JobCtx) {
  const { userId, projectId } = ctx.job;
  const modules = await listModules(userId, projectId);
  const provider = await getProvider(userId);
  let done = 0;
  for (const m of modules) {
    await ctx.checkpoint();
    await ctx.stage(`Analysing ${m.name}`);
    await ctx.steps(done++, modules.length);
    const { files } = await moduleSources(userId, projectId, m.id);
    if (!files.length) {
      await ctx.log(`${m.name}: no readable files assigned to this module; skipped.`, "warn");
      continue;
    }
    let result = analyzeModule(files);
    await ctx.log(`${m.name}: read ${result.denominators.assessmentFiles} assessment file(s), ${result.denominators.questions} question(s), ${result.chapters.length} chapter(s).`);

    // Optional refinement: a model may relabel questions, but counts are always recomputed by us
    // and labels that point at non-existent chapters or questions are dropped.
    if (provider?.realAI && result.questions.length) {
      const overrides: Record<string, QuestionOverride> = {};
      const known = new Set(result.questions.map((q) => q.id));
      try {
        for (let i = 0; i < result.questions.length; i += 25) {
          await ctx.checkpoint();
          const batch = result.questions.slice(i, i + 25);
          const out = await generateStructured({ provider, userId, projectId, jobId: ctx.job.id, signal: ctx.signal }, classifyPrompt(result.chapters, batch));
          for (const it of out.items) if (known.has(it.id)) overrides[it.id] = { topicKey: it.topicKey, format: it.format, difficulty: it.difficulty };
        }
        result = analyzeModule(files, overrides, "model-assisted");
        await ctx.log(`${m.name}: question labels refined by ${provider.label}; all counts recomputed.`);
      } catch (e) {
        if (e instanceof ProviderError && e.kind === "cancelled") throw e;
        await ctx.log(`${m.name}: model refinement unavailable (${e instanceof Error ? e.message : "error"}); keeping the rule-based analysis.`, "warn");
      }
    }
    await saveAnalysis(userId, projectId, m.id, result);
  }
  await ctx.steps(modules.length, modules.length);
}
