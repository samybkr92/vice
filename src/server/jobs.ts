import "server-only";
import { after } from "next/server";
import { all, get, json, newId, now, run } from "./db";
import { NotFound } from "./repo";
import { stashOidcToken } from "./ai/oidc";

/**
 * Background jobs backed by the database; safe with several server instances.
 * - A job is claimed atomically (UPDATE ... FOR UPDATE SKIP LOCKED), so two instances never run it twice.
 * - Handlers are idempotent, step-wise and save as they go; a job that is interrupted resumes from the last finished step.
 * - A running job that stops heart-beating (instance killed) is re-queued after STALE_MS.
 * - On Vercel each invocation has a time budget; when it is spent the job yields (back to queued) and the next
 *   poll from the browser continues it. `after()` keeps the function alive after the response while it works.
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
/** Thrown at a checkpoint when this invocation's time budget is spent. The job goes back to the queue. */
export class JobYield extends Error {}

export interface JobCtx {
  job: Job;
  signal: AbortSignal;
  /** Named pipeline stage. We never show a made-up percentage. */
  stage(name: string): Promise<void>;
  steps(done: number, total: number): Promise<void>;
  log(message: string, level?: JobEvent["level"]): Promise<void>;
  /** Throws JobCancelled / JobYield. Also the heartbeat. Call between steps. */
  checkpoint(): Promise<void>;
}
type Handler = (ctx: JobCtx) => Promise<void>;

const STALE_MS = 6 * 60 * 1000;
const budgetMs = () => (process.env.VERCEL ? Number(process.env.JOB_BUDGET_MS) || 230_000 : Infinity);

type G = { __sgJobs?: { running: boolean; current: Promise<void> | null; controllers: Map<string, AbortController>; resumed: boolean; handlers: Map<JobType, Handler> | null } };
const state = ((globalThis as G).__sgJobs ??= { running: false, current: null, controllers: new Map(), resumed: false, handlers: null });

async function handlers(): Promise<Map<JobType, Handler>> {
  if (state.handlers) return state.handlers;
  const [{ ingestJob }, { analyzeJob }, { generateJob }] = await Promise.all([import("./pipeline/ingest"), import("./pipeline/analyze"), import("./pipeline/generate")]);
  return (state.handlers = new Map<JobType, Handler>([["ingest", ingestJob], ["analyze", analyzeJob], ["generate", generateJob]]));
}

export async function enqueueJob(userId: string, projectId: string, type: JobType, payload: Record<string, unknown>, dedupeKey?: string): Promise<string> {
  const jid = newId("job");
  // The partial unique index on (user, dedupe_key) for queued/running jobs makes this race-free.
  const ins = await run(
    "INSERT INTO jobs (id, user_id, project_id, type, payload_json, dedupe_key, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
    jid, userId, projectId, type, JSON.stringify(payload), dedupeKey ?? null, "queued", now(), now(),
  );
  let id = jid;
  if (ins.changes === 0 && dedupeKey) {
    const existing = await get<{ id: string }>("SELECT id FROM jobs WHERE dedupe_key = ? AND user_id = ? AND status IN ('queued','running')", dedupeKey, userId);
    if (existing) id = existing.id;
  }
  kick();
  return id;
}

export async function getJob(userId: string, jobId: string): Promise<Job> {
  const r = await get<Row>("SELECT * FROM jobs WHERE id = ? AND user_id = ?", jobId, userId);
  if (!r) throw new NotFound("job");
  return toJob(r);
}
export async function listJobs(userId: string, projectId: string, limit = 12): Promise<Job[]> {
  return (await all<Row>("SELECT * FROM jobs WHERE project_id = ? AND user_id = ? ORDER BY seq DESC LIMIT ?", projectId, userId, limit)).map(toJob);
}
export async function jobEvents(userId: string, jobId: string, afterId = 0): Promise<JobEvent[]> {
  await getJob(userId, jobId);
  return all<JobEvent>("SELECT id, at, level, stage, message FROM job_events WHERE job_id = ? AND id > ? ORDER BY id LIMIT 300", jobId, afterId);
}

/** Whether a poll should (re)start the worker: waiting, or "running" on an instance that has gone quiet. */
export const jobNeedsKick = (j: Job) => j.status === "queued" || (j.status === "running" && Date.now() - Date.parse(j.updatedAt) > STALE_MS);

export async function cancelJob(userId: string, jobId: string) {
  const job = await getJob(userId, jobId);
  if (job.status === "queued") {
    await run("UPDATE jobs SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'queued'", now(), jobId);
    await event(jobId, "warn", null, "Cancelled before it started.");
  } else if (job.status === "running") {
    await run("UPDATE jobs SET cancel_requested = 1, updated_at = ? WHERE id = ?", now(), jobId);
    state.controllers.get(jobId)?.abort();
    await event(jobId, "warn", job.stage, "Cancellation requested. Finished steps are kept.");
  }
}
export async function retryJob(userId: string, jobId: string) {
  const job = await getJob(userId, jobId);
  if (job.status !== "failed" && job.status !== "cancelled") return;
  await run("UPDATE jobs SET status = 'queued', error = NULL, cancel_requested = 0, updated_at = ? WHERE id = ?", now(), jobId);
  await event(jobId, "info", null, "Queued again. Completed steps will be reused.");
  kick();
}

async function event(jobId: string, level: JobEvent["level"], stage: string | null, message: string) {
  await run("INSERT INTO job_events (job_id, at, level, stage, message) VALUES (?,?,?,?,?)", jobId, now(), level, stage, message.slice(0, 1000));
}

async function reclaimStale() {
  const cutoff = new Date(Date.now() - STALE_MS).toISOString();
  const stuck = await all<{ id: string }>("UPDATE jobs SET status = 'queued', updated_at = ? WHERE status = 'running' AND updated_at < ? RETURNING id", now(), cutoff);
  for (const j of stuck) await event(j.id, "warn", null, "The worker running this stopped responding. Resuming from the last finished step.");
}

/** After a restart of a single local process, anything still marked running was interrupted. */
export async function resumeInterrupted() {
  if (state.resumed) return;
  state.resumed = true;
  if (process.env.VERCEL) return reclaimStale(); // other instances may legitimately be running jobs
  const stuck = await all<{ id: string }>("UPDATE jobs SET status = 'queued', updated_at = ? WHERE status = 'running' RETURNING id", now());
  for (const j of stuck) await event(j.id, "warn", null, "The server restarted while this was running. Resuming from the last finished step.");
  if (stuck.length || (await get("SELECT 1 FROM jobs WHERE status = 'queued' LIMIT 1"))) kick();
}

export function kick() {
  stashOidcToken(); // the AI Gateway token of this request outlives it in after()
  if (state.running) return;
  state.running = true;
  const work = loop()
    .catch((e) => console.error("[jobs] worker stopped:", e instanceof Error ? e.message : e))
    .finally(() => {
      state.running = false;
      state.current = null;
    });
  state.current = work;
  try {
    after(work); // keep a serverless invocation alive until the work is done or yields
  } catch {
    /* outside a request (tests, boot): the promise runs on its own */
  }
}

/** Resolves when the queue is empty. Used by tests. */
export async function drain() {
  kick();
  while (state.running) await new Promise((r) => setTimeout(r, 15));
}

async function claim(): Promise<Job | null> {
  const r = await get<Row>(
    `UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = ?
     WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY seq LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`,
    now(),
  );
  return r ? toJob(r) : null;
}

async function loop() {
  const map = await handlers();
  const deadline = Date.now() + budgetMs();
  await reclaimStale();
  for (;;) {
    if (Date.now() > deadline) return; // another invocation continues
    const job = await claim();
    if (!job) return;
    const controller = new AbortController();
    state.controllers.set(job.id, controller);
    let stageName: string | null = job.stage;
    let lastBeat = Date.now();
    const ctx: JobCtx = {
      job,
      signal: controller.signal,
      async stage(name) {
        stageName = name;
        await run("UPDATE jobs SET stage = ?, updated_at = ? WHERE id = ?", name, now(), job.id);
        await event(job.id, "info", name, `Stage: ${name}`);
      },
      async steps(done, total) {
        await run("UPDATE jobs SET steps_done = ?, steps_total = ?, updated_at = ? WHERE id = ?", done, total, now(), job.id);
      },
      async log(message, level = "info") {
        await event(job.id, level, stageName, message);
      },
      async checkpoint() {
        const row = await get<{ c: number }>("SELECT cancel_requested AS c FROM jobs WHERE id = ?", job.id);
        if (controller.signal.aborted || row?.c) throw new JobCancelled();
        if (Date.now() > deadline) throw new JobYield();
        if (Date.now() - lastBeat > 15_000) {
          lastBeat = Date.now();
          await run("UPDATE jobs SET updated_at = ? WHERE id = ?", now(), job.id);
        }
      },
    };
    try {
      const handler = map.get(job.type);
      if (!handler) throw new Error(`Unknown job type ${job.type}`);
      await handler(ctx);
      await run("UPDATE jobs SET status = 'succeeded', error = NULL, updated_at = ? WHERE id = ?", now(), job.id);
      await event(job.id, "info", stageName, "Finished.");
    } catch (e) {
      if (e instanceof JobYield) {
        await run("UPDATE jobs SET status = 'queued', updated_at = ? WHERE id = ?", now(), job.id);
        await event(job.id, "info", stageName, "Pausing to stay inside the platform's time limit. This continues automatically while this page is open.");
        return;
      }
      const cancelled = e instanceof JobCancelled || controller.signal.aborted;
      const message = cancelled ? "Cancelled." : e instanceof Error ? e.message : "Unexpected error.";
      await run("UPDATE jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?", cancelled ? "cancelled" : "failed", cancelled ? null : message.slice(0, 600), now(), job.id);
      await event(job.id, cancelled ? "warn" : "error", stageName, cancelled ? "Cancelled. Finished steps are kept; retry to continue." : `Stopped: ${message}`);
      if (!cancelled) console.error(`[jobs] ${job.type} ${job.id} failed: ${message}`);
    } finally {
      state.controllers.delete(job.id);
    }
  }
}
