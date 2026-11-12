import "server-only";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";

/**
 * SQLite (node:sqlite) with forward-only migrations.
 * Every table that holds student data carries user_id, and every repository query filters on it.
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

  CREATE TABLE analysis_runs (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, engine TEXT NOT NULL, result_json TEXT NOT NULL, approved_at TEXT, created_at TEXT NOT NULL);
  CREATE INDEX analysis_module ON analysis_runs(module_id, created_at);

  CREATE TABLE guide_versions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL, analysis_id TEXT NOT NULL, version_no INTEGER NOT NULL, status TEXT NOT NULL, settings_json TEXT NOT NULL, provider_json TEXT NOT NULL,
    sources_json TEXT NOT NULL DEFAULT '{}', verification_json TEXT, created_at TEXT NOT NULL, completed_at TEXT);
  CREATE INDEX guides_module ON guide_versions(module_id, version_no);
  CREATE TABLE guide_sections (guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, user_id TEXT NOT NULL, key TEXT NOT NULL,
    position INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, notice TEXT, content_json TEXT NOT NULL, search_text TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(guide_version_id, key));

  CREATE TABLE jobs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, type TEXT NOT NULL,
    payload_json TEXT NOT NULL, dedupe_key TEXT, status TEXT NOT NULL, stage TEXT, steps_done INTEGER NOT NULL DEFAULT 0, steps_total INTEGER,
    error TEXT, attempts INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE INDEX jobs_project ON jobs(project_id, created_at);
  CREATE INDEX jobs_status ON jobs(status);
  CREATE TABLE job_events (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, at TEXT NOT NULL, level TEXT NOT NULL, stage TEXT, message TEXT NOT NULL);
  CREATE INDEX job_events_job ON job_events(job_id, id);

  CREATE TABLE progress (user_id TEXT NOT NULL, guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, data_json TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL,
    PRIMARY KEY(user_id, guide_version_id));
  CREATE TABLE attempts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE, section_key TEXT NOT NULL,
    timed INTEGER NOT NULL, started_at TEXT NOT NULL, finished_at TEXT, duration_s INTEGER, score REAL, max_score REAL, detail_json TEXT NOT NULL DEFAULT '{}');
  CREATE INDEX attempts_guide ON attempts(user_id, guide_version_id, started_at);

  CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, project_id TEXT NOT NULL, job_id TEXT, provider TEXT NOT NULL, model TEXT NOT NULL, task TEXT NOT NULL,
    input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, at TEXT NOT NULL);
  CREATE INDEX usage_project ON usage_ledger(project_id);
  CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, action TEXT NOT NULL, target TEXT, at TEXT NOT NULL, meta_json TEXT NOT NULL DEFAULT '{}');
  CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL);
  `,
  `
  CREATE TABLE user_ai_keys (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, provider TEXT NOT NULL, key_enc TEXT NOT NULL, key_hint TEXT NOT NULL,
    model TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(user_id, provider));
  ALTER TABLE users ADD COLUMN ai_active TEXT NOT NULL DEFAULT 'operator';
  `,
];

type Globals = { __sgDb?: { db: DatabaseSync; file: string } };
const g = globalThis as Globals;

export function db(): DatabaseSync {
  const file = path.join(config.dataDir, "studygrid.sqlite");
  if (g.__sgDb && g.__sgDb.file === file) return g.__sgDb.db;
  fs.mkdirSync(config.dataDir, { recursive: true });
  const d = new DatabaseSync(file);
  d.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  d.exec("CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const applied = (d.prepare("SELECT COUNT(*) AS n FROM _migrations").get() as { n: number }).n;
  for (let i = applied; i < MIGRATIONS.length; i++) {
    d.exec("BEGIN");
    try {
      d.exec(MIGRATIONS[i]);
      d.prepare("INSERT INTO _migrations (id, applied_at) VALUES (?, ?)").run(i + 1, now());
      d.exec("COMMIT");
    } catch (e) {
      d.exec("ROLLBACK");
      throw e;
    }
  }
  g.__sgDb = { db: d, file };
  return d;
}

export const now = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString("base64url")}`;

type P = string | number | null | bigint;
// node:sqlite returns null-prototype rows; copy them so they behave like ordinary objects everywhere.
export function all<T>(sql: string, ...params: P[]): T[] {
  return db().prepare(sql).all(...params).map((r) => ({ ...r })) as T[];
}
export function get<T>(sql: string, ...params: P[]): T | undefined {
  const r = db().prepare(sql).get(...params);
  return r ? ({ ...r } as T) : undefined;
}
export function run(sql: string, ...params: P[]) {
  return db().prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
export const json = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export function audit(userId: string | null, action: string, target?: string, meta: Record<string, unknown> = {}) {
  run("INSERT INTO audit (user_id, action, target, at, meta_json) VALUES (?,?,?,?,?)", userId, action, target ?? null, now(), JSON.stringify(meta));
}

/** Fixed-window limiter. Returns false when the caller is over the limit. */
export function rateLimit(key: string, limit: number, windowSeconds: number): boolean {
  const t = Math.floor(Date.now() / 1000);
  const start = t - (t % windowSeconds);
  return tx(() => {
    const row = get<{ window_start: number; count: number }>("SELECT window_start, count FROM rate_limits WHERE key = ?", key);
    if (!row || row.window_start !== start) {
      run("INSERT INTO rate_limits (key, window_start, count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1", key, start);
      return true;
    }
    if (row.count >= limit) return false;
    run("UPDATE rate_limits SET count = count + 1 WHERE key = ?", key);
    return true;
  });
}
