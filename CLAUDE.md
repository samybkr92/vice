# Study Grid — contributor notes

Next.js 16 (App Router) + TypeScript. Postgres: `DATABASE_URL` (Neon) via `pg`, otherwise an embedded PGlite in `DATA_DIR` so local dev and tests need no services.

## Commands
- `npm run dev` — dev server (Node >= 22.13)
- `npm run check` — typecheck, unit/integration tests, production build
- `npm run e2e` — browser happy path against a production build (fixture provider, temp data dir)

## Layout
- `src/lib/` — pure, browser-safe: preference schema (`prefs.ts`), content AST (`ast.ts`), the only HTML producer (`render.ts`), diagrams, contrast, safe arithmetic.
- `src/server/` — `server-only`: db/repo (every query filters by `user_id`), auth, storage, extraction, inventory, analysis, job runner, `pipeline/{ingest,analyze,generate}`, `ai/` provider adapters.
- `src/app/` — routes; `api/` handlers go through `withUser` (auth + same-origin check + uniform 404).

## Invariants — do not break
1. Model output is JSON validated against `lib/ast.ts`; nothing from a model or upload becomes HTML except through `render.ts` (escapes everything).
2. Uploaded text only goes in the *user* turn inside `wrapSource(...)`; the system prompt (`SYSTEM_RULES`) never contains upload text.
3. Counts/shares/priorities are computed in `analysis.ts` from question records, never by a model. Model labels may only refine a question's format/chapter, and unknown chapter keys are dropped.
4. Every repo function takes `userId` and a foreign row throws `NotFound` (same as missing).
5. Originals are write-once (`wx`) and never modified; filenames are metadata, never paths.
6. Generated items carry `provenance.origin` (`generated`/`fixture`) and are never labelled as from the student's files.
7. A guide stores its settings snapshot; regenerate creates a new version.
8. User API keys (`ai/user-keys.ts`, `ai/secrets.ts`): encrypted with AES-GCM bound to `user:provider`; plaintext exists only inside `readUserKey` → provider construction. Never return, log, export or put a key in an error message. Base URLs for user keys come only from `lib/ai-catalog.ts` (users cannot supply URLs, so no SSRF). BYOK usage is not held to the operator's token budget.
9. All DB access is async (`server/db.ts`: `get/all/run/tx`, `?` placeholders). Anything read-modify-write across requests must be one atomic statement (compare-and-set on `revision`, upsert) because several serverless instances run at once. Background work goes through `jobs.ts` only: steps must be idempotent and call `ctx.checkpoint()` between steps (it is the cancel check, heartbeat and time-budget yield).
9. All DB access is async (`server/db.ts`: `get/all/run/tx`, `?` placeholders). Anything read-modify-write across requests must be one atomic statement (compare-and-set on `revision`, upsert) because several serverless instances run at once. Background work goes through `jobs.ts` only: steps must be idempotent and call `ctx.checkpoint()` between steps (it is the cancel check, heartbeat and time-budget yield).
