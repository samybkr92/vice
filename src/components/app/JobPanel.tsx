"use client";

import { Kubo } from "@/components/shared/Kubo";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface JobView {
  id: string;
  type: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  stage: string | null;
  stepsDone: number;
  stepsTotal: number | null;
  error: string | null;
  attempts: number;
}
interface Ev {
  id: number;
  at: string;
  level: string;
  stage: string | null;
  message: string;
}

const TITLES: Record<string, string> = { ingest: "Reading uploaded files", analyze: "Analysing assessment evidence", generate: "Building the guide" };
const STATUS: Record<JobView["status"], [string, string]> = { queued: ["Queued", "pill-muted"], running: ["Running", "pill-accent"], succeeded: ["Done", "pill-ok"], failed: ["Stopped", "pill-bad"], cancelled: ["Cancelled", "pill-warn"] };

/** Live view of one background job: named stages, counted steps, event log, cancel / retry. */
export function JobPanel({ jobId, initial, label }: { jobId: string; initial: JobView; label?: string }) {
  const router = useRouter();
  const [job, setJob] = useState(initial);
  const [events, setEvents] = useState<Ev[]>([]);
  const [netError, setNetError] = useState(false);
  const after = useRef(0);
  const wasActive = useRef(initial.status === "queued" || initial.status === "running");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const r = await fetch(`/api/jobs/${jobId}?after=${after.current}`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const body = (await r.json()) as { job: JobView; events: Ev[] };
        if (stop) return;
        setNetError(false);
        setJob(body.job);
        if (body.events.length) {
          after.current = body.events[body.events.length - 1].id;
          setEvents((cur) => [...cur, ...body.events].slice(-200));
        }
        const active = body.job.status === "queued" || body.job.status === "running";
        if (active) {
          wasActive.current = true;
          timer = setTimeout(poll, 1200);
        } else if (wasActive.current) {
          wasActive.current = false;
          router.refresh();
        }
      } catch {
        if (stop) return;
        setNetError(true);
        timer = setTimeout(poll, 4000);
      }
    }
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [jobId, router, tick]);

  async function act(action: "cancel" | "retry") {
    await fetch(`/api/jobs/${jobId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
    wasActive.current = true;
    setTick((t) => t + 1);
  }

  const active = job.status === "queued" || job.status === "running";
  const stages = [...new Set(events.filter((e) => e.message.startsWith("Stage: ")).map((e) => e.stage!))];
  return (
    <section className="card" aria-label={label ?? TITLES[job.type]}>
      <div className="row spread">
        <h3 style={{ margin: 0 }}>{label ?? TITLES[job.type] ?? job.type}</h3>
        <span className={`pill ${STATUS[job.status][1]}`}>{STATUS[job.status][0]}</span>
      </div>
      <p className="small muted" role="status" aria-live="polite" style={{ margin: "0.4rem 0 0.8rem" }}>
        {job.status === "queued" && "Waiting for the worker."}
        {job.status === "running" && `${job.stage ?? "Starting"}${job.stepsTotal ? ` — step ${Math.min(job.stepsDone + 1, job.stepsTotal)} of ${job.stepsTotal}` : ""}. Long steps can take several minutes; time remaining is not estimated.`}
        {job.status === "succeeded" && <span className="job-done"><Kubo mood="cheer" size={64} /> Finished. Hoo-ray!</span>}
        {job.status === "cancelled" && "Cancelled. Finished steps are kept; retry continues from there."}
        {job.status === "failed" && `Stopped: ${job.error ?? "unknown error"}. Finished steps are kept; retry continues from there.`}
      </p>
      {stages.length > 0 && (
        <ol className="stagelist" aria-label="Pipeline stages">
          {stages.map((s) => (
            <li key={s}>
              <span className={`dot ${s === job.stage && active ? "on" : "done"}`} aria-hidden="true" />
              {s}
              <span className="sr-only">{s === job.stage && active ? " (in progress)" : " (done)"}</span>
            </li>
          ))}
        </ol>
      )}
      {netError && <p className="note note-warn small">Lost contact with the server. Retrying. The job keeps running.</p>}
      {events.length > 0 && (
        <details style={{ marginTop: "0.8rem" }} open={job.status === "failed"}>
          <summary className="small" style={{ cursor: "pointer", fontWeight: 600 }}>Activity log ({events.length})</summary>
          <ul className="log" style={{ marginTop: "0.5rem" }}>
            {events.filter((e) => !e.message.startsWith("Stage: ")).map((e) => (
              <li key={e.id} className={e.level}>
                {e.at.slice(11, 19)} {e.message}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="row" style={{ marginTop: "0.8rem" }}>
        {active && <button type="button" className="btn btn-sm" onClick={() => void act("cancel")}>Cancel</button>}
        {(job.status === "failed" || job.status === "cancelled") && <button type="button" className="btn btn-sm btn-primary" onClick={() => void act("retry")}>Retry from last finished step</button>}
      </div>
    </section>
  );
}
