import "server-only";
import { config } from "../config";
import { ProviderError, estimateTokens, type GenerateRequest, type GenerateResult, type ModelProvider } from "./provider";

/**
 * Adapter for self-hosted / local models that expose POST {base}/chat/completions
 * (Ollama, vLLM, llama.cpp server, LM Studio). The base URL comes from operator config only;
 * it is never taken from user input, so this cannot be used for SSRF.
 */
export function openaiCompatibleProvider(): ModelProvider {
  const model = config.openaiModel;
  async function generate(req: GenerateRequest): Promise<GenerateResult> {
    let res: Response;
    try {
      res = await fetch(`${config.openaiBaseUrl}/chat/completions`, {
        method: "POST",
        signal: req.signal,
        headers: { "content-type": "application/json", ...(process.env.OPENAI_COMPAT_API_KEY ? { authorization: `Bearer ${process.env.OPENAI_COMPAT_API_KEY}` } : {}) },
        body: JSON.stringify({
          model,
          max_tokens: req.maxTokens,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
        }),
      });
    } catch (e) {
      if (req.signal.aborted) throw e;
      throw new ProviderError("unavailable", "Could not reach the self-hosted model endpoint.", true);
    }
    if (res.status === 401 || res.status === 403) throw new ProviderError("auth", "The self-hosted model endpoint rejected the credentials.");
    if (res.status === 429) throw new ProviderError("rate_limit", "The self-hosted model endpoint is rate-limiting requests.", true);
    if (!res.ok) throw new ProviderError("unavailable", `Self-hosted model endpoint error (${res.status}).`, res.status >= 500);
    const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
    const choice = body?.choices?.[0];
    const text = choice?.message?.content;
    if (typeof text !== "string") throw new ProviderError("malformed", "The self-hosted model endpoint returned an unexpected response.");
    if (choice?.finish_reason === "length") throw new ProviderError("truncated", "The model ran out of output space before finishing this section.");
    return {
      text,
      inputTokens: body?.usage?.prompt_tokens ?? estimateTokens(req.system.length + req.user.length),
      outputTokens: body?.usage?.completion_tokens ?? estimateTokens(text.length),
    };
  }
  return { id: "openai-compatible", model, label: `Self-hosted model (${model})`, realAI: true, generate };
}
