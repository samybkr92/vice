import "server-only";
import path from "node:path";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : d;
};

/** Read lazily so tests can point DATA_DIR / AI_PROVIDER somewhere else per run. */
export const config = {
  get dataDir() { return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || ".data"); },
  get aiProvider() { return (process.env.AI_PROVIDER || "none") as "none" | "anthropic" | "openai-compatible" | "gateway" | "fixture"; },
  /** Vercel AI Gateway model used when AI_PROVIDER=gateway (OIDC on Vercel, or AI_GATEWAY_API_KEY). */
  get gatewayModel() { return process.env.AI_GATEWAY_MODEL || "google/gemini-2.5-flash"; },
  /** Daily tokens one student may spend on the shared (operator) model. 0 = unlimited. BYOK is never capped. */
  get userDailyTokens() { return num(process.env.USER_DAILY_TOKENS, 1_500_000); },
  get anthropicModel() { return process.env.ANTHROPIC_MODEL || "claude-opus-5-5"; },
  get openaiBaseUrl() { return (process.env.OPENAI_COMPAT_BASE_URL || "").replace(/\/+$/, ""); },
  get openaiModel() { return process.env.OPENAI_COMPAT_MODEL || ""; },
  get priceIn() { return process.env.AI_PRICE_INPUT_PER_MTOK ? Number(process.env.AI_PRICE_INPUT_PER_MTOK) : null; },
  get priceOut() { return process.env.AI_PRICE_OUTPUT_PER_MTOK ? Number(process.env.AI_PRICE_OUTPUT_PER_MTOK) : null; },
  get aiTimeoutMs() { return num(process.env.AI_REQUEST_TIMEOUT_MS, 600_000); },
  get aiMaxRetries() { return num(process.env.AI_MAX_RETRIES, 2); },
  get projectTokenBudget() { return num(process.env.PROJECT_TOKEN_BUDGET, 6_000_000); },
  get maxUploadBytes() { return num(process.env.MAX_UPLOAD_MB, 25) * 1024 * 1024; },
  get maxFilesPerProject() { return num(process.env.MAX_FILES_PER_PROJECT, 200); },
  get maxPagesPerFile() { return num(process.env.MAX_PAGES_PER_FILE, 400); },
  get userQuotaBytes() { return num(process.env.USER_STORAGE_QUOTA_MB, 500) * 1024 * 1024; },
  /** "auto": scanned pages and images are transcribed by the active model when it can read images. */
  get ocrProvider() { return (process.env.OCR_PROVIDER || "auto") as "none" | "model" | "auto"; },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
