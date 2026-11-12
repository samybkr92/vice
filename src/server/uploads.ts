import "server-only";
import { createHash } from "node:crypto";
import { config } from "./config";
import { newId, now, run } from "./db";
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
