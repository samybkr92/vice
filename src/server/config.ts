import "server-only";
import path from "node:path";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isFinite(n) ? n : d;
};

/** Read lazily so tests can point DATA_DIR / AI_PROVIDER somewhere else per run. */
export const config = {
  get dataDir() { return path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || ".data"); },
  get aiProvider() { return (process.env.AI_PROVIDER || "none") as "none" | "anthropic" | "openai-compatible" | "fixture"; },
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
  get ocrProvider() { return (process.env.OCR_PROVIDER || "none") as "none" | "model"; },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
