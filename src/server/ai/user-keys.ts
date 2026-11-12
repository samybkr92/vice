import "server-only";
import { KEY_PATTERN, MODEL_PATTERN, catalogEntry } from "@/lib/ai-catalog";
import { all, audit, get, now, run, tx } from "../db";
import { decryptSecret, encryptSecret } from "./secrets";

export interface UserAiKey {
  provider: string;
  hint: string;
  model: string;
  updatedAt: string;
}
export interface UserAiSettings {
  /** "operator" = the instance's own provider; otherwise a catalog id the user has a key for. */
  active: string;
  keys: UserAiKey[];
}

export class KeyInputError extends Error {}

export async function getUserAi(userId: string): Promise<UserAiSettings> {
  const u = await get<{ ai_active: string }>("SELECT ai_active FROM users WHERE id = ?", userId);
  const keys = (await all<{ provider: string; key_hint: string; model: string; updated_at: string }>("SELECT provider, key_hint, model, updated_at FROM user_ai_keys WHERE user_id = ? ORDER BY provider", userId)).map((k) => ({
    provider: k.provider, hint: k.key_hint, model: k.model, updatedAt: k.updated_at,
  }));
  const active = u?.ai_active ?? "operator";
  return { active: active === "operator" || keys.some((k) => k.provider === active) ? active : "operator", keys };
}

export async function saveUserKey(userId: string, provider: string, apiKey: string, model: string, makeActive: boolean) {
  const entry = catalogEntry(provider);
  if (!entry) throw new KeyInputError("Unknown provider.");
  const key = apiKey.trim();
  if (!KEY_PATTERN.test(key)) throw new KeyInputError("That does not look like an API key. Paste only the key, with no spaces or quotes.");
  const m = (model.trim() || entry.defaultModel).trim();
  if (!m) throw new KeyInputError("Choose a model for this provider.");
  if (!MODEL_PATTERN.test(m)) throw new KeyInputError("That model name has characters that are not allowed.");
  await tx(async () => {
    await run(
      "INSERT INTO user_ai_keys (user_id, provider, key_enc, key_hint, model, updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id, provider) DO UPDATE SET key_enc = excluded.key_enc, key_hint = excluded.key_hint, model = excluded.model, updated_at = excluded.updated_at",
      userId, provider, encryptSecret(key, `${userId}:${provider}`), key.slice(-4), m, now(),
    );
    if (makeActive) await run("UPDATE users SET ai_active = ? WHERE id = ?", provider, userId);
  });
  await audit(userId, "ai-key.save", provider); // the key itself is never recorded
}

export async function updateUserModel(userId: string, provider: string, model: string) {
  if (!MODEL_PATTERN.test(model.trim())) throw new KeyInputError("That model name has characters that are not allowed.");
  await run("UPDATE user_ai_keys SET model = ?, updated_at = ? WHERE user_id = ? AND provider = ?", model.trim(), now(), userId, provider);
}

export async function removeUserKey(userId: string, provider: string) {
  await tx(async () => {
    await run("DELETE FROM user_ai_keys WHERE user_id = ? AND provider = ?", userId, provider);
    await run("UPDATE users SET ai_active = 'operator' WHERE id = ? AND ai_active = ?", userId, provider);
  });
  await audit(userId, "ai-key.remove", provider);
}

export async function setActiveAi(userId: string, choice: string) {
  if (choice !== "operator" && !(await get("SELECT 1 FROM user_ai_keys WHERE user_id = ? AND provider = ?", userId, choice))) throw new KeyInputError("Add a key for that provider first.");
  await run("UPDATE users SET ai_active = ? WHERE id = ?", choice, userId);
}

/** Server-side only. The plaintext key exists just long enough to build a client. */
export async function readUserKey(userId: string, provider: string): Promise<{ apiKey: string; model: string } | null> {
  const r = await get<{ key_enc: string; model: string }>("SELECT key_enc, model FROM user_ai_keys WHERE user_id = ? AND provider = ?", userId, provider);
  if (!r) return null;
  try {
    return { apiKey: decryptSecret(r.key_enc, `${userId}:${provider}`), model: r.model };
  } catch {
    return null; // wrong master key or tampered row: behave as if no key is stored
  }
}
