import "server-only";
import { getProvider } from "../ai/provider";
import { config } from "../config";
import { all, run } from "../db";
import { extract, type OcrFn } from "../extract";
import { classifyFile, findDuplicate, guessModule, textSignature } from "../inventory";
import type { JobCtx } from "../jobs";
import { getFile, listModules } from "../repo";
import { storage } from "../storage";
import { recordUsage } from "../ai/provider";

/** Stage 0: read each upload (a copy of the bytes; the stored original is never modified), classify, de-duplicate. */
export async function ingestJob(ctx: JobCtx) {
  const { userId, projectId } = ctx.job;
  const ids = (ctx.job.payload.fileIds as string[]) ?? [];
  const modules = await listModules(userId, projectId);
  await ctx.stage("Reading files");
  let done = 0;

  let ocr: OcrFn | undefined;
  if (config.ocrProvider === "model") {
    const provider = await getProvider(userId);
    if (provider?.transcribe) {
      ocr = async (bytes, mime) => {
        const r = await provider.transcribe!(bytes, mime, ctx.signal);
        await recordUsage({ provider, userId, projectId, jobId: ctx.job.id }, "ocr", r.inputTokens, r.outputTokens);
        return { pages: r.pages };
      };
    }
  }

  for (const id of ids) {
    await ctx.checkpoint();
    await ctx.steps(done++, ids.length);
    let file;
    try {
      file = await getFile(userId, id);
    } catch {
      continue; // deleted while queued
    }
    if (file.status === "ready" || file.status === "duplicate" || file.status === "unreadable") continue; // already processed (resume)
    await run("UPDATE files SET status = 'processing' WHERE id = ? AND user_id = ?", id, userId);
    try {
      const bytes = await storage().get(file.storageKey);
      const type = file.mime === "application/pdf" ? "pdf" : file.mime.startsWith("image/") ? "image" : file.mime.includes("wordprocessingml") ? "docx" : file.mime.includes("presentationml") ? "pptx" : "text";
      const ex = await extract(bytes, type, file.mime, ocr);
      await run("DELETE FROM file_pages WHERE file_id = ? AND user_id = ?", id, userId);
      for (const p of ex.pages) await run("INSERT INTO file_pages (file_id, user_id, page_no, text, quality) VALUES (?,?,?,?,?)", id, userId, p.pageNo, p.text, p.quality);

      if (ex.unreadableReason) {
        await run("UPDATE files SET status = 'unreadable', status_reason = ?, page_count = ?, readability = 0, flags_json = ?, excluded = 1 WHERE id = ? AND user_id = ?", ex.unreadableReason, ex.pageCount, JSON.stringify(ex.flags), id, userId);
        await ctx.log(`${file.filename}: ${ex.unreadableReason}`, "warn");
        continue;
      }
      const texts = ex.pages.map((p) => p.text);
      const full = texts.join("\n");
      const cls = classifyFile(file.filename, texts);
      const moduleId = file.moduleId ?? guessModule(file.filename, texts[0] ?? "", modules);
      const readable = ex.pages.filter((p) => p.quality > 0);
      const readability = readable.length / Math.max(1, ex.pages.length);
      const flags = [...ex.flags];
      if (full.trim().length < 120) flags.push("near-empty");
      if (!moduleId && modules.length > 1) flags.push("module-unassigned");
      if (cls.confidence < 0.6) flags.push("low-confidence-type");

      const sig = textSignature(full);
      const earlier = (await all<{ id: string; sha256: string; text_sig: string | null }>(
        "SELECT id, sha256, text_sig FROM files WHERE project_id = ? AND user_id = ? AND id != ? AND status IN ('ready') AND created_at <= ? ORDER BY created_at",
        projectId, userId, id, file.createdAt,
      )).map((o) => ({ id: o.id, sha256: o.sha256, sig: o.text_sig ? (JSON.parse(o.text_sig) as number[]) : [] }));
      const dup = findDuplicate({ id, sha256: file.sha256, sig }, earlier);
      let status = "ready";
      let reason: string | null = null;
      let excluded = 0;
      let duplicateOf: string | null = null;
      if (dup && dup.relation !== "similar") {
        status = "duplicate";
        duplicateOf = dup.otherId;
        excluded = 1;
        reason = dup.relation === "exact" ? "Identical to another file in this project." : `Same text as another file (${Math.round(dup.similarity * 100)}% match), probably a re-export or re-scan.`;
      } else if (dup) {
        flags.push(`similar:${dup.otherId}`);
        reason = `Overlaps ${Math.round(dup.similarity * 100)}% with another file but has different content, so both are kept.`;
      }
      if (flags.includes("near-empty") && status === "ready") reason = "Very little text was found in this file.";

      await run(
        `UPDATE files SET status = ?, status_reason = ?, kind = CASE WHEN kind_source = 'user' THEN kind ELSE ? END, kind_reason = ?, year = COALESCE(year, ?), series = COALESCE(series, ?),
           module_id = ?, page_count = ?, readability = ?, confidence = ?, text_sig = ?, duplicate_of = ?, excluded = ?, flags_json = ? WHERE id = ? AND user_id = ?`,
        status, reason, cls.kind, cls.reason, cls.year, cls.series, moduleId, ex.pageCount, Number(readability.toFixed(2)), cls.confidence, sig.length ? JSON.stringify(sig) : null, duplicateOf, excluded, JSON.stringify(flags), id, userId,
      );
      await ctx.log(`${file.filename}: ${cls.kind}${cls.year ? " " + cls.year : ""}, ${ex.pageCount} page(s)${status === "duplicate" ? " — duplicate, set aside" : ""}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "could not be processed";
      await run("UPDATE files SET status = 'error', status_reason = ? WHERE id = ? AND user_id = ?", msg.slice(0, 300), id, userId);
      await ctx.log(`${file.filename}: ${msg}`, "error");
    }
  }
  await ctx.steps(ids.length, ids.length);
}
