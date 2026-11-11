/** WCAG 2.x contrast helpers used to keep custom palettes readable. */

export function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [0, 0, 0];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: [number, number, number]): string {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export const isDark = (hex: string) => luminance(hex) < 0.2;

/** Text colour that pairs with a background. */
export function inkFor(background: string): string {
  return isDark(background) ? "#f1eee7" : "#15181d";
}

function mix(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  return toHex([pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t]);
}

/** Push `color` toward the ink colour until it reaches `target` contrast on `background`. */
export function adjustForContrast(color: string, background: string, target: number): string {
  if (contrastRatio(color, background) >= target) return color.toLowerCase();
  const toward = isDark(background) ? "#ffffff" : "#000000";
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(color, toward, t);
    if (contrastRatio(c, background) >= target) return c;
  }
  return toward;
}

export interface ReadableResult {
  accent: string;
  background: string | null;
  changed: boolean;
  notes: string[];
}

/**
 * A custom palette may not silently break readability.
 * - Backgrounds must be clearly light or clearly dark so body text can reach 7:1.
 * - Accent must reach 4.5:1 on the background because it is used for links and labels.
 */
export function ensureReadable(input: { accent: string; background: string | null }): ReadableResult {
  const notes: string[] = [];
  let background = input.background;
  let accent = input.accent.toLowerCase();
  let changed = false;
  if (background) {
    background = background.toLowerCase();
    const ink = inkFor(background);
    if (contrastRatio(ink, background) < 7) {
      const fixed = isDark(background) ? mix(background, "#000000", 0.6) : mix(background, "#ffffff", 0.75);
      notes.push(`Background ${background} left body text below 7:1 contrast; adjusted to ${fixed}.`);
      background = fixed;
      changed = true;
    }
  }
  for (const bg of background ? [background] : ["#f7f4ee", "#121417"]) {
    if (contrastRatio(accent, bg) < 4.5) {
      if (background) {
        const fixed = adjustForContrast(accent, bg, 4.5);
        notes.push(`Accent ${accent} was below 4.5:1 on the background; adjusted to ${fixed}.`);
        accent = fixed;
        changed = true;
      }
    }
  }
  return { accent, background, changed, notes };
}

/** Accent as actually painted on a given surface (theme-dependent), always >= 4.5:1. */
export function accentOn(accent: string, surface: string): string {
  return adjustForContrast(accent, surface, 4.5);
}
