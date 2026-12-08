/** Deck sounds through Web Audio: Kenney CC0 samples (lazy, on first intent) and small synths ported from make-sfx.py. */
type Part = { f?: number; f1?: number; tau: number; a?: number; g: number; n?: 'lp' | 'hp' | 'bp'; fc?: number; nd?: number };
const SYN: Record<string, [number, Part[], number, number?, number?]> = {
  tap: [0.06, [{ f: 1350, tau: 0.006, g: 1 }, { f: 380, tau: 0.01, g: 0.55 }, { n: 'lp', fc: 6000, a: 0.0002, tau: 0.0008, g: 0.6, nd: 0.004 }], -6],
  pop: [0.09, [{ f: 1000, f1: 420, tau: 0.018, a: 0.001, g: 1 }, { f: 2000, f1: 840, tau: 0.01, g: 0.12 }], -6],
  force: [0.08, [{ f: 3200, tau: 0.0016, g: 1 }, { f: 160, tau: 0.014, a: 0.001, g: 0.9 }, { f: 900, tau: 0.004, g: 0.35 }], -6],
  needle: [0.35, [{ f: 90, f1: 60, tau: 0.06, a: 0.003, g: 1 }, { f: 180, f1: 120, tau: 0.035, g: 0.45 }, { f: 270, f1: 180, tau: 0.02, g: 0.2 },
    { n: 'hp', fc: 2000, tau: 0.001, g: 0.08, nd: 0.003 }, { n: 'bp', fc: 900, a: 0.004, tau: 0.025, g: 0.05, nd: 0.08 }], -13, 0.002, 0.03],
  groove: [0.1, [{ f: 110, f1: 70, tau: 0.018, a: 0.001, g: 1 }, { n: 'hp', fc: 1500, tau: 0.0012, g: 0.45, nd: 0.004 }], -22],
};
const FILES: Record<string, string> = { classic: 'click.wav', tick: 'click-tick.wav', key: 'click-key.wav', arm: 'arm-lift.wav' };

export function synth(name: string, sr: number): Float32Array {
  const [dur, parts, peak, fa = 0.0005, fb = 0.01] = SYN[name];
  const n = Math.round(dur * sr), out = new Float32Array(n);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  for (const p of parts) {
    const al = p.fc ? 1 - Math.exp((-2 * Math.PI * p.fc) / sr) : 1, end = p.nd ? Math.min(n, Math.round(p.nd * sr)) : n;
    let ph = 0, lp = 0, lp2 = 0;
    for (let i = 0; i < end; i++) {
      const t = i / sr, env = (p.a ? Math.min(1, t / p.a) : 1) * Math.exp(-t / p.tau);
      let v: number;
      if (p.n) { const x = rnd(); lp += al * (x - lp); v = p.n === 'lp' ? lp : p.n === 'hp' ? x - lp : (lp2 += al * (x - lp - lp2)); }
      else { const f = p.f1 != null ? p.f1 + (p.f! - p.f1) * Math.exp(-t / 0.012) : p.f!; ph += (2 * Math.PI * f) / sr; v = Math.sin(ph); }
      out[i] += v * env * p.g;
    }
  }
  let m = 0;
  for (const v of out) m = Math.max(m, Math.abs(v));
  const k = m ? 10 ** (peak / 20) / m : 0, ia = Math.max(1, fa * sr), ib = Math.max(1, fb * sr);
  for (let i = 0; i < n; i++) out[i] *= k * Math.min(1, i / ia, (n - 1 - i) / ib);
  return out;
}

export class Sfx {
  ctx: AudioContext | null = null;
  on = true;
  private buf = new Map<string, AudioBuffer | Promise<AudioBuffer | null> | null>();
  constructor(public base: string) {}
  /** Creates the context once the page has had a user gesture (no console warnings before that). */
  wake(gesture = false) {
    if (!this.on) return null;
    const ua = (navigator as any).userActivation;
    if (!this.ctx && (gesture || !ua || ua.hasBeenActive)) {
      const C = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (C) this.ctx = new C();
    }
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  load(name: string) {
    const c = this.ctx;
    if (!c || this.buf.has(name)) return;
    if (FILES[name]) {
      this.buf.set(name, fetch(this.base + FILES[name]).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b))
        .then((ab) => { this.buf.set(name, ab); return ab; }, () => { this.buf.set(name, null); return null; }));
    } else if (SYN[name]) {
      const d = synth(name, c.sampleRate), ab = c.createBuffer(1, d.length, c.sampleRate);
      ab.getChannelData(0).set(d);
      this.buf.set(name, ab);
    }
  }
  play(name: string, gain = 1) {
    const c = this.wake();
    if (!c || !this.on || c.state !== 'running') return;
    this.load(name);
    const b = this.buf.get(name), t = performance.now();
    if (b instanceof Promise) { b.then((ab) => { if (ab && performance.now() - t < 150) this.play(name, gain); }); return; }
    if (!b) return;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b;
    g.gain.value = gain;
    s.connect(g).connect(c.destination);
    s.start();
  }
}
