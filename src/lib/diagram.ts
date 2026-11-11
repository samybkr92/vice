/**
 * Diagram spec -> self-contained inline SVG.
 * Layout is done here by trusted code; labels are escaped. Colours come from CSS variables so
 * diagrams follow the reader theme and the print stylesheet.
 */
import type { Diagram } from "./ast";
import { esc } from "./escape";

const FONT = 'font-family="inherit"';

function wrap(label: string, max = 22): string[] {
  const words = label.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4).map((l) => (l.length > max + 6 ? l.slice(0, max + 5) + "…" : l));
}

function textLines(lines: string[], x: number, y: number, extra = ""): string {
  const start = y - ((lines.length - 1) * 16) / 2;
  return lines.map((l, i) => `<text x="${x}" y="${start + i * 16}" text-anchor="middle" dominant-baseline="middle" ${FONT} font-size="13" ${extra} fill="var(--d-ink)">${esc(l)}</text>`).join("");
}

function frame(uid: string, w: number, h: number, title: string, alt: string, body: string): string {
  const id = "dg-" + uid.replace(/[^A-Za-z0-9_-]/g, "") + "-" + hash(title + alt + w + h);
  return (
    `<svg class="diagram-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="${id}-t ${id}-d" xmlns="http://www.w3.org/2000/svg">` +
    `<title id="${id}-t">${esc(title)}</title><desc id="${id}-d">${esc(alt)}</desc>` +
    `<defs><marker id="${id}-a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="var(--d-line)"/></marker></defs>` +
    body.replaceAll("{{A}}", `url(#${id}-a)`) +
    `</svg>`
  );
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Longest-path layering; cycles are broken by ignoring back edges. */
function layers(ids: string[], edges: { from: string; to: string }[]): Map<string, number> {
  const depth = new Map<string, number>(ids.map((id) => [id, 0]));
  const order = new Map(ids.map((id, i) => [id, i]));
  const fwd = edges.filter((e) => order.has(e.from) && order.has(e.to) && order.get(e.from)! < order.get(e.to)!);
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const e of fwd) {
      const d = depth.get(e.from)! + 1;
      if (d > depth.get(e.to)!) {
        depth.set(e.to, d);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return depth;
}

function layered(uid: string, nodes: { id: string; label: string; shape?: string }[], edges: { from: string; to: string; label?: string }[], title: string, alt: string): string {
  const BW = 168;
  const BH = 58;
  const GX = 28;
  const GY = 46;
  const depth = layers(nodes.map((n) => n.id), edges);
  const rows: (typeof nodes)[] = [];
  for (const n of nodes) (rows[depth.get(n.id)!] ??= []).push(n);
  const maxCols = Math.max(...rows.map((r) => r?.length ?? 0));
  const W = Math.max(maxCols * (BW + GX) + GX, 260);
  const H = rows.length * (BH + GY) + GY;
  const pos = new Map<string, { x: number; y: number }>();
  rows.forEach((row, r) => {
    const rowW = row.length * BW + (row.length - 1) * GX;
    row.forEach((n, c) => pos.set(n.id, { x: (W - rowW) / 2 + c * (BW + GX) + BW / 2, y: GY / 2 + r * (BH + GY) + BH / 2 + 4 }));
  });
  let body = "";
  for (const e of edges) {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    if (!a || !b) continue;
    const down = b.y > a.y;
    const same = b.y === a.y;
    let d: string;
    let lx: number;
    let ly: number;
    if (same) {
      const dir = b.x > a.x ? 1 : -1;
      d = `M${a.x + (dir * BW) / 2} ${a.y}L${b.x - (dir * BW) / 2} ${b.y}`;
      lx = (a.x + b.x) / 2;
      ly = a.y - 8;
    } else if (down) {
      const y1 = a.y + BH / 2;
      const y2 = b.y - BH / 2;
      const my = (y1 + y2) / 2;
      d = `M${a.x} ${y1}C${a.x} ${my} ${b.x} ${my} ${b.x} ${y2}`;
      lx = (a.x + b.x) / 2;
      ly = my;
    } else {
      // back edge: loop around the right-hand side
      const rx = Math.max(a.x, b.x) + BW / 2 + 18;
      d = `M${a.x + BW / 2} ${a.y}C${rx} ${a.y} ${rx} ${b.y} ${b.x + BW / 2} ${b.y}`;
      lx = rx - 4;
      ly = (a.y + b.y) / 2;
    }
    body += `<path d="${d}" fill="none" stroke="var(--d-line)" stroke-width="1.5" marker-end="{{A}}"/>`;
    if (e.label) {
      const lab = e.label.length > 18 ? e.label.slice(0, 17) + "…" : e.label;
      const tw = lab.length * 7 + 10;
      body += `<rect x="${lx - tw / 2}" y="${ly - 10}" width="${tw}" height="20" rx="4" fill="var(--d-bg)"/><text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" ${FONT} font-size="12" fill="var(--d-muted)">${esc(lab)}</text>`;
    }
  }
  for (const n of nodes) {
    const p = pos.get(n.id)!;
    const x = p.x - BW / 2;
    const y = p.y - BH / 2;
    if (n.shape === "decision") {
      body += `<path d="M${p.x} ${y - 6}L${x + BW + 4} ${p.y}L${p.x} ${y + BH + 6}L${x - 4} ${p.y}z" fill="var(--d-accent-soft)" stroke="var(--d-accent)" stroke-width="1.5"/>`;
    } else {
      body += `<rect x="${x}" y="${y}" width="${BW}" height="${BH}" rx="${n.shape === "terminal" ? BH / 2 : 8}" fill="var(--d-fill)" stroke="var(--d-line)" stroke-width="1.5"/>`;
    }
    body += textLines(wrap(n.label, n.shape === "decision" ? 16 : 22), p.x, p.y);
  }
  return frame(uid, W + 24, H, title, alt, body);
}

function sequence(uid: string, d: Extract<Diagram, { kind: "sequence" }>): string {
  const COL = 170;
  const W = d.actors.length * COL + 20;
  const top = 50;
  const step = 44;
  const H = top + d.messages.length * step + 30;
  const x = (i: number) => 10 + COL / 2 + i * COL;
  let body = "";
  d.actors.forEach((a, i) => {
    body += `<rect x="${x(i) - 66}" y="8" width="132" height="32" rx="6" fill="var(--d-fill)" stroke="var(--d-line)" stroke-width="1.5"/>`;
    body += textLines(wrap(a, 16).slice(0, 1), x(i), 24, 'font-weight="600"');
    body += `<line x1="${x(i)}" y1="40" x2="${x(i)}" y2="${H - 10}" stroke="var(--d-line)" stroke-dasharray="4 4" stroke-width="1"/>`;
  });
  d.messages.forEach((m, k) => {
    const from = Math.min(m.from, d.actors.length - 1);
    const to = Math.min(m.to, d.actors.length - 1);
    const y = top + 26 + k * step;
    const lab = m.label.length > 30 ? m.label.slice(0, 29) + "…" : m.label;
    if (from === to) {
      body += `<path d="M${x(from)} ${y - 8}h28v16h-22" fill="none" stroke="var(--d-accent)" stroke-width="1.5" marker-end="{{A}}"/>`;
      body += `<text x="${x(from) + 36}" y="${y}" dominant-baseline="middle" ${FONT} font-size="12" fill="var(--d-ink)">${esc(lab)}</text>`;
    } else {
      const dir = to > from ? 1 : -1;
      body += `<line x1="${x(from)}" y1="${y}" x2="${x(to) - dir * 2}" y2="${y}" stroke="var(--d-accent)" stroke-width="1.5" marker-end="{{A}}"/>`;
      body += `<text x="${(x(from) + x(to)) / 2}" y="${y - 9}" text-anchor="middle" ${FONT} font-size="12" fill="var(--d-ink)">${esc(k + 1 + ". " + lab)}</text>`;
    }
  });
  return frame(uid, W, H, d.title, d.alt, body);
}

function bars(uid: string, d: Extract<Diagram, { kind: "bars" }>): string {
  const W = 620;
  const LW = 190;
  const row = 30;
  const H = d.bars.length * row + 16;
  const max = Math.max(...d.bars.map((b) => b.value), 1e-9);
  let body = "";
  d.bars.forEach((b, i) => {
    const y = 8 + i * row;
    const w = Math.max(2, ((W - LW - 90) * b.value) / max);
    const lab = b.label.length > 26 ? b.label.slice(0, 25) + "…" : b.label;
    body += `<text x="${LW - 10}" y="${y + 11}" text-anchor="end" dominant-baseline="middle" ${FONT} font-size="13" fill="var(--d-ink)">${esc(lab)}</text>`;
    body += `<rect x="${LW}" y="${y}" width="${w}" height="22" rx="3" fill="var(--d-accent)"/>`;
    const val = `${Number.isInteger(b.value) ? b.value : b.value.toFixed(1)}${d.unit ?? ""}${b.note ? " · " + b.note : ""}`;
    body += `<text x="${LW + w + 8}" y="${y + 11}" dominant-baseline="middle" ${FONT} font-size="12" fill="var(--d-muted)">${esc(val)}</text>`;
  });
  return frame(uid, W, H, d.title, d.alt, body);
}

/** `uid` must be unique within the document so <title>/<marker> ids never collide. */
export function renderDiagramSvg(d: Diagram, uid = "x"): string {
  switch (d.kind) {
    case "flow":
      return layered(uid, d.nodes, d.edges, d.title, d.alt);
    case "tree":
      return layered(
        uid,
        d.nodes.map((n) => ({ id: n.id, label: n.label })),
        d.nodes.filter((n) => n.parent).map((n) => ({ from: n.parent!, to: n.id })),
        d.title,
        d.alt,
      );
    case "sequence":
      return sequence(uid, d);
    case "bars":
      return bars(uid, d);
  }
}

/** Structural problems a model can introduce (dangling edges, duplicate ids). */
export function diagramIssues(d: Diagram): string[] {
  const issues: string[] = [];
  if (!d.alt.trim()) issues.push("missing text description");
  if (d.kind === "flow" || d.kind === "tree") {
    const ids = new Set<string>();
    for (const n of d.nodes) {
      if (ids.has(n.id)) issues.push(`duplicate node id ${n.id}`);
      ids.add(n.id);
    }
    if (d.kind === "flow") for (const e of d.edges) if (!ids.has(e.from) || !ids.has(e.to)) issues.push(`edge ${e.from}→${e.to} references a missing node`);
    if (d.kind === "tree") for (const n of d.nodes) if (n.parent && !ids.has(n.parent)) issues.push(`node ${n.id} has a missing parent`);
  }
  if (d.kind === "sequence") for (const m of d.messages) if (m.from >= d.actors.length || m.to >= d.actors.length) issues.push("message references a missing actor");
  return issues;
}
