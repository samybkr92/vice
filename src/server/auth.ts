import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { config } from "./config";
import { audit, get, newId, now, rateLimit, run } from "./db";

export interface User {
  id: string;
  email: string;
  name: string;
  onboarded: boolean;
  profile: Record<string, string>;
}

const COOKIE = "sg_session";
const SESSION_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64");
  const actual = scryptSync(password.normalize("NFKC"), Buffer.from(salt, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}
const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");

export class AuthError extends Error {}

export async function createUser(email: string, name: string, password: string): Promise<string> {
  email = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new AuthError("Enter a valid email address.");
  if (password.length < 10) throw new AuthError("Use a password of at least 10 characters.");
  if (password.length > 200) throw new AuthError("That password is too long.");
  if ((await get("SELECT 1 FROM users WHERE email = ?", email))) throw new AuthError("An account with this email already exists. Sign in instead.");
  const id = newId("usr");
  await run("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?,?,?,?,?)", id, email, name.trim().slice(0, 80) || email.split("@")[0], hashPassword(password), now());
  await audit(id, "user.signup");
  return id;
}

export async function checkCredentials(email: string, password: string): Promise<string> {
  const row = await get<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = ?", email.trim().toLowerCase());
  // Hash even when the account is missing so timing does not reveal which emails exist.
  const ok = row ? verifyPassword(password, row.password_hash) : (hashPassword(password), false);
  if (!row || !ok) throw new AuthError("Email or password is incorrect.");
  return row.id;
}

export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)", tokenHash(token), userId, expires.toISOString(), now());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: config.isProd, path: "/", expires });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token_hash = ?", tokenHash(token));
  jar.delete(COOKIE);
}

export async function userFromToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const row = await get<{ id: string; email: string; name: string; onboarded: number; profile_json: string; expires_at: string }>(
    "SELECT u.id, u.email, u.name, u.onboarded, u.profile_json, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?",
    tokenHash(token),
  );
  if (!row || row.expires_at < now()) return null;
  let profile: Record<string, string> = {};
  try { profile = JSON.parse(row.profile_json); } catch { /* keep empty */ }
  return { id: row.id, email: row.email, name: row.name, onboarded: !!row.onboarded, profile };
}

export const currentUser = cache(async (): Promise<User | null> => await userFromToken((await cookies()).get(COOKIE)?.value));

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

/** For route handlers: same-origin check for state-changing requests (CSRF defence alongside SameSite cookies). */
export async function sameOrigin(req: Request): Promise<boolean> {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin" || req.headers.get("sec-fetch-site") === null;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try { return new URL(origin).host === host; } catch { return false; }
}

export async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

export async function limitAuth(kind: string) {
  if (!(await rateLimit(`auth:${kind}:${await clientKey()}`, 10, 300))) throw new AuthError("Too many attempts. Wait a few minutes and try again.");
}
