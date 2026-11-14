import { NextResponse } from "next/server";

/** Receives client-side film failures so they show up in the server logs. Public, tiny, write-only. */
export async function POST(req: Request) {
  try {
    const text = (await req.text()).slice(0, 2500);
    const b = JSON.parse(text) as Record<string, unknown>;
    const clean = (v: unknown, n: number) => String(v ?? "").replace(/[\r\n]+/g, " ").slice(0, n);
    console.error(`[client-film] stage=${clean(b.stage, 12)} msg=${clean(b.message, 400)} gpu=${clean(b.gpu, 120)} ua=${clean(b.ua, 300)} stack=${clean(b.stack, 900)}`);
  } catch { /* ignore malformed reports */ }
  return new NextResponse(null, { status: 204 });
}
