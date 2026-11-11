import "server-only";
import { all, get, json, newId, now, run, tx } from "./db";
import { NotFound } from "./repo";

/**
 * In-process job runner backed by the database.
 * - Jobs and their events are persisted, so the processing centre survives reloads.
 * - Handlers are written as idempotent steps; a job interrupted by a restart is re-queued and
 *   picks up where it left off (`resumeInterrupted`).
 * - One job runs at a time per process. This needs a long-running Node server, not serverless.
 */
export type JobType = "ingest" | "analyze" | "generate";
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface Job {
  id: string;
  userId: string;
  projectId: string;
  type: JobType;
  payload: Record<string, unknown>;
  status: JobStatus;
  stage: string | null;
  stepsDone: number;
  stepsTotal: number | null;
  error: string | null;
  attempts: number;
  cancelRequested: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface JobEvent {
  id: number;
  at: string;
  level: "info" | "warn" | "error";
  stage: string | null;
  message: string;
}

type Row = Record<string, string | number | null>;
const toJob = (r: Row): Job => ({
  id: r.id as string, userId: r.user_id as string, projectId: r.project_id as string, type: r.type as JobType, payload: json(r.payload_json as string, {}),
  status: r.status as JobStatus, stage: r.stage as string | null, stepsDone: r.steps_done as number, stepsTotal: r.steps_total as number | null, error: r.error as string | null,
  attempts: r.attempts as number, cancelRequested: !!r.cancel_requested, createdAt: r.created_at as string, updatedAt: r.updated_at as string,
});

export class JobCancelled extends Error {}

export interface JobCtx {
  job: Job;
  signal: AbortSignal;
  /** Named pipeline stage. We never show a made-up percentage. */
  stage(name: string): void;
  steps(done: number, total: number): void;
  log(message: string, level?: JobEvent["level"]): void;
  /** Throws JobCancelled if the student cancelled. Call between steps. */
  checkpoint(): void;
}
type Handler = (ctx: JobCtx) => Promise<void>;

type G = { __sgJobs?: { running: boolean; controllers: Map<string, AbortController>; resumed: boolean; handlers: Map<JobType, Handler> | null } };
const state = ((globalThis as G).__sgJobs ??= { running: false, controllers: new Map(), resumed: false, handlers: null });

async function handlers(): Promise<Map<JobType, Handler>> {
  if (state.handlers) return state.handlers;
  const [{ ingestJob }, { analyzeJob }, { generateJob }] = await Promise.all([import("./pipeline/ingest"), import("./pipeline/analyze"), import("./pipeline/generate")]);
  return (state.handlers = new Map<JobType, Handler>([["ingest", ingestJob], ["analyze", analyzeJob], ["generate", generateJob]]));
}

export function enqueueJob(userId: string, projectId: string, type: JobType, payload: Record<string, unknown>, dedupeKey?: string): string {
  const id = tx(() => {
    if (dedupeKey) {
      const existing = get<{ id: string }>("SELECT id FROM jobs WHERE dedupe_key = ? AND user_id = ? AND status IN ('queued','running')", dedupeKey, userId);
      if (existing) return existing.id;
    }
    const jid = newId("job");
    run("INSERT INTO jobs (id, user_id, project_id, type, payload_json, dedupe_key, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)", jid, userId, projectId, type, JSON.stringify(payload), dedupeKey ?? null, "queued", now(), now());
    return jid;
  });
  kick();
  return id;
}

export function getJob(userId: string, jobId: string): Job {
  const r = get<Row>("SELECT * FROM jobs WHERE id = ? AND user_id = ?", jobId, userId);
  if (!r) throw new NotFound("job");
  return toJob(r);
}
export function listJobs(userId: string, projectId: string, limit = 12): Job[] {
  return all<Row>("SELECT * FROM jobs WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?", projectId, userId, limit).map(toJob);
}
export function jobEvents(userId: string, jobId: string, afterId = 0): JobEvent[] {
  getJob(userId, jobId);
  return all<JobEvent>("SELECT id, at, level, stage, message FROM job_events WHERE job_id = ? AND id > ? ORDER BY id LIMIT 300", jobId, afterId);
}

export function cancelJob(userId: string, jobId: string) {
  const job = getJob(userId, jobId);
  if (job.status === "queued") {
    run("UPDATE jobs SET status = 'cancelled', updated_at = ? WHERE id = ?", now(), jobId);
    event(jobId, "warn", null, "Cancelled before it started.");
  } else if (job.status === "running") {
    run("UPDATE jobs SET cancel_requested = 1, updated_at = ? WHERE id = ?", now(), jobId);
    state.controllers.get(jobId)?.abort();
    event(jobId, "warn", job.stage, "Cancellation requested. Finished steps are kept.");
  }
}
export function retryJob(userId: string, jobId: string) {
  const job = getJob(userId, jobId);
  if (job.status !== "failed" && job.status !== "cancelled") return;
  run("UPDATE jobs SET status = 'queued', error = NULL, cancel_requested = 0, updated_at = ? WHERE id = ?", now(), jobId);
  event(jobId, "info", null, "Queued again. Completed steps will be reused.");
  kick();
}

function event(jobId: string, level: JobEvent["level"], stage: string | null, message: string) {
  run("INSERT INTO job_events (job_id, at, level, stage, message) VALUES (?,?,?,?,?)", jobId, now(), level, stage, message.slice(0, 1000));
}

/** After a restart, anything still marked running was interrupted. */
export function resumeInterrupted() {
  if (state.resumed) return;
  state.resumed = true;
  const stuck = all<{ id: string }>("SELECT id FROM jobs WHERE status = 'running'");
  for (const j of stuck) {
    run("UPDATE jobs SET status = 'queued', updated_at = ? WHERE id = ?", now(), j.id);
    event(j.id, "warn", null, "The server restarted while this was running. Resuming from the last finished step.");
  }
  if (stuck.length || get("SELECT 1 FROM jobs WHERE status = 'queued' LIMIT 1")) kick();
}

export function kick() {
  if (state.running) return;
  state.running = true;
  void loop().finally(() => {
    state.running = false;
  });
}

/** Resolves when the queue is empty. Used by tests. */
export async function drain() {
  kick();
  while (state.running) await new Promise((r) => setTimeout(r, 15));
}

async function loop() {
  const map = await handlers();
  for (;;) {
    const row = get<Row>("SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at, rowid LIMIT 1");
    if (!row) return;
    const job = toJob(row);
    run("UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ? WHERE id = ?", now(), job.id);
    const controller = new AbortController();
    state.controllers.set(job.id, controller);
    let stageName: string | null = job.stage;
    const ctx: JobCtx = {
      job,
      signal: controller.signal,
      stage(name) {
        stageName = name;
        run("UPDATE jobs SET stage = ?, updated_at = ? WHERE id = ?", name, now(), job.id);
        event(job.id, "info", name, `Stage: ${name}`);
      },
      steps(done, total) {
        run("UPDATE jobs SET steps_done = ?, steps_total = ?, updated_at = ? WHERE id = ?", done, total, now(), job.id);
      },
      log(message, level = "info") {
        event(job.id, level, stageName, message);
      },
      checkpoint() {
        if (controller.signal.aborted || get<{ c: number }>("SELECT cancel_requested AS c FROM jobs WHERE id = ?", job.id)?.c) throw new JobCancelled();
      },
    };
    try {
      const handler = map.get(job.type);
      if (!handler) throw new Error(`Unknown job type ${job.type}`);
      await handler(ctx);
      run("UPDATE jobs SET status = 'succeeded', error = NULL, updated_at = ? WHERE id = ?", now(), job.id);
      event(job.id, "info", stageName, "Finished.");
    } catch (e) {
      const cancelled = e instanceof JobCancelled || controller.signal.aborted;
      const message = cancelled ? "Cancelled." : e instanceof Error ? e.message : "Unexpected error.";
      run("UPDATE jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?", cancelled ? "cancelled" : "failed", cancelled ? null : message.slice(0, 600), now(), job.id);
      event(job.id, cancelled ? "warn" : "error", stageName, cancelled ? "Cancelled. Finished steps are kept; retry to continue." : `Stopped: ${message}`);
      if (!cancelled) console.error(`[jobs] ${job.type} ${job.id} failed: ${message}`);
    } finally {
      state.controllers.delete(job.id);
    }
  }
}
