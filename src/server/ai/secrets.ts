import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config";

/**
 * Encryption for user-supplied API keys (AES-256-GCM).
 * Master key: SECRETS_KEY (base64, 32 bytes) if set, else a random key generated once into
 * DATA_DIR/secret.key (mode 0600). The ciphertext is bound to "user:provider" so a stolen row
 * cannot be replayed under another account. Keys are never logged, returned to a browser, or exported.
 */
let cached: { dir: string; key: Buffer } | null = null;

function masterKey(): Buffer {
  const dir = config.dataDir;
  if (cached && cached.dir === dir) return cached.key;
  let key: Buffer;
  const env = process.env.SECRETS_KEY;
  if (env) {
    key = Buffer.from(env, "base64");
    if (key.length !== 32) throw new Error("SECRETS_KEY must be 32 bytes, base64-encoded (openssl rand -base64 32).");
  } else {
    const file = path.join(dir, "secret.key");
    fs.mkdirSync(dir, { recursive: true });
    try {
      key = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
    } catch {
      key = randomBytes(32);
      try {
        fs.writeFileSync(file, key.toString("base64"), { mode: 0o600, flag: "wx" });
      } catch {
        key = Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64"); // lost a race: use the winner's
      }
    }
    if (key.length !== 32) throw new Error("secret.key is corrupt.");
  }
  cached = { dir, key };
  return key;
}

export function encryptSecret(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", masterKey(), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSecret(blob: string, aad: string): string {
  const [v, iv, tag, ct] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Unreadable stored key.");
  const d = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}
