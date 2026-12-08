export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** progress of t through [a, b], 0 when t is null */
export const seg = (t: number | null, a: number, b: number) => (t == null ? 0 : clamp((t - a) / (b - a)));
export const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const eout = (t: number) => 1 - Math.pow(1 - t, 3);
/** CSS cubic-bezier(x1, y1, x2, y2) as a function of progress */
export function bez(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t: number) => ((ax * t + bx) * t + cx) * t, Y = (t: number) => ((ay * t + by) * t + cy) * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) { const v = X(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; }
    return Y(t);
  };
}
export const EO = bez(0.23, 1, 0.32, 1), EIO = bez(0.77, 0, 0.175, 1);
/** damped spring 0 → 1 after s seconds (damping ratio z, angular frequency w) */
export function spr(s: number, z: number, w: number) {
  if (s <= 0) return 0;
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s));
}
export const mmss = (t: number) => { const s = Math.max(0, Math.floor(t || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));

const LEN = /^-?(\d+\.?\d*|\.\d+)(px|%|r?em|v[wh])?$/;
/** The `offset` attribute as [x, y] CSS lengths: one or two numbers with an optional unit (bare numbers are px). Anything else falls back to 24px, so the value never reaches the style sheet unchecked. */
export function offsets(v: string | null, def = '24px'): [string, string] {
  const p = (v || '').trim().split(/\s+/).filter(Boolean);
  if (!p.length || p.length > 2 || !p.every((x) => LEN.test(x))) return [def, def];
  const css = p.map((x) => { const m = LEN.exec(x)!; return (x[0] === '-' ? '-' : '') + m[1].replace(/\.$/, '') + (m[2] || 'px'); });
  return [css[0], css[1] || css[0]];
}
