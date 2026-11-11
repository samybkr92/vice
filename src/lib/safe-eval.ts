/**
 * Tiny arithmetic evaluator used to check numeric claims in generated solutions.
 * It parses numbers, + - * / ^ %, parentheses and a fixed list of functions. It does not use
 * eval/Function and cannot reach any JavaScript value, so model-supplied expressions are safe.
 */
const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, pow: Math.pow,
  fact: (n) => { if (n < 0 || n > 170 || !Number.isInteger(n)) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; },
  comb: (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return Math.round(r); },
  gcd: (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; },
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export class EvalError extends Error {}

export function safeEval(src: string): number {
  if (src.length > 200) throw new EvalError("expression too long");
  const tokens = src.match(/\d+\.?\d*(?:e[+-]?\d+)?|[a-z_][a-z0-9_]*|[-+*/^%(),]/gi) ?? [];
  if (tokens.join("") !== src.replace(/\s+/g, "")) throw new EvalError("unsupported characters");
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const expect = (t: string) => { if (next() !== t) throw new EvalError(`expected ${t}`); };

  function primary(): number {
    const t = next();
    if (t === undefined) throw new EvalError("unexpected end");
    if (t === "(") { const v = expr(); expect(")"); return v; }
    if (t === "-") return -unary();
    if (t === "+") return unary();
    if (/^\d/.test(t)) return parseFloat(t);
    const name = t.toLowerCase();
    if (peek() === "(") {
      const fn = FUNCS[name];
      if (!fn) throw new EvalError(`unknown function ${name}`);
      next();
      const args: number[] = [];
      if (peek() !== ")") { args.push(expr()); while (peek() === ",") { next(); args.push(expr()); } }
      expect(")");
      return fn(...args);
    }
    if (name in CONSTS) return CONSTS[name];
    throw new EvalError(`unknown identifier ${name}`);
  }
  function unary(): number { return power(); }
  function power(): number { const base = primary(); if (peek() === "^") { next(); return Math.pow(base, unary()); } return base; }
  function term(): number {
    let v = unary();
    for (;;) {
      const t = peek();
      if (t === "*") { next(); v *= unary(); }
      else if (t === "/") { next(); v /= unary(); }
      else if (t === "%") { next(); v %= unary(); }
      else return v;
    }
  }
  function expr(): number {
    let v = term();
    for (;;) {
      const t = peek();
      if (t === "+") { next(); v += term(); }
      else if (t === "-") { next(); v -= term(); }
      else return v;
    }
  }
  const v = expr();
  if (i !== tokens.length) throw new EvalError("trailing input");
  if (!Number.isFinite(v)) throw new EvalError("not finite");
  return v;
}

export function checkClaim(expr: string, expected: number): "verified" | "failed" | "unverified" {
  try {
    const v = safeEval(expr);
    const tol = Math.max(1e-6, Math.abs(expected) * 1e-4);
    return Math.abs(v - expected) <= tol ? "verified" : "failed";
  } catch {
    return "unverified";
  }
}
