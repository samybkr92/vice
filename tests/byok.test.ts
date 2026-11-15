import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sg-byok-"));
process.env.AI_PROVIDER = "none";
delete process.env.SECRETS_KEY;

const { run, get, all, newId, now } = await import("@/server/db");
const { encryptSecret, decryptSecret } = await import("@/server/ai/secrets");
const keys = await import("@/server/ai/user-keys");
const provider = await import("@/server/ai/provider");
const compat = await import("@/server/ai/openai-compatible");
const repo = await import("@/server/repo");
const { AI_CATALOG, KEY_PATTERN, catalogEntry } = await import("@/lib/ai-catalog");

const user = async (email: string) => {
  const id = newId("usr");
  await run("INSERT INTO users (id, email, name, password_hash, created_at, onboarded) VALUES (?,?,?,?,?,1)", id, email, "T", "x", now());
  return id;
};
const KEY = "AIzaSyDUMMY-key_1234567890abcdEFGH";

describe("catalog", () => {
  it("every entry is well-formed, with fixed https base URLs (users cannot supply one)", () => {
    expect(new Set(AI_CATALOG.map((e) => e.id)).size).toBe(AI_CATALOG.length);
    expect(AI_CATALOG[0].id).toBe("anthropic"); // Claude first, same treatment as the rest
    for (const e of AI_CATALOG) {
      expect(e.keyUrl).toMatch(/^https:\/\//);
      if (e.kind === "openai") expect(e.baseUrl).toMatch(/^https:\/\/[a-z0-9.-]+(\/[\w.\-/]*)?$/);
      expect(e.maxOut).toBeGreaterThan(1000);
    }
    for (const id of ["gemini", "kimi", "groq", "openrouter", "mistral", "deepseek"]) expect(catalogEntry(id)).toBeTruthy();
    expect(KEY_PATTERN.test(KEY)).toBe(true);
    for (const bad of ["short", "has space in key 123456", "key\nwith-newline-12345", 'quote"d-key-12345678', "a".repeat(401)]) expect(KEY_PATTERN.test(bad)).toBe(false);
  });
});

describe("key storage", () => {
  it("encrypts at rest, binds to the row, and never returns plaintext", async () => {
    const u = await user("a@example.com");
    await keys.saveUserKey(u, "gemini", KEY, "gemini-2.5-flash", true);
    const raw = (await get<{ key_enc: string }>("SELECT key_enc FROM user_ai_keys WHERE user_id = ?", u))!.key_enc;
    expect(raw).not.toContain(KEY);
    expect(raw.startsWith("v1.")).toBe(true);
    expect(JSON.stringify(await all("SELECT * FROM user_ai_keys"))).not.toContain(KEY);
    expect(await keys.readUserKey(u, "gemini")).toEqual({ apiKey: KEY, model: "gemini-2.5-flash" });
    const settings = await keys.getUserAi(u);
    expect(settings).toMatchObject({ active: "gemini", keys: [{ provider: "gemini", hint: KEY.slice(-4), model: "gemini-2.5-flash" }] });
    expect(JSON.stringify(settings)).not.toContain(KEY);
    // a row copied to another user or provider cannot be decrypted
    const v = await user("b@example.com");
    await run("INSERT INTO user_ai_keys (user_id, provider, key_enc, key_hint, model, updated_at) VALUES (?,?,?,?,?,?)", v, "gemini", raw, "x", "m", now());
    expect(await keys.readUserKey(v, "gemini")).toBeNull();
    expect(() => decryptSecret(raw, `${u}:kimi`)).toThrow();
    expect(() => decryptSecret(raw.slice(0, -3) + "AAA", `${u}:gemini`)).toThrow();
    expect(encryptSecret("x", "a")).not.toBe(encryptSecret("x", "a")); // fresh IV every time
  });
  it("keys never appear in the account export or the audit log", async () => {
    const u = await user("c@example.com");
    await keys.saveUserKey(u, "kimi", KEY, "kimi-k2-0905-preview", true);
    expect(JSON.stringify(await repo.exportUserData(u))).not.toContain(KEY);
    expect(JSON.stringify(await all("SELECT * FROM audit"))).not.toContain(KEY);
  });
  it("validates input and refuses unknown providers / activating a provider without a key", async () => {
    const u = await user("d@example.com");
    await expect(keys.saveUserKey(u, "nope", KEY, "m", true)).rejects.toThrow(keys.KeyInputError);
    await expect(keys.saveUserKey(u, "gemini", "bad key", "m", true)).rejects.toThrow(/API key/);
    await expect(keys.saveUserKey(u, "gemini", KEY, "bad model!", true)).rejects.toThrow(/model name/);
    await expect(keys.saveUserKey(u, "openrouter", KEY, "", true)).rejects.toThrow(/Choose a model/);
    await expect(keys.setActiveAi(u, "groq")).rejects.toThrow(keys.KeyInputError);
    expect((await keys.getUserAi(u)).active).toBe("operator");
  });
  it("is isolated per user, removable, and deleted with the account", async () => {
    const a = await user("e@example.com");
    const b = await user("f@example.com");
    await keys.saveUserKey(a, "groq", KEY, "llama-3.3-70b-versatile", true);
    expect(await keys.readUserKey(b, "groq")).toBeNull();
    expect((await keys.getUserAi(b)).keys).toEqual([]);
    await keys.removeUserKey(a, "groq");
    expect(await keys.getUserAi(a)).toEqual({ active: "operator", keys: [] });
    await keys.saveUserKey(b, "mistral", KEY, "mistral-small-latest", true);
    await repo.deleteAccount(b);
    expect(await get("SELECT 1 FROM user_ai_keys WHERE user_id = ?", b)).toBeUndefined();
  });
  it("a master-key change makes stored keys unreadable instead of crashing", async () => {
    const u = await user("g@example.com");
    await keys.saveUserKey(u, "gemini", KEY, "gemini-2.5-flash", true);
    await run("UPDATE user_ai_keys SET key_enc = 'v1.AAAA.BBBB.CCCC' WHERE user_id = ?", u);
    expect(await keys.readUserKey(u, "gemini")).toBeNull();
  });
});

describe("provider resolution", () => {
  it("uses the student's own key when active, the instance default otherwise", async () => {
    const u = await user("h@example.com");
    expect(await provider.getProvider(u)).toBeNull(); // operator has none
    expect((await provider.providerStatusFor(u)).configured).toBe(false);
    await keys.saveUserKey(u, "gemini", KEY, "gemini-2.5-flash", true);
    const p = (await provider.getProvider(u))!;
    expect(p).toMatchObject({ id: "openai-compatible", vendor: "Google Gemini", model: "gemini-2.5-flash", byok: true, realAI: true });
    expect(p.label).toMatch(/your key/);
    const st = await provider.providerStatusFor(u);
    expect(st).toMatchObject({ configured: true, byok: true, priceIn: null });
    expect(st.note).toMatch(/your own Google Gemini key/);
    await keys.setActiveAi(u, "operator");
    expect(await provider.getProvider(u)).toBeNull();
    await keys.saveUserKey(u, "anthropic", "sk-ant-dummy-1234567890", "claude-sonnet-5-5", true);
    expect((await provider.getProvider(u))!).toMatchObject({ id: "anthropic", byok: true, model: "claude-sonnet-5-5" });
  });
  it("a student's own key is not held to the operator's token budget", async () => {
    const u = await user("i@example.com");
    const pid = await repo.createProject(u, { name: "P", scope: "single", modules: [{ name: "M", examDate: null }], academic: {} });
    await run("INSERT INTO usage_ledger (user_id, project_id, provider, model, task, input_tokens, output_tokens, at) VALUES (?,?,?,?,?,?,?,?)", u, pid, "x", "m", "t", 5_000_000, 5_000_000, now());
    process.env.PROJECT_TOKEN_BUDGET = "100";
    const gen = async () => ({ text: '{"ok":true}', inputTokens: 1, outputTokens: 1 });
    const req = { task: "t", system: "s", user: "u", schema: z.object({ ok: z.boolean() }) };
    const base = { id: "openai-compatible" as const, model: "m", label: "m", realAI: true, generate: gen };
    await expect(provider.generateStructured({ provider: { ...base, byok: false }, userId: u, projectId: pid }, req)).rejects.toMatchObject({ kind: "budget" });
    await expect(provider.generateStructured({ provider: { ...base, byok: true }, userId: u, projectId: pid }, req)).resolves.toEqual({ ok: true });
    process.env.PROJECT_TOKEN_BUDGET = "0";
  });
  it("paces calls so free-tier request limits are not tripped by bursts", async () => {
    const times: number[] = [];
    const p = provider.paced({ id: "openai-compatible", model: "m", label: "m", realAI: true, generate: async () => (times.push(Date.now()), { text: "{}", inputTokens: 1, outputTokens: 1 }) }, "pace-test", 60);
    const sig = new AbortController().signal;
    await Promise.all([1, 2, 3].map(() => p.generate({ task: "t", system: "", user: "", maxTokens: 10, signal: sig })));
    expect(times[1] - times[0]).toBeGreaterThanOrEqual(50);
    expect(times[2] - times[1]).toBeGreaterThanOrEqual(50);
    const ac = new AbortController();
    const waiting = p.generate({ task: "t", system: "", user: "", maxTokens: 10, signal: ac.signal });
    ac.abort();
    await expect(waiting).rejects.toMatchObject({ kind: "cancelled" });
  });
});

describe("OpenAI-compatible adapter against a mocked endpoint", () => {
  const mk = (responses: Response[], seen: { url: string; headers: Record<string, string>; body: any }[] = []) => {
    let i = 0;
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      seen.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
      return responses[Math.min(i++, responses.length - 1)];
    }) as unknown as typeof fetch;
    return { p: compat.openAiCompatibleProvider({ label: "L", vendor: "Gemini", baseUrl: "https://example.test/v1", apiKey: "sekret-key-12345", model: "m1", jsonMode: true, maxOut: 4000, byok: true, fetchImpl }), seen };
  };
  const ok = (content: string, extra: object = {}) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 7 }, ...extra }), { status: 200 });
  const req = { task: "t", system: "SYS", user: "USER", maxTokens: 48000, signal: new AbortController().signal };

  it("sends the key only as a bearer header, clamps output, and reports usage", async () => {
    const { p, seen } = mk([ok('{"a":1}')]);
    const r = await p.generate(req);
    expect(r).toEqual({ text: '{"a":1}', inputTokens: 11, outputTokens: 7 });
    expect(seen[0].url).toBe("https://example.test/v1/chat/completions");
    expect(seen[0].headers.authorization).toBe("Bearer sekret-key-12345");
    expect(JSON.stringify(seen[0].body)).not.toContain("sekret-key");
    expect(seen[0].body.max_tokens).toBe(4000);
    expect(seen[0].body.response_format).toEqual({ type: "json_object" });
    expect(seen[0].body.messages.map((m: any) => m.role)).toEqual(["system", "user"]);
  });
  it("retries once without response_format when the host rejects it", async () => {
    const { p, seen } = mk([new Response("bad", { status: 400 }), ok("{}")]);
    await p.generate(req);
    expect(seen).toHaveLength(2);
    expect(seen[1].body.response_format).toBeUndefined();
  });
  it("strips reasoning tags so JSON inside or around them is not confused", async () => {
    const { p } = mk([ok('<think>maybe {"x": 1} or {</think>\n{"ok":true}')]);
    expect(provider.extractJson((await p.generate(req)).text)).toEqual({ ok: true });
    expect(compat.stripReasoning("<thinking>a</thinking>b")).toBe("b");
  });
  it("maps provider errors to actionable messages and never echoes the key", async () => {
    for (const [status, kind, re] of [[401, "auth", /rejected the API key/], [404, "unavailable", /does not know the model/], [413, "truncated", /too large/], [429, "rate_limit", /rate-limiting/], [503, "unavailable", /error \(503\)/]] as const) {
      const { p } = mk([new Response("secret body sekret-key-12345", { status })]);
      const e = await p.generate(req).catch((x) => x);
      expect(e).toMatchObject({ kind });
      expect(e.message).toMatch(re);
      expect(e.message).not.toContain("sekret-key");
    }
    expect((await mk([new Response("", { status: 503 })]).p.generate(req).catch((x) => x)).retryable).toBe(true);
  });
  it("honours Retry-After on 429 and treats truncation as truncated", async () => {
    const { p } = mk([new Response("", { status: 429, headers: { "retry-after": "2" } })]);
    const e = await p.generate(req).catch((x) => x);
    expect(e.retryAfterMs).toBe(2000);
    expect(e.retryable).toBe(true);
    const t = mk([new Response(JSON.stringify({ choices: [{ message: { content: "{" }, finish_reason: "length" }] }), { status: 200 })]).p;
    await expect(t.generate(req)).rejects.toMatchObject({ kind: "truncated" });
  });
  it("the pipeline waits at least Retry-After before retrying", async () => {
    let n = 0;
    const t0 = Date.now();
    const u = await user("j@example.com");
    const pid = await repo.createProject(u, { name: "P", scope: "single", modules: [{ name: "M", examDate: null }], academic: {} });
    const flaky = { id: "openai-compatible" as const, model: "m", label: "m", realAI: true, byok: true, generate: async () => { if (n++ === 0) { const e = new provider.ProviderError("rate_limit", "slow", true); e.retryAfterMs = 120; throw e; } return { text: '{"ok":true}', inputTokens: 1, outputTokens: 1 }; } };
    await provider.generateStructured({ provider: flaky, userId: u, projectId: pid, backoffMs: 1 }, { task: "t", system: "s", user: "u", schema: z.object({ ok: z.boolean() }) });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(110);
  });
  it("lists models, dropping the models/ prefix some providers add", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ data: [{ id: "models/gemini-2.5-flash" }, { id: "b-model" }, { id: "b-model" }] }), { status: 200 }));
    expect(await compat.listCompatModels("https://example.test/v1", "k", new AbortController().signal)).toEqual(["b-model", "gemini-2.5-flash"]);
    spy.mockResolvedValue(new Response("", { status: 401 }));
    await expect(compat.listCompatModels("https://example.test/v1", "k", new AbortController().signal)).rejects.toMatchObject({ kind: "auth" });
    spy.mockRestore();
  });
});

describe("Vice AI (Vercel AI Gateway) and vision OCR", () => {
  it("authenticates with the deployment's OIDC token, sends scans inline as base64 and splits pages", async () => {
    const seen: { url: string; auth?: string; body: any }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: (init.headers as Record<string, string>).authorization, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify({ choices: [{ message: { content: "=== PAGE 1 ===\nExercice 1\n=== PAGE 2 ===\nExercice 2" }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 5 } }), { status: 200 });
    }) as unknown as typeof fetch;
    let token = "oidc-1";
    const p = compat.openAiCompatibleProvider({ id: "gateway", label: "Vice AI", baseUrl: "https://ai-gateway.vercel.sh/v1", apiKey: () => token, model: "google/gemini-2.5-flash", jsonMode: true, maxOut: 8000, vision: true, fetchImpl });
    const r = await p.transcribe!(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), "image/png", new AbortController().signal);
    expect(r.pages).toEqual(["Exercice 1", "Exercice 2"]);
    expect(seen[0].url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect(seen[0].auth).toBe("Bearer oidc-1");
    expect(seen[0].body.messages[1].content[0].image_url.url).toMatch(/^data:image\/png;base64,/);
    token = "oidc-2"; // tokens rotate: each call reads the current one
    await p.transcribe!(new TextEncoder().encode("%PDF-1.4"), "application/pdf", new AbortController().signal);
    expect(seen[1].auth).toBe("Bearer oidc-2");
    expect(seen[1].body.messages[1].content[0].file.file_data).toMatch(/^data:application\/pdf;base64,/);
    expect(compat.openAiCompatibleProvider({ label: "x", baseUrl: "https://x.test/v1", model: "m", jsonMode: false, maxOut: 10 }).transcribe).toBeUndefined();
  });

  it("is selected by AI_PROVIDER=gateway and reports an exhausted credit as a budget problem", async () => {
    process.env.AI_PROVIDER = "gateway";
    process.env.AI_GATEWAY_API_KEY = "gw-test";
    expect(provider.providerStatus()).toMatchObject({ id: "gateway", configured: true });
    const p = (await provider.getProvider())!;
    expect(p.id).toBe("gateway");
    expect(typeof p.transcribe).toBe("function");
    const out = compat.openAiCompatibleProvider({ label: "x", vendor: "Vice AI", baseUrl: "https://x.test/v1", model: "m", jsonMode: false, maxOut: 10, fetchImpl: (async () => new Response("{}", { status: 402 })) as unknown as typeof fetch });
    await expect(out.generate({ task: "t", system: "s", user: "u", maxTokens: 5, signal: new AbortController().signal })).rejects.toMatchObject({ kind: "budget" });
    process.env.AI_PROVIDER = "none";
    delete process.env.AI_GATEWAY_API_KEY;
  });
});

