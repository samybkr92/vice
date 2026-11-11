/** HTML escaping for text and attribute contexts. Every string that reaches markup passes through here. */
export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only http(s) and in-page anchors are ever emitted as links. */
export function safeHref(url: string): string | null {
  const u = url.trim();
  if (/^#[\w\-:.]+$/.test(u)) return u;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
