/**
 * Providers a student can connect with their own API key.
 * Pure data, shared by the settings UI and the server. Model ids and free-tier terms change often,
 * so every model is editable, the list can be loaded live from the provider, and nothing here
 * promises availability or price: it says what the provider offered when this was written.
 */
export type ProviderKind = "anthropic" | "openai";

export interface CatalogEntry {
  id: string;
  label: string;
  kind: ProviderKind;
  /** Fixed server-side. Users cannot supply a base URL, so a key cannot be pointed at an internal host. */
  baseUrl?: string;
  defaultModel: string;
  modelHint: string;
  keyUrl: string;
  tier: "paid" | "free-tier" | "varies";
  tierNote: string;
  /** Sends response_format: json_object. Retried without it if the provider rejects it. */
  jsonMode: boolean;
  /** Largest completion we will request from this provider. */
  maxOut: number;
  /** Minimum gap between calls, to stay inside typical free-tier request limits. */
  minIntervalMs: number;
  caveat: string;
}

export const AI_CATALOG: CatalogEntry[] = [
  {
    id: "anthropic",
    label: "Claude",
    kind: "anthropic",
    defaultModel: "claude-opus-5-5",
    modelHint: "e.g. claude-opus-5-5, claude-sonnet-5-5, claude-haiku-5-5",
    keyUrl: "https://console.anthropic.com/settings/keys",
    tier: "paid",
    tierNote: "Paid API. Usage is billed to your Anthropic account.",
    jsonMode: false,
    maxOut: 64000,
    minIntervalMs: 0,
    caveat: "Used for the whole pipeline with server-side refusal fallback when your account supports it.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    kind: "openai",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    modelHint: "Load the list to see what your key can use",
    keyUrl: "https://aistudio.google.com/apikey",
    tier: "free-tier",
    tierNote: "Has a free tier with request and token limits that Google sets and changes.",
    jsonMode: true,
    maxOut: 32000,
    minIntervalMs: 4500,
    caveat: "On free tiers, providers commonly reserve the right to use your prompts to improve their products. Read their terms before uploading course material you do not want shared.",
  },
  {
    id: "kimi",
    label: "Kimi (Moonshot AI)",
    kind: "openai",
    baseUrl: "https://api.moonshot.ai/v1",
    defaultModel: "kimi-k2-0905-preview",
    modelHint: "Load the list to see what your key can use",
    keyUrl: "https://platform.moonshot.ai/console/api-keys",
    tier: "varies",
    tierNote: "Free credits or limits vary by account and region and can change.",
    jsonMode: true,
    maxOut: 16000,
    minIntervalMs: 3000,
    caveat: "Your documents are sent to Moonshot AI's servers under their terms.",
  },
  {
    id: "groq",
    label: "Groq",
    kind: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    modelHint: "Load the list to see what your key can use",
    keyUrl: "https://console.groq.com/keys",
    tier: "free-tier",
    tierNote: "Has a free tier with small per-minute token limits.",
    jsonMode: true,
    maxOut: 8000,
    minIntervalMs: 3000,
    caveat: "Small token-per-minute limits mean long chapters can fail with a rate-limit error. Finished sections are kept; retry later.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    kind: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "",
    modelHint: "Models ending in :free have no per-token cost. Load the list and pick one.",
    keyUrl: "https://openrouter.ai/keys",
    tier: "varies",
    tierNote: "Some models are free (id ends in :free) with daily limits; others are paid.",
    jsonMode: false,
    maxOut: 8000,
    minIntervalMs: 3500,
    caveat: "OpenRouter routes to third-party hosts. Free models may be logged or used for training by whoever serves them.",
  },
  {
    id: "mistral",
    label: "Mistral",
    kind: "openai",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-small-latest",
    modelHint: "Load the list to see what your key can use",
    keyUrl: "https://console.mistral.ai/api-keys",
    tier: "free-tier",
    tierNote: "Has an experimental free plan with strict rate limits.",
    jsonMode: true,
    maxOut: 16000,
    minIntervalMs: 4000,
    caveat: "Free plans may allow the provider to use your inputs to improve their models.",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    modelHint: "e.g. deepseek-chat",
    keyUrl: "https://platform.deepseek.com/api_keys",
    tier: "paid",
    tierNote: "Low-cost paid API.",
    jsonMode: true,
    maxOut: 8000,
    minIntervalMs: 0,
    caveat: "Your documents are sent to DeepSeek's servers under their terms.",
  },
];

export const catalogEntry = (id: string) => AI_CATALOG.find((e) => e.id === id);

/** API keys are opaque tokens. Reject anything that could break a header or look like free text. */
export const KEY_PATTERN = /^[A-Za-z0-9_\-.~+/=]{8,400}$/;
export const MODEL_PATTERN = /^[A-Za-z0-9_.\-:/]{1,120}$/;
