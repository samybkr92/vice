import "server-only";
import { createHash } from "node:crypto";
import { config } from "./config";
import { all, newId, now, run } from "./db";
import { sniffType } from "./extract";
import { enqueueJob } from "./jobs";
import { getProject, listFiles, touchProject, userStorageUsed } from "./repo";
import { storage, storageKey } from "./storage";

export class UploadLimit extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Validate, store privately and queue one upload. Throws UploadRejected / UploadLimit / NotFound. */
export async function storeUpload(userId: string, projectId: string, name: string, bytes: Uint8Array): Promise<{ fileId: string; jobId: string; filename: string }> {
  await getProject(userId, projectId);
  if (bytes.byteLength === 0) throw new UploadLimit("This file is empty.", 400);
  if (bytes.byteLength > config.maxUploadBytes) throw new UploadLimit(`Files can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB.`, 413);
  if ((await listFiles(userId, projectId)).length >= config.maxFilesPerProject) throw new UploadLimit(`A project can hold up to ${config.maxFilesPerProject} files.`, 409);
  if ((await userStorageUsed(userId)) + bytes.byteLength > config.userQuotaBytes) throw new UploadLimit("Your storage quota is full. Delete files or projects you no longer need.", 413);
  const sniffed = sniffType(bytes); // by content; the browser's type and the extension are ignored
  const fileId = newId("fil");
  const key = storageKey(userId, projectId, fileId);
  await storage().put(key, bytes);
  // The display name is metadata only; it is never used as a path.
  const filename = (name || "upload").replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()!.slice(0, 180) || "upload";
  await run(
    "INSERT INTO files (id, project_id, user_id, filename, mime, size, sha256, storage_key, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    fileId, projectId, userId, filename, sniffed.mime, bytes.byteLength, createHash("sha256").update(bytes).digest("hex"), key, "pending", now(),
  );
  await touchProject(userId, projectId);
  const jobId = await enqueueJob(userId, projectId, "ingest", { fileIds: [fileId] });
  return { fileId, jobId, filename };
}

/** Requests on Vercel are capped at 4.5 MB, so bigger files arrive in parts and are assembled here. */
export const PART_BYTES = 3 * 1024 * 1024;
const UPLOAD_ID = /^upl_[A-Za-z0-9_-]{10,64}$/;

export async function storeUploadPart(
  userId: string, projectId: string,
  p: { uploadId: string; part: number; parts: number; name: string; bytes: Uint8Array },
): Promise<{ done: false; received: number } | { done: true; fileId: string; jobId: string; filename: string }> {
  await getProject(userId, projectId);
  if (!UPLOAD_ID.test(p.uploadId)) throw new UploadLimit("Invalid upload.", 400);
  const maxParts = Math.ceil(config.maxUploadBytes / PART_BYTES);
  if (!Number.isInteger(p.parts) || p.parts < 1 || p.parts > maxParts) throw new UploadLimit(`Files can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB.`, 413);
  if (!Number.isInteger(p.part) || p.part < 0 || p.part >= p.parts) throw new UploadLimit("Invalid upload part.", 400);
  if (p.bytes.byteLength === 0 || p.bytes.byteLength > PART_BYTES) throw new UploadLimit("Invalid upload part size.", 400);
  if (p.part === 0) await run("DELETE FROM upload_parts WHERE created_at < ?", new Date(Date.now() - 6 * 3600_000).toISOString()); // abandoned uploads
  // Parts are scratch data, not originals: a retried part simply replaces itself.
  await run(
    "INSERT INTO upload_parts (upload_id, user_id, project_id, part_no, data, created_at) VALUES (?,?,?,?,?,?) ON CONFLICT (upload_id, part_no) DO UPDATE SET data = EXCLUDED.data, created_at = EXCLUDED.created_at WHERE upload_parts.user_id = EXCLUDED.user_id",
    p.uploadId, userId, projectId, p.part, Buffer.from(p.bytes), now(),
  );
  if (p.part < p.parts - 1) return { done: false, received: p.part + 1 };
  const rows = await all<{ part_no: number; data: Buffer }>("SELECT part_no, data FROM upload_parts WHERE upload_id = ? AND user_id = ? AND project_id = ? ORDER BY part_no", p.uploadId, userId, projectId);
  if (rows.length !== p.parts || rows.some((r, i) => r.part_no !== i)) throw new UploadLimit("Some parts of this file did not arrive. Upload it again.", 409);
  const total = rows.reduce((n, r) => n + r.data.byteLength, 0);
  if (total > config.maxUploadBytes) throw new UploadLimit(`Files can be up to ${Math.round(config.maxUploadBytes / 1048576)} MB.`, 413);
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const r of rows) { bytes.set(r.data, at); at += r.data.byteLength; }
  try {
    return { done: true, ...(await storeUpload(userId, projectId, p.name, bytes)) };
  } finally {
    await run("DELETE FROM upload_parts WHERE upload_id = ? AND user_id = ?", p.uploadId, userId);
  }
}
