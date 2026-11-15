# Vice

Turns a student's own course files (lectures, TDs, TPs, interros, past exams, corrections) into an evidence-based study book and practice system. It reads **every** question of every supplied paper before writing anything, shows what is examined, and builds per-chapter teaching, drill banks, real papers with solutions, generated mock papers, tips and a study plan. Semester mode builds one book per module plus a master book.

## Run it
```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:3000
```
Requires Node >= 22.13. With no configuration, data lives in `DATA_DIR` (default `.data`) in an embedded Postgres (PGlite) plus private upload files.

## Model providers (`AI_PROVIDER`)
| value | what it is | cost |
|---|---|---|
| `none` (default) | No model. Intake, inventory, evidence analysis, priority matrix, real TDs/papers as extracted, source extracts, tips from evidence, study plan. | none |
| `anthropic` | Hosted Claude API (`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`). | billed to the operator |
| `openai-compatible` | Any `/v1/chat/completions` endpoint (Ollama, vLLM, LM Studio): `OPENAI_COMPAT_*`. | your hardware |
| `fixture` | Deterministic **test data, not AI**. Labelled as such everywhere. | none |

### Bring your own key
Students can add their own API key in **Settings → AI model**: Claude, Google Gemini, Kimi (Moonshot), Groq, OpenRouter, Mistral or DeepSeek, all treated the same by the pipeline (same checks, same "Generated" labels). Several have free tiers; the app shows each provider's tier note but cannot guarantee free access, model names or limits, which providers change. Each key is tested on save, encrypted at rest (AES-256-GCM, bound to the user and provider), never shown again, and used only for that student's jobs. Set `SECRETS_KEY` (`openssl rand -base64 32`) in production; otherwise a key file is generated in `DATA_DIR/secret.key`, which protects against a leaked database but not a leaked data directory. With a student's own key, their documents go to that provider under their own account terms (free tiers often allow training on inputs), so the UI warns before use. Calls are paced for free-tier request limits, honour `Retry-After`, and keep finished sections if a quota runs out. Free/small models have lower output caps (8–32k tokens) and return malformed structure more often; a failed section is marked failed, never guessed.

Nothing is advertised as free or private unless configured: the app shows the active provider, a token estimate before generation, a per-project token budget, rate limits, retries with backoff, timeouts and cancellation.

## What is real vs. not yet
**Implemented and tested:** accounts and sessions; private upload (content-sniffed, quota, limits); PDF/DOCX/PPTX/text extraction; content-based classification, year/series detection, exact + near duplicate detection, per-module coverage matrix with student corrections; exhaustive per-module analysis with editable chapters/priorities/question assignments (all numbers recomputed); typed versioned preferences (server-synced with conflict handling, guest local storage with migration on signup, per-project overrides, generation snapshots); guide generation as resumable jobs with a verification report; secure AST renderer, SVG diagrams, MathML; reader with search, bookmarks, notes, progress, focus mode, keyboard nav; timed/untimed practice with self-marking and history; standalone HTML export and semester master book; account export and deletion; cinematic landing page with reduced-motion/no-JS fallbacks.

**Needs credentials/config:** a model provider for any written content (chapters, solutions, drills, mocks, course-question answers, tips text, cram sheet). Without one these parts are marked "not produced"; nothing is faked.

**Not implemented (stated, not mocked):** OCR for scans (hook exists: `OCR_PROVIDER=model` with a vision-capable provider; otherwise scans are flagged unreadable with the reason), malware scanning, billing/payments, PDF/DOCX export (HTML prints to PDF), code execution (code in guides is reported as unrun), a hero video asset (the component supports one; the static composition ships), email, deployment configuration beyond a Node server.

## Limits worth knowing
- Jobs run inside the web process (claimed atomically in the database, so several instances are safe). On Vercel a worker lives only while a request is open (`after()`, up to 300 s on Hobby) and yields every ~230 s; the open page keeps polling, which restarts it. If everyone closes the tab mid-generation it resumes the next time anyone opens the page.
- Verification checks structure, citations, counts and simple arithmetic only. Proofs, derivations and code are not machine-checked, and the report says so.
- Heuristic classification and question segmentation are tuned for French/English papers with "Exercice N" / numbered questions; the student can correct everything before analysis.
- Self-marked practice scores are for tracking, not predictions.

## Deploying to Vercel + Neon
Set `DATABASE_URL` (Neon pooled string), `SECRETS_KEY`, `STORAGE=db`, `MAX_UPLOAD_MB=30`, `AI_REQUEST_TIMEOUT_MS=100000`, `DATA_DIR=/tmp/studygrid`, and `AI_PROVIDER` as above. Schema migrations run automatically on first request (guarded by an advisory lock). Vercel limits request bodies to 4.5 MB, so files over 3 MB are sent in 3 MB parts and reassembled server-side (`upload_parts`). `AI_PROVIDER=gateway` uses Vercel AI Gateway through the deployment's OIDC token (no key to manage; `AI_GATEWAY_MODEL`, default `google/gemini-2.5-flash`), with a per-student daily allowance (`USER_DAILY_TOKENS`); students can still add their own key. Scans and photos are transcribed by the active model when it reads images (`OCR_PROVIDER=auto`). Uploads are stored in Postgres (`file_blobs`), which is fine for a demo and not meant for large libraries (Neon free tier: 0.5 GB).
