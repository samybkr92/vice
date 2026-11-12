import "server-only";
import { config } from "../config";
import { ProviderError, estimateTokens, type GenerateRequest, type GenerateResult, type ModelProvider } from "./provider";

export interface OpenAiCompatOptions {
  label: string;
  vendor?: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  jsonMode: boolean;
  maxOut: number;
  byok?: boolean;
  fetchImpl?: typeof fetch;
}

/** Reasoning models wrap their thinking in tags; it can contain braces that confuse JSON extraction. */
export const stripReasoning = (t: string) => t.replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "").trim();

function retryAfterMs(res: Response): number | undefined {
  const h = res.headers.get("retry-after");
  if (!h) return undefined;
  const secs = Number(h);
  if (Number.isFinite(secs)) return Math.min(120_000, Math.max(0, secs * 1000));
  const at = Date.parse(h);
  return Number.isFinite(at) ? Math.min(120_000, Math.max(0, at - Date.now())) : undefined;
}

/**
 * Any provider exposing POST {baseUrl}/chat/completions. The base URL comes from the fixed catalog
 * or operator config, never from a user, so this cannot be aimed at an internal address.
 */
export function openAiCompatibleProvider(o: OpenAiCompatOptions): ModelProvider {
  const doFetch = o.fetchImpl ?? fetch;
  async function post(req: GenerateRequest, withJsonMode: boolean): Promise<Response> {
    return doFetch(`${o.baseUrl}/chat/completions`, {
      method: "POST",
      signal: req.signal,
      headers: { "content-type": "application/json", ...(o.apiKey ? { authorization: `Bearer ${o.apiKey}` } : {}) },
      body: JSON.stringify({
        model: o.model,
        max_tokens: Math.min(req.maxTokens, o.maxOut),
        ...(withJsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
    });
  }
  async function generate(req: GenerateRequest): Promise<GenerateResult> {
    let res: Response;
    try {
      res = await post(req, o.jsonMode);
      // Some models/hosts reject response_format. Retry once without it rather than failing the section.
      if (o.jsonMode && res.status === 400) res = await post(req, false);
    } catch (e) {
      if (req.signal.aborted) throw e;
      throw new ProviderError("unavailable", `Could not reach ${o.vendor ?? "the model endpoint"}.`, true);
    }
    const who = o.vendor ?? "The model endpoint";
    if (res.status === 401 || res.status === 403) throw new ProviderError("auth", `${who} rejected the API key. Check it is correct, active and allowed to use this model.`);
    if (res.status === 404) throw new ProviderError("unavailable", `${who} does not know the model "${o.model}". Pick another model in Settings.`);
    if (res.status === 413) throw new ProviderError("truncated", `${who} says the request is too large for this model or plan. Try a model with a larger context.`);
    if (res.status === 429) {
      const e = new ProviderError("rate_limit", `${who} is rate-limiting this key (free-tier limits are common). Finished sections are kept; retry later.`, true);
      e.retryAfterMs = retryAfterMs(res);
      throw e;
    }
    if (!res.ok) throw new ProviderError("unavailable", `${who} returned an error (${res.status}).`, res.status >= 500);
    const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
    const choice = body?.choices?.[0];
    if (typeof choice?.message?.content !== "string") throw new ProviderError("malformed", `${who} returned an unexpected response.`);
    if (choice.finish_reason === "length") throw new ProviderError("truncated", `The model ran out of output space (limit ${o.maxOut} tokens) before finishing this section.`);
    const text = stripReasoning(choice.message.content);
    return {
      text,
      inputTokens: body?.usage?.prompt_tokens ?? estimateTokens(req.system.length + req.user.length),
      outputTokens: body?.usage?.completion_tokens ?? estimateTokens(text.length),
    };
  }
  return { id: "openai-compatible", vendor: o.vendor, model: o.model, label: o.label, realAI: true, byok: o.byok, generate };
}

/** The operator's own endpoint (Ollama, vLLM, ...), configured through environment variables. */
export function operatorCompatibleProvider(): ModelProvider {
  return openAiCompatibleProvider({ label: `Self-hosted model (${config.openaiModel})`, vendor: "The self-hosted endpoint", baseUrl: config.openaiBaseUrl, apiKey: process.env.OPENAI_COMPAT_API_KEY, model: config.openaiModel, jsonMode: true, maxOut: 32000 });
}

/** Model ids a key can use, for the settings picker. Returns [] on any failure; the caller reports it. */
export async function listCompatModels(baseUrl: string, apiKey: string, signal: AbortSignal): Promise<string[]> {
  const res = await fetch(`${baseUrl}/models`, { headers: { authorization: `Bearer ${apiKey}` }, signal });
  if (res.status === 401 || res.status === 403) throw new ProviderError("auth", "The provider rejected this key.");
  if (!res.ok) throw new ProviderError("unavailable", `The provider returned an error (${res.status}).`);
  const body = (await res.json().catch(() => null)) as { data?: { id?: string }[]; models?: { name?: string }[] } | null;
  const ids = (body?.data?.map((m) => m.id) ?? body?.models?.map((m) => m.name) ?? []).filter((x): x is string => typeof x === "string").map((x) => x.replace(/^models\//, ""));
  return [...new Set(ids)].sort().slice(0, 300);
}
