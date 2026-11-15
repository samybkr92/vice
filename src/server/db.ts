import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { config } from "./config";

/**
 * Postgres access.
 *  - DATABASE_URL set  -> `pg` pool (Neon, or any Postgres). Used on Vercel.
 *  - otherwise         -> embedded Postgres (PGlite) in DATA_DIR, so local dev and tests need no services.
 * Every table that holds student data carries user_id, and every repository query filters on it.
 * SQL is written with `?` placeholders; they are rewritten to $1.. here.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
    profile_json TEXT NOT NULL DEFAULT '{}', onboarded INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE INDEX sessions_user ON sessions(user_id);
  CREATE TABLE user_prefs (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, prefs_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL);

  CREATE TABLE projects (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
    scope TEXT NOT NULL CHECK(scope IN ('single','semester')), academic_json TEXT NOT NULL DEFAULT '{}', prefs_override_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE INDEX projects_user ON projects(user_id, updated_at);
  CREATE TABLE modules (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL,
    name TEXT NOT NULL, exam_date TEXT, position INTEGER NOT NULL, created_at TEXT NOT NULL);
  CREATE INDEX modules_project ON modules(project_id, position);

  CREATE TABLE files (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user_id TEXT NOT NULL,
    module_id TEXT REFERENCES modules(id) ON DELETE SET NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
    storage_key TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'other', kind_source TEXT NOT NULL DEFAULT 'auto', kind_reason TEXT,
    year TEXT, series TEXT, page_count INTEGER, readability REAL, confidence REAL,
    status TEXT NOT NULL DEFAULT 'pending', status_reason TEXT, duplicate_of TEXT, text_sig TEXT, excluded INTEGER NOT NULL DEFAULT 0,
    flags_json TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL);
  CREATE INDEX files_project ON files(project_id, user_id);
  CREATE INDEX files_sha ON files(project_id, sha256);
  CREATE TABLE file_pages (file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE, user_id TEXT NOT NULL, page_no INTEGER NOT NULL,
    text TEXT NOT NULL, quality REAL NOT NULL, PRIMARY KEY(file_id, page_no));
  CREATE TABLE file_blobs (key TEXT PRIMARY KEY, data BYTEA NOT NULL);

  CREATE TABLE analysis_runs (id TEXT PRIMARY KEY, seq BIGSERIAL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, engine TEXT NOT NULL, result_json TEXT NOT NULL, approved_at TEXT, created_at TEXT NOT NULL);
  CREATE INDEX analysis_module ON analysis_runs(module_id, seq);

  CREATE TABLE guide_versions (id TEXT PRIMARY KEY, seq BIGSERIAL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, analysis_id TEXT NOT NULL, version_no INTEGER NOT NULL, status TEXT NOT NULL, settings_json TEXT NOT NULL, provider_json TEXT NOT NULL,
    sources_json TEXT NOT NULL DEFAULT '{}', verification_json TEXT, created_at TEXT NOT NULL, completed_at TEXT);
  CREATE UNIQUE INDEX guides_module_version ON guide_versions(module_id, version_no);
  CREATE TABLE guide_sections (guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, user_id TEXT NOT NULL, key TEXT NOT NULL,
    position INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, notice TEXT, content_json TEXT NOT NULL, search_text TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(guide_version_id, key));

  CREATE TABLE jobs (id TEXT PRIMARY KEY, seq BIGSERIAL, user_id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, type TEXT NOT NULL,
    payload_json TEXT NOT NULL, dedupe_key TEXT, status TEXT NOT NULL, stage TEXT, steps_done INTEGER NOT NULL DEFAULT 0, steps_total INTEGER,
    error TEXT, attempts INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE INDEX jobs_project ON jobs(project_id, seq);
  CREATE INDEX jobs_status ON jobs(status, seq);
  CREATE UNIQUE INDEX jobs_dedupe ON jobs(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued','running');
  CREATE TABLE job_events (id BIGSERIAL PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, at TEXT NOT NULL, level TEXT NOT NULL, stage TEXT, message TEXT NOT NULL);
  CREATE INDEX job_events_job ON job_events(job_id, id);

  CREATE TABLE progress (user_id TEXT NOT NULL, guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, data_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY(user_id, guide_version_id));
  CREATE TABLE attempts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, section_key TEXT NOT NULL,
    timed INTEGER NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, duration_s INTEGER, score REAL, max_score REAL, detail_json TEXT NOT NULL DEFAULT '{}');
  CREATE INDEX attempts_guide ON attempts(user_id, guide_version_id, started_at);

  CREATE TABLE usage_ledger (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, project_id TEXT NOT NULL, job_id TEXT, provider TEXT NOT NULL, model TEXT NOT NULL, task TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, at TEXT NOT NULL);
  CREATE INDEX usage_project ON usage_ledger(project_id);
  CREATE TABLE audit (id BIGSERIAL PRIMARY KEY, user_id TEXT, action TEXT NOT NULL, target TEXT, at TEXT NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}');
  CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start BIGINT NOT NULL, count INTEGER NOT NULL);
  `,
  `
  CREATE TABLE user_ai_keys (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider TEXT NOT NULL, key_enc TEXT NOT NULL, key_hint TEXT NOT NULL,
    model TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(user_id, provider));
  ALTER TABLE users ADD COLUMN ai_active TEXT NOT NULL DEFAULT 'operator';
  `,
  `
  CREATE INDEX usage_user_at ON usage_ledger(user_id, at);
  CREATE TABLE upload_parts (upload_id TEXT NOT NULL, user_id TEXT NOT NULL, project_id TEXT NOT NULL, part_no INTEGER NOT NULL, data BYTEA NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(upload_id, part_no));
  CREATE INDEX upload_parts_created ON upload_parts(created_at);
  `,
];

interface Result {
  rows: Record<string, unknown>[];
  rowCount: number;
}
interface Exec {
  query(text: string, params: unknown[]): Promise<Result>;
  /** Multi-statement DDL (migrations). */
  script(text: string): Promise<void>;
}
interface Driver extends Exec {
  kind: "pg" | "pglite";
  transaction<T>(fn: (tx: Exec) => Promise<T>): Promise<T>;
}

type G = { __sgDriver?: { key: string; promise: Promise<Driver> } };
const g = globalThis as G;
const txStore = new AsyncLocalStorage<Exec>();

/** 64-bit ids and counts arrive as BigInt/strings depending on driver; everything we store fits a JS number. */
function normalise(r: { rows: Record<string, unknown>[]; affectedRows?: number; rowCount?: number | null }): Result {
  const rows = r.rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) out[k] = typeof v === "bigint" ? Number(v) : v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v) : v;
    return out;
  });
  return { rows, rowCount: r.rowCount ?? r.affectedRows ?? rows.length };
}

async function connect(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const pg = (await import("pg")).default;
    pg.types.setTypeParser(20, (v) => Number(v)); // int8
    pg.types.setTypeParser(1700, (v) => Number(v)); // numeric
    const pool = new pg.Pool({ connectionString: url, max: process.env.VERCEL ? 3 : 8, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
    pool.on("error", () => {}); // idle-client errors must not crash the process
    return {
      kind: "pg",
      query: (text, params) => pool.query(text, params as unknown[]).then(normalise),
      script: async (text) => void (await pool.query(text)),
      async transaction(fn) {
        const c = await pool.connect();
        try {
          await c.query("BEGIN");
          const r = await fn({ query: (t, p) => c.query(t, p as unknown[]).then(normalise), script: async (t) => void (await c.query(t)) });
          await c.query("COMMIT");
          return r;
        } catch (e) {
          await c.query("ROLLBACK").catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(config.dataDir, "pg");
  await (await import("node:fs/promises")).mkdir(config.dataDir, { recursive: true }); // PGlite creates `pg` but not its parents
  const db = await PGlite.create(dir);
  return {
    kind: "pglite",
    query: (text, params) => db.query(text, params as unknown[]).then((r) => normalise(r as never)),
    script: async (text) => void (await db.exec(text)),
    transaction: (fn) => db.transaction((t) => fn({ query: (text, params) => t.query(text, params as unknown[]).then((r) => normalise(r as never)), script: async (text) => void (await t.exec(text)) })),
  };
}

async function migrate(d: Driver) {
  await d.transaction(async (tx) => {
    if (d.kind === "pg") await tx.query("SELECT pg_advisory_xact_lock(727001)", []); // one migrator at a time across instances
    await tx.query("CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)", []);
    const applied = Number((await tx.query("SELECT COUNT(*)::int AS n FROM _migrations", [])).rows[0].n);
    for (let i = applied; i < MIGRATIONS.length; i++) {
      await tx.script(MIGRATIONS[i]);
      await tx.query("INSERT INTO _migrations (id, applied_at) VALUES ($1, $2)", [i + 1, new Date().toISOString()]);
    }
  });
}

function driver(): Promise<Driver> {
  const key = process.env.DATABASE_URL ?? `pglite:${config.dataDir}`;
  if (g.__sgDriver?.key === key) return g.__sgDriver.promise;
  const promise = connect().then(async (d) => (await migrate(d), d));
  promise.catch(() => {
    if (g.__sgDriver?.promise === promise) g.__sgDriver = undefined; // let the next request retry
  });
  g.__sgDriver = { key, promise };
  return promise;
}

const toPg = (sql: string) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

export const now = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

type P = string | number | null | bigint | Buffer | Uint8Array | boolean;
async function exec(sql: string, params: P[]): Promise<Result> {
  const e = txStore.getStore() ?? (await driver());
  return e.query(toPg(sql), params);
}

export async function all<T>(sql: string, ...params: P[]): Promise<T[]> {
  return (await exec(sql, params)).rows as T[];
}
export async function get<T>(sql: string, ...params: P[]): Promise<T | undefined> {
  return (await exec(sql, params)).rows[0] as T | undefined;
}
/** Returns the number of rows changed (or returned, for INSERT/UPDATE ... RETURNING). */
export async function run(sql: string, ...params: P[]): Promise<{ changes: number }> {
  return { changes: (await exec(sql, params)).rowCount };
}
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn(); // already inside a transaction
  const d = await driver();
  return d.transaction((t) => txStore.run(t, fn));
}
export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export async function audit(userId: string | null, action: string, target?: string, meta: Record<string, unknown> = {}) {
  await run("INSERT INTO audit (user_id, action, target, at, meta_json) VALUES (?,?,?,?,?)", userId, action, target ?? null, now(), JSON.stringify(meta));
}

/** Fixed-window limiter as one atomic upsert, so concurrent instances cannot both pass. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const t = Math.floor(Date.now() / 1000);
  const start = t - (t % windowSeconds);
  const row = await get<{ count: number }>(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?,?,1)
     ON CONFLICT (key) DO UPDATE SET count = CASE WHEN rate_limits.window_start = EXCLUDED.window_start THEN rate_limits.count + 1 ELSE 1 END, window_start = EXCLUDED.window_start
     RETURNING count`,
    key, start,
  );
  return (row?.count ?? 1) <= limit;
}
