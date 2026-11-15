import "server-only";
import type { z } from "zod";
import { config } from "../config";
import { catalogEntry } from "@/lib/ai-catalog";
import { get, now, rateLimit, run } from "../db";
import { getUserAi, readUserKey } from "./user-keys";

export type ProviderErrorKind = "rate_limit" | "timeout" | "auth" | "unavailable" | "malformed" | "truncated" | "refusal" | "budget" | "cancelled" | "not_configured";

export class ProviderError extends Error {
  /** From a Retry-After header, when the provider sent one. */
  retryAfterMs?: number;
  constructor(
    public kind: ProviderErrorKind,
    message: string,
    public retryable = false,
  ) {
    super(message);
  }
}

export interface GenerateRequest {
  task: string;
  system: string;
  user: string;
  maxTokens: number;
  signal: AbortSignal;
  /** Structured hints for the fixture provider. Real providers ignore this. */
  meta?: Record<string, unknown>;
}
export interface GenerateResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ModelProvider {
  id: "anthropic" | "openai-compatible" | "gateway" | "fixture";
  /** Who runs the model, for messages ("Google Gemini"). */
  vendor?: string;
  /** True when the student supplied the API key: usage is on their account, not the operator's. */
  byok?: boolean;
  model: string;
  /** Shown to students wherever generated content appears. */
  label: string;
  /** False for the fixture provider: its output is test data, not AI. */
  realAI: boolean;
  generate(req: GenerateRequest): Promise<GenerateResult>;
  /** Optional vision OCR. */
  transcribe?(bytes: Uint8Array, mime: string, signal: AbortSignal): Promise<{ pages: string[]; inputTokens: number; outputTokens: number }>;
}

export interface ProviderStatus {
  id: ModelProvider["id"] | "none";
  configured: boolean;
  label: string;
  model: string | null;
  /** Honest, operator-facing description of cost and availability. */
  note: string;
  priceIn: number | null;
  priceOut: number | null;
  /** The student's own key is in use. */
  byok?: boolean;
  vendor?: string;
}

export function providerStatus(): ProviderStatus {
  const base = { priceIn: config.priceIn, priceOut: config.priceOut };
  switch (config.aiProvider) {
    case "anthropic":
      return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN
        ? { id: "anthropic", configured: true, label: "Claude (hosted API)", model: config.anthropicModel, note: "Hosted model. Usage is billed to the operator of this Vice instance.", ...base }
        : { id: "anthropic", configured: false, label: "Claude (hosted API)", model: config.anthropicModel, note: "AI_PROVIDER=anthropic but no API key is set.", ...base };
    case "openai-compatible":
      return config.openaiBaseUrl && config.openaiModel
        ? { id: "openai-compatible", configured: true, label: "Self-hosted model", model: config.openaiModel, note: `OpenAI-compatible endpoint at ${safeHost(config.openaiBaseUrl)}. Quality depends on the model you run.`, ...base }
        : { id: "openai-compatible", configured: false, label: "Self-hosted model", model: null, note: "OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL must both be set.", ...base };
    case "gateway":
      return process.env.VERCEL || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN
        ? { id: "gateway", configured: true, label: "Vice AI", model: config.gatewayModel, note: "Included with Vice: a shared model with a daily allowance per student. Add your own free key in Settings → AI for unlimited use.", ...base }
        : { id: "gateway", configured: false, label: "Vice AI", model: config.gatewayModel, note: "AI_PROVIDER=gateway needs a Vercel deployment (OIDC) or AI_GATEWAY_API_KEY.", ...base };
    case "fixture":
      return { id: "fixture", configured: true, label: "Fixture provider (test data, not AI)", model: "fixture-1", note: "Deterministic placeholder content for automated tests. Do not use for real study.", priceIn: 0, priceOut: 0 };
    default:
      return { id: "none", configured: false, label: "No model configured", model: null, note: "Intake, inventory and evidence analysis work without a model. Teaching content, solutions, drills and mock papers need one.", ...base };
  }
}
const safeHost = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "configured endpoint";
  }
};

let override: ModelProvider | null | undefined;
/** Tests inject a provider here. */
export function setProviderForTests(p: ModelProvider | null | undefined) {
  override = p;
}

/** Status of what will actually run for this student: their own key if they chose one, else the instance default. */
export async function providerStatusFor(userId: string): Promise<ProviderStatus> {
  if (override !== undefined) return providerStatus();
  const ai = await getUserAi(userId);
  const entry = ai.active === "operator" ? undefined : catalogEntry(ai.active);
  const key = entry ? ai.keys.find((k) => k.provider === entry.id) : undefined;
  if (!entry || !key) return providerStatus();
  return {
    id: entry.kind === "anthropic" ? "anthropic" : "openai-compatible",
    configured: true,
    label: `${entry.label} (your key)`,
    model: key.model,
    vendor: entry.label,
    byok: true,
    note: `${entry.tierNote} Requests use your own ${entry.label} key, so usage and limits are on your account. ${entry.caveat}`,
    priceIn: null,
    priceOut: null,
  };
}

const lastCall = new Map<string, number>();
const waitFor = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), reject(new ProviderError("cancelled", "Cancelled."))), { once: true });
  });

/** Spaces calls so a free-tier request-per-minute limit is not tripped by our own bursts. */
export function paced(p: ModelProvider, key: string, minMs: number): ModelProvider {
  if (!minMs) return p;
  return {
    ...p,
    async generate(req) {
      const t = Date.now();
      const at = Math.max(t, (lastCall.get(key) ?? 0) + minMs);
      lastCall.set(key, at);
      if (at > t) await waitFor(at - t, req.signal);
      return p.generate(req);
    },
  };
}

/** Build a provider from a student's key. Exported for the "test this key" button. */
export async function buildUserProvider(providerId: string, apiKey: string, model: string, userId: string): Promise<ModelProvider> {
  const entry = catalogEntry(providerId);
  if (!entry) throw new ProviderError("not_configured", "Unknown provider.");
  const base =
    entry.kind === "anthropic"
      ? (await import("./anthropic")).anthropicProvider({ apiKey, model, byok: true })
      : (await import("./openai-compatible")).openAiCompatibleProvider({ label: `${entry.label} (${model}) · your key`, vendor: entry.label, baseUrl: entry.baseUrl!, apiKey, model, jsonMode: entry.jsonMode, maxOut: entry.maxOut, byok: true });
  return paced(base, `${userId}:${providerId}`, entry.minIntervalMs);
}

export async function getProvider(userId?: string): Promise<ModelProvider | null> {
  if (override !== undefined) return override;
  if (userId) {
    const ai = await getUserAi(userId);
    if (ai.active !== "operator") {
      const k = await readUserKey(userId, ai.active);
      if (k) return await buildUserProvider(ai.active, k.apiKey, k.model, userId);
      // The key could not be read (removed or master key changed): say so by falling back visibly, not silently.
    }
  }
  const st = providerStatus();
  if (!st.configured) return null;
  if (st.id === "anthropic") return (await import("./anthropic")).anthropicProvider();
  if (st.id === "openai-compatible") return (await import("./openai-compatible")).operatorCompatibleProvider();
  if (st.id === "gateway") return (await import("./openai-compatible")).gatewayProvider();
  if (st.id === "fixture") return (await import("./fixture")).fixtureProvider();
  return null;
}

export interface AiContext {
  provider: ModelProvider;
  userId: string;
  projectId: string;
  jobId?: string;
  signal?: AbortSignal;
  /** Overridable for tests. */
  backoffMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
}

export async function projectTokensUsed(projectId: string): Promise<number> {
  return (await get<{ n: number }>("SELECT COALESCE(SUM(input_tokens + output_tokens), 0)::float8 AS n FROM usage_ledger WHERE project_id = ?", projectId))!.n;
}

/** Tokens this student spent on the shared model in the last 24 hours (their own keys are not counted). */
export async function userTokensToday(userId: string): Promise<number> {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  return (await get<{ n: number }>("SELECT COALESCE(SUM(input_tokens + output_tokens), 0)::float8 AS n FROM usage_ledger WHERE user_id = ? AND at >= ? AND provider NOT LIKE 'byok:%'", userId, since))!.n;
}

export async function recordUsage(ctx: AiContext, task: string, inputTokens: number, outputTokens: number) {
  await run(
    "INSERT INTO usage_ledger (user_id, project_id, job_id, provider, model, task, input_tokens, output_tokens, at) VALUES (?,?,?,?,?,?,?,?,?)",
    ctx.userId, ctx.projectId, ctx.jobId ?? null, ctx.provider.byok ? `byok:${ctx.provider.id}` : ctx.provider.id, ctx.provider.model, task, inputTokens, outputTokens, now(),
  );
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new ProviderError("cancelled", "Cancelled."));
    });
  });

/** Pull the JSON value out of a model reply (tolerates code fences and stray prose around it). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidates = [text.trim(), fenced?.[1]?.trim()].filter((s): s is string => !!s);
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last > first) candidates.push(text.slice(first, last + 1));
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try next */
    }
  }
  throw new ProviderError("malformed", "The model did not return valid JSON.");
}

async function callOnce(ctx: AiContext, req: Omit<GenerateRequest, "signal">): Promise<GenerateResult> {
  const maxRetries = ctx.maxRetries ?? config.aiMaxRetries;
  const backoff = ctx.backoffMs ?? 1500;
  for (let attempt = 0; ; attempt++) {
    if (ctx.signal?.aborted) throw new ProviderError("cancelled", "Cancelled.");
    if (!ctx.provider.byok && config.projectTokenBudget > 0 && (await projectTokensUsed(ctx.projectId)) >= config.projectTokenBudget)
      throw new ProviderError("budget", "This project has used its model budget. Raise PROJECT_TOKEN_BUDGET or start a new project.");
    if (!ctx.provider.byok && ctx.provider.realAI && config.userDailyTokens > 0 && (await userTokensToday(ctx.userId)) >= config.userDailyTokens)
      throw new ProviderError("budget", "You have used today's included AI allowance. Finished sections are kept: come back tomorrow, or add your own free key in Settings → AI to continue now.");
    if (!(await rateLimit(`ai:${ctx.userId}`, 600, 3600))) throw new ProviderError("rate_limit", "Hourly model-call limit reached for this account. Try again later.");
    if (ctx.signal?.aborted) throw new ProviderError("cancelled", "Cancelled."); // the database lookups above are async
    const timeout = AbortSignal.timeout(ctx.timeoutMs ?? config.aiTimeoutMs);
    const signal = ctx.signal ? AbortSignal.any([ctx.signal, timeout]) : timeout;
    try {
      const res = await ctx.provider.generate({ ...req, signal });
      await recordUsage(ctx, req.task, res.inputTokens, res.outputTokens);
      return res;
    } catch (e) {
      let err: ProviderError;
      if (e instanceof ProviderError) err = e;
      else if (ctx.signal?.aborted) err = new ProviderError("cancelled", "Cancelled.");
      else if (timeout.aborted) err = new ProviderError("timeout", "The model took too long to respond.", true);
      else err = new ProviderError("unavailable", e instanceof Error ? e.message : "The model provider failed.", true);
      if (!err.retryable || attempt >= maxRetries) throw err;
      await sleep(Math.max(backoff * 2 ** attempt * (0.75 + Math.random() * 0.5), err.retryAfterMs ?? 0), ctx.signal);
    }
  }
}

/**
 * One validated structured generation. The reply must parse as JSON and satisfy `schema`;
 * otherwise the model gets exactly one chance to repair it, then the step fails as malformed.
 */
export async function generateStructured<T>(
  ctx: AiContext,
  req: { task: string; system: string; user: string; schema: z.ZodType<T>; maxTokens?: number; meta?: Record<string, unknown> },
): Promise<T> {
  const base = { task: req.task, system: req.system, maxTokens: req.maxTokens ?? 32000, meta: req.meta };
  let user = req.user;
  let lastProblem = "";
  for (let round = 0; round < 2; round++) {
    const res = await callOnce(ctx, { ...base, user });
    try {
      const parsed = req.schema.safeParse(extractJson(res.text));
      if (parsed.success) return parsed.data;
      lastProblem = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    } catch (e) {
      lastProblem = e instanceof Error ? e.message : "invalid JSON";
    }
    user = `${req.user}\n\nYour previous reply was rejected by the validator: ${lastProblem}\nReturn the corrected JSON object only.`;
  }
  throw new ProviderError("malformed", `The model returned content that does not match the required structure (${lastProblem.slice(0, 300)}).`);
}

export const estimateTokens = (chars: number) => Math.ceil(chars / 3.6);

export function estimateCost(inputTokens: number, outputTokens: number): number | null {
  const st = providerStatus();
  if (st.priceIn == null || st.priceOut == null) return null;
  return (inputTokens * st.priceIn + outputTokens * st.priceOut) / 1e6;
}
