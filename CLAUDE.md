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
  - `/` landing (scroll film), `/sample`, `(auth)/login|signup`, `/app` dashboard, `/app/projects/[id]/{,analysis,generate,guides,settings}`, `/app/settings/{guide,ai,account}`, `/app/guides/[id]` reader + practice.
  - `app/app/(shell)/` pages share the sidebar shell; `app/app/guides/` uses a slim topbar for reading.
- `src/components/` — `shared/` (brand, auth form, theme, `Rich` title markup, `Kubo` mascot), `app/` (shell, project steps), `reader/`, `settings/`, `marketing/` (static landing sections + fallback), `film/` (three.js scroll film: `scene.ts` world and timeline, `shots.ts` chapters/copy/camera, `kuboRig.ts` mascot animation, `collage.ts` canvas textures, `FilmExperience.tsx` UI). The film is progressive enhancement: `HeadScript` sets `html.js-film` only when WebGL2 works and motion is allowed; otherwise the static story renders. Append `?filmdebug` to expose `window.__film` for screenshots.
- Design: `docs/design-brief.md` (dark highlighter scrapbook). Styles: `app/globals.css` (structure) → `app/scrapbook.css` (look) ; landing in `components/marketing/landing.css`. Title markup: `[word]` = cut-out letters, `*phrase*` = highlighter swipe.
- 3D assets: `assets-src/*.blender.py` (run with a venv that has `pip install bpy`) → `public/film/{kubo,props}.glb`, baked `cork/wood/kraft.jpg`, and `public/kubo/*.webp` mood renders.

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
