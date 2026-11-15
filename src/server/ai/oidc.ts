import "server-only";

let stashedOidc: { token: string; at: number } | null = null;
/** Called from request handlers (job kick/poll): keeps the freshest OIDC token for work that continues in after(). */
export function stashOidcToken() {
  const t = requestOidc();
  if (t) stashedOidc = { token: t, at: Date.now() };
}
function requestOidc(): string | undefined {
  try {
    const ctx = (globalThis as unknown as Record<symbol, { get?: () => { headers?: Record<string, string> } } | undefined>)[Symbol.for("@vercel/request-context")]?.get?.();
    return ctx?.headers?.["x-vercel-oidc-token"];
  } catch {
    return undefined;
  }
}
export function currentOidcToken(): string | undefined {
  return requestOidc() ?? (stashedOidc && Date.now() - stashedOidc.at < 40 * 60_000 ? stashedOidc.token : undefined) ?? process.env.VERCEL_OIDC_TOKEN;
}
