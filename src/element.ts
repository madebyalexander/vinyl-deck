/** <vinyl-deck>: a small photoreal turntable in a corner of the page that plays one track (or a playlist). */
import { CSS, CSS_THEMES } from './styles';
import { Hints, Motion } from './hints';
import type { DigitMode } from './digits';
import { transition, State, Ev, Ctx, Reason } from './machine';
import { clamp, mix, seg, eio, eout, wait, offsets } from './util';
import { Sfx } from './sound';
import { AudioPlayer, Player } from './player';
import { Meta, readTags, itunes, spotifyUri, spotifyMeta } from './sources';

const HERE: string = import.meta.url; // kept out of new URL(…) so bundlers don't treat '.' as an asset
const BASE = new URL('.', HERE).href;
const HTMLBase: typeof HTMLElement = typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as any);

interface Frame { angle: number; lift: number; liftMm: number; file: string; x: number; y: number; w: number; h: number; img?: HTMLImageElement; src?: string }
/** One yaw angle of the arm grid: its sprites by tip height (mm above the record). */
interface Col { angle: number; fs: Frame[] }
/** Tip heights (mm): rest = on the cradle, play = on the record, cue = ready over the lead-in, hover = the hover swing, pause = lifted in place, swing = heights every column between the rest and the lead-in has. */
interface Levels { rest: number; play: number; cue: number; hover: number; pause: number; swing: number[] }
interface Layer { file: string; x?: number; y?: number; w?: number; h?: number }
interface Pose { angle: number; lift: number; liftMm?: number }
interface Manifest {
  stage: { w: number; h: number }; order: string[];
  deck: Layer; record: Layer & { size: number; labelRadius: number }; sheen?: Layer; spindle?: Layer;
  platter: { matrix: number[]; zPerMm: number[] };
  arm: { pivot: [number, number]; poses: Record<string, Pose>; levels?: Partial<Levels>; frames: Frame[] };
}
export interface TrackItem { src?: string; cover?: string; title?: string; artist?: string; album?: string; track?: string; spotify?: string }
type Tw = { ch: string; t0: number; d: number; f: (p: number) => void; e: (p: number) => number; res: (ok: boolean) => void };

const MAN = new Map<string, Promise<Manifest>>();
const MOTIONS = ['rise', 'stagger', 'bloom', 'spring', 'mask'];
const DIGITS = ['instant', 'roll', 'blur', 'drop', 'flip'];
const CLICKS = ['classic', 'tap', 'tick', 'force', 'pop', 'key', 'off'];
const POSES: Record<string, Pose> = { rest: { angle: 0, lift: 0, liftMm: 1.82 }, ready: { angle: 30.02, lift: 1, liftMm: 10 }, playStart: { angle: 30.02, lift: 0, liftMm: 0.2 }, runout: { angle: 51.73, lift: 0, liftMm: 0.2 } };
const LEVELS: Levels = { rest: 1.82, play: 0.2, cue: 10, hover: 18, pause: 6, swing: [6, 10, 18] };
const RPM = 200; // 33⅓ rpm, in degrees a second
const SRC_ATTRS = ['src', 'cover', 'title', 'artist', 'album', 'track', 'spotify', 'playlist'];
const HINT_ATTRS = ['hint-motion', 'time-digits', 'play-icon', 'copy'];
const now = () => performance.now() / 1000;
/** Picks a listed value; 'current' (the 0.1.0 name of each list's first option) still maps to it. */
const pick = <T extends string>(v: string | null, list: string[], d: T): T => (v === 'current' ? (list[0] as T) : v && list.includes(v) ? (v as T) : d);
const coast = (p: number) => p, lin = coast;
/** smoothstep: the scene's spin-up (ω = 33⅓ rpm × smoothstep over 1 s) */
const sstep = (p: number) => p * p * (3 - 2 * p);
/** plus-lighter adds the crossfaded arm frames up to exactly one (no see-through dip); without it, the nearest frame per layer as before */
const PL = typeof window !== 'undefined' && !!window.CSS?.supports?.('mix-blend-mode', 'plus-lighter');

export class VinylDeck extends HTMLBase {
  static observedAttributes = [...SRC_ATTRS, ...HINT_ATTRS, 'click-sound', 'sound', 'volume', 'hint-gap', 'corner', 'offset', 'size', 'finish', 'assets'];

  private root: ShadowRoot;
  private dyn: HTMLStyleElement;
  private stage: HTMLElement; private hl: HTMLElement; private hit: HTMLButtonElement; private sr: HTMLElement;
  private man: Manifest | null = null; private manBase = '';
  private recEl: HTMLElement | null = null; private sheenEl: HTMLElement | null = null; private labels: HTMLElement[] = [];
  private cols: Col[] = []; private armQ: Frame[] = []; private armLoading = false; private shown = new Set<HTMLImageElement>(); private Lm = [1, 0, 0, 1]; private Li = [1, 0, 0, 1];
  private k = 1; private u = 200 / 686; private dk = 1; // k: stage px → CSS px; u: hint px → CSS px (the hint layer is drawn at 2× of the 343 px graphite stage, whatever the asset set)
  private st: State = 'idle'; private ctx: Ctx = { hovered: false, hasNext: false }; private focused = false;
  private armA = 0; private armZ = LEVELS.rest; private theta = 0; private omega = 0; private recP = 0; private recA = 0;
  private tweens: Tw[] = []; private seq = 0; private raf = 0; private tPrev = 0;
  private sfx = new Sfx(BASE + 'sfx/');
  private audio: AudioPlayer | null = null; private missing = false; private player: Player | null = null;
  private items: TrackItem[] = []; private list: TrackItem[] | null = null; private index = 0; private itemKey = '';
  private metas = new Map<string, Promise<Meta>>(); private meta: Meta | null = null;
  private tTU = 0;
  private hints: Hints | null = null;
  private tNote = -9; private resuming = false; private reduced = false; private mq: MediaQueryList | null = null;
  private dirty = new Set<string>(); private queued = false;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>${CSS}${CSS_THEMES}</style><style></style><div class="w" title=""><div class="st"></div><button class="hit" type="button" part="button" aria-label="Play"></button><div class="hl"></div><div class="sr" aria-live="polite"></div></div>`;
    const $ = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.dyn = this.root.querySelectorAll('style')[1] as HTMLStyleElement;
    this.stage = $('.st'); this.hl = $('.hl');
    this.hit = $('.hit') as HTMLButtonElement; this.sr = $('.sr');
    const h = this.hit;
    h.addEventListener('pointerenter', () => { this.warm(); this.fire('ENTER'); });
    h.addEventListener('pointerleave', () => this.fire('LEAVE'));
    h.addEventListener('click', () => this.userToggle());
    h.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ['loading', 'playing', 'paused'].includes(this.st)) { e.preventDefault(); this.stop(); } });
    h.addEventListener('focus', () => { this.focused = true; this.warm(); this.kick(); });
    h.addEventListener('blur', () => { this.focused = false; this.kick(); });
  }

  // ——— public API ———
  get state(): State { return this.st; }
  /** The resolved track: title, artist, album, cover, src (or spotify), url. */
  get nowPlaying(): Meta | null { return this.meta; }
  get currentTime() { return this.player?.time ?? 0; }
  set currentTime(t: number) { this.player?.seek(Math.max(0, t)); this.kick(); }
  get duration() { return this.dur(); }
  get trackIndex() { return this.index; }
  get playlist(): TrackItem[] { return this.items; }
  set playlist(v: TrackItem[] | string | null) {
    try { this.list = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { this.list = null; this.err(e); }
    this.refreshTracks();
  }
  play() { if (this.st === 'paused') this.resume(); else if (this.st === 'idle' || this.st === 'hover') this.fire('TOGGLE'); }
  pause() { if (this.st === 'playing') this.fire('PAUSE'); }
  toggle() { if (this.st === 'paused') this.resume(); else if (this.st === 'playing') this.fire('PAUSE'); else this.fire('TOGGLE'); }
  stop() { if (['loading', 'playing', 'paused'].includes(this.st)) this.fire('STOP'); }
  next() {
    if (this.st === 'playing' || this.st === 'paused') { if (this.hasNext()) this.fire('NEXT'); }
    else if ((this.st === 'idle' || this.st === 'hover') && this.items.length > 1) { this.index = (this.index + 1) % this.items.length; this.trackChanged(); }
  }

  // ——— lifecycle ———
  connectedCallback() {
    if (!this.mq && typeof matchMedia !== 'undefined') {
      this.mq = matchMedia('(prefers-reduced-motion: reduce)');
      this.reduced = this.mq.matches;
      this.mq.addEventListener?.('change', () => { this.reduced = !!this.mq?.matches; this.rebuildHints(); });
    }
    for (const a of ['size', 'hint-motion', 'sound', 'finish', 'src']) this.dirty.add(a);
    this.flush();
  }
  disconnectedCallback() {
    cancelAnimationFrame(this.raf); this.raf = 0; this.seq++;
    this.player?.pause(false);
    this.tweens.forEach((w) => w.res(false)); this.tweens = [];
    if (this.st !== 'idle') { this.st = 'idle'; this.ctx = { hovered: false, hasNext: false }; }
    this.armA = this.omega = this.recA = this.recP = 0; this.armZ = this.lv().rest; this.resuming = false;
  }
  attributeChangedCallback(name: string, old: string | null, v: string | null) {
    if (old === v) return;
    this.dirty.add(name);
    if (!this.queued) { this.queued = true; queueMicrotask(() => { this.queued = false; this.flush(); }); }
  }
  private flush() {
    if (!this.isConnected) return;
    const d = this.dirty, has = (l: string[]) => l.some((a) => d.has(a));
    if (has(['finish', 'assets'])) this.loadDeck();
    if (has(['size', 'offset', 'corner'])) this.layout();
    if (has(HINT_ATTRS)) this.rebuildHints();
    if (has(['volume'])) this.audio?.setGain(this.vol()); // music only: the deck's own sounds follow Sound
    if (has(['sound', 'click-sound'])) this.sfx.on = !/^(off|false|0|no)$/i.test(this.getAttribute('sound') || '');
    if (has(SRC_ATTRS)) { if (d.has('playlist')) this.playlist = this.getAttribute('playlist'); else this.refreshTracks(); }
    d.clear();
    this.aria();
    this.kick();
  }

  // ——— deck: assets and layout ———
  private assetBase() {
    const a = this.getAttribute('assets');
    if (a) return new URL(a.endsWith('/') ? a : a + '/', document.baseURI).href;
    return `${BASE}assets/${(this.getAttribute('finish') || 'graphite').replace(/[^\w-]/g, '')}/`;
  }
  private async loadDeck() {
    const base = this.assetBase();
    if (base === this.manBase) return;
    this.manBase = base;
    let p = MAN.get(base);
    if (!p) { p = fetch(base + 'manifest.json').then((r) => { if (!r.ok) throw new Error(`vinyl-deck: no deck at ${base}`); return r.json(); }); MAN.set(base, p); }
    try { const m = await p; if (base === this.manBase) this.build(m, base); } catch (e) { MAN.delete(base); this.err(e); }
  }
  private build(m: Manifest, base: string) {
    const st = this.stage, S = m.record.size, r = m.record.labelRadius;
    const img = (l: Layer, cls = '', lazy = false) => {
      const i = new Image(), f = base + l.file;
      i.alt = ''; i.draggable = false;
      if (!lazy) { i.src = f; i.srcset = `${f} 1x, ${f.replace(/\.webp$/, '@2x.webp')} 2x`; }
      if (cls) i.className = cls;
      Object.assign(i.style, { left: (l.x ?? 0) + 'px', top: (l.y ?? 0) + 'px', width: (l.w ?? m.stage.w) + 'px', height: (l.h ?? m.stage.h) + 'px' });
      return i;
    };
    st.replaceChildren();
    const rec = document.createElement('div');
    rec.className = 'rec'; rec.style.width = rec.style.height = S + 'px';
    const lab = (g: boolean) => {
      const e = document.createElement('div');
      e.className = g ? 'lb gh' : 'lb';
      Object.assign(e.style, { left: (S / 2) * (1 - r) + 'px', top: (S / 2) * (1 - r) + 'px', width: S * r + 'px', height: S * r + 'px' });
      return e;
    };
    this.labels = [lab(false), lab(true), lab(true)];
    this.cols = []; this.armQ = []; this.shown.clear();
    for (const k of m.order) {
      if (k === 'deck') {
        // a soft floor shadow under the deck (shadow="off" hides it): an ellipse in stage px, blurred, so it scales with the deck
        const fl = document.createElement('div'), sw = m.stage.w, sh = m.stage.h;
        fl.className = 'fl';
        Object.assign(fl.style, { left: sw * 0.1 + 'px', top: sh * 0.5 + 'px', width: sw * 0.82 + 'px', height: sh * 0.46 + 'px', filter: `blur(${(sw * 0.044).toFixed(1)}px)` });
        st.append(fl, img(m.deck));
      }
      else if (k === 'record') { rec.append(img({ ...m.record, x: 0, y: 0, w: S, h: S })); if (!rec.isConnected) st.append(rec); }
      else if (k === 'label') { rec.append(...this.labels); if (!rec.isConnected) st.append(rec); }
      else if (k === 'sheen' && m.sheen) st.append((this.sheenEl = img(m.sheen, 'sh')));
      else if (k === 'spindle' && m.spindle) st.append(img(m.spindle));
      else if (k === 'arm') {
        const arm = document.createElement('div');
        arm.className = 'arm';
        // the grid: yaw columns × tip heights; the rest and lead-in columns load now, the rest on the first hover/focus or when the page is idle
        const fr = [...m.arm.frames].sort((a, b) => a.angle - b.angle || a.liftMm - b.liftMm), P = { ...POSES, ...m.arm.poses };
        for (const f of fr) {
          const c = this.cols[this.cols.length - 1];
          if (c && Math.abs(c.angle - f.angle) < 0.005) c.fs.push(f); else this.cols.push({ angle: f.angle, fs: [f] });
          const eager = Math.abs(f.angle - P.rest.angle) < 0.005 || Math.abs(f.angle - P.ready.angle) < 0.005;
          f.img = img(f, '', !eager); f.src = base + f.file; f.img.onload = () => this.kick(); arm.append(f.img);
          if (!eager) this.armQ.push(f);
        }
        st.append(arm);
        const idle = (window as any).requestIdleCallback || ((f: () => void) => setTimeout(f, 1500));
        idle(() => this.loadArm(), { timeout: 3000 });
      }
    }
    this.recEl = rec;
    const [a, b, c, d] = m.platter.matrix, det = a * d - b * c;
    this.Lm = [a, c, b, d]; this.Li = [d / det, -c / det, -b / det, a / det];
    this.man = m;
    this.cover();
    this.layout();
    this.kick();
  }
  private layout() {
    const sw = this.man?.stage.w ?? 343, sh = this.man?.stage.h ?? 223, W = parseFloat(this.getAttribute('size') || '') > 0 ? parseFloat(this.getAttribute('size')!) : 200;
    const k = (this.k = W / sw), H = sh * k;
    this.u = Math.max(W, 180) / 686; // the hint stops shrinking below a 180 px deck, so its text stays readable
    this.dk = W / 686 / this.u;     // the deck's extent in hint px, over 686
    const [ox, oy] = offsets(this.getAttribute('offset'));
    this.dyn.textContent = `:host{--w:${W}px;--h:${H}px;--ox:${ox};--oy:${oy}}`;
    Object.assign(this.stage.style, { width: sw + 'px', height: sh + 'px', transform: `scale(${k})` });
    this.hl.style.transform = `scale(${this.u})`;
    this.kick();
  }
  private poses() { return { ...POSES, ...(this.man?.arm.poses || {}) }; }
  private lv(): Levels { return { ...LEVELS, ...(this.man?.arm.levels || {}) }; }
  /** Load the arm sprites held back at build (the fine lift levels and the play columns); until they arrive the arm blends the nearest loaded ones. */
  private loadArm() {
    if (this.armLoading) return;
    this.armLoading = true;
    // a dozen at a time, nearest the rest first, so a big set never lands in one frame
    const idle = (window as any).requestIdleCallback || ((f: () => void) => setTimeout(f, 16));
    const step = () => {
      for (const f of this.armQ.splice(0, 12)) { const i = f.img!; i.src = f.src!; i.srcset = `${f.src} 1x, ${f.src!.replace(/\.webp$/, '@2x.webp')} 2x`; }
      if (this.armQ.length) idle(step, { timeout: 250 }); else this.armLoading = false;
    };
    step();
  }

  // ——— render loop ———
  private kick() { if (!this.raf && this.isConnected) this.raf = requestAnimationFrame(this.frame); }
  private frame = (ms: number) => {
    this.raf = 0;
    const t = ms / 1000, dt = this.tPrev ? Math.min(0.1, t - this.tPrev) : 0;
    this.tPrev = t;
    for (const w of [...this.tweens]) {
      const p = w.d > 0 ? clamp((t - w.t0) / w.d) : 1;
      w.f(w.e(p));
      if (p >= 1) { this.tweens.splice(this.tweens.indexOf(w), 1); w.res(true); }
    }
    if (!this.reduced) this.theta = (this.theta + this.omega * dt) % 360;
    if (this.st === 'playing' && !this.resuming && this.player) {
      const P = this.poses(), du = this.dur();
      if (du > 0) this.armA = mix(P.playStart.angle, P.runout.angle, clamp(this.player.time / du));
    }
    this.draw();
    const anim = this.hints ? this.hints.update(t, this.hintIn(t)) : false;
    this.tick(t);
    if (this.tweens.length || this.omega > 0.01 || this.st === 'playing' || anim) this.kick();
    else this.tPrev = 0;
  };
  /** A tween on channel ch (a new one replaces it). start: when it begins on the frame clock (s, performance.now()), so the scene's overlapping beats keep their exact offsets. */
  private tw(ch: string, d: number, f: (p: number) => void, e: (p: number) => number = eio, keep = false, start = now()) {
    this.tweens = this.tweens.filter((w) => (w.ch === ch ? (w.res(false), false) : true));
    if (this.reduced && !keep) { d = 0; start = now(); }
    return new Promise<boolean>((res) => { this.tweens.push({ ch, t0: start, d, f, e, res }); this.kick(); });
  }
  /** The two items either side of v by key (among those ok accepts) and the fraction between them; clamped at the ends. */
  private bracket<T>(xs: T[], v: number, key: (x: T) => number, ok: (x: T) => boolean): [T, T, number] | null {
    let lo: T | null = null, hi: T | null = null;
    for (const x of xs) { if (!ok(x)) continue; if (key(x) <= v) lo = x; else { hi = x; break; } }
    if (!lo || !hi) return lo || hi ? [(lo || hi)!, (lo || hi)!, 0] : null;
    const k0 = key(lo), k1 = key(hi);
    return [lo, hi, k1 > k0 ? (v - k0) / (k1 - k0) : 0];
  }
  /** Tween the tip height (mm) to `to`: eased in height, which is eased in the arm's pitch (the scene's anim.py eases the pitch). */
  private liftTw(to: number, d: number, start = now(), e: (p: number) => number = eio) {
    const z0 = this.armZ;
    return this.tw('lift', d, (p) => (this.armZ = p >= 1 ? to : mix(z0, to, p)), e, false, start);
  }
  private draw() {
    const m = this.man, rec = this.recEl;
    if (!m || !rec) return;
    const S = m.record.size, [a, b, c, d, e, f] = m.platter.matrix, z = m.platter.zPerMm, h = (1 - this.recP) * 6;
    rec.style.visibility = this.recA > 0.001 ? 'visible' : 'hidden';
    rec.style.opacity = String(this.recA);
    rec.style.transform = `translate(${z[0] * h}px,${z[1] * h}px) matrix(${a},${b},${c},${d},${e},${f}) rotate(${this.theta}deg) scale(${2 / S}) translate(${-S / 2}px,${-S / 2}px)`;
    if (this.sheenEl) this.sheenEl.style.opacity = String(this.recA);
    // motion blur on the label: two ghost copies a few degrees apart, as wide as the spin of a 1/30 s shutter
    const bl = this.reduced ? 0 : Math.min(9, this.omega * 0.03), go = clamp(bl / 2.5) * 0.42;
    this.labels.slice(1).forEach((g, i) => { g.style.opacity = String(go); g.style.transform = `rotate(${(i ? 1 : -1) * bl * 0.5}deg)`; });
    // tonearm: the two yaw columns either side of the angle and, in each, the two sprites either side of the tip height (1 mm apart),
    // crossfaded bilinearly; each turned by its residual yaw in the platter plane and nudged by its residual height, so nothing jumps
    if (!this.cols.length) return;
    const al = this.armA, zN = this.armZ, [px, py] = m.arm.pivot;
    const ok = (fr: Frame) => !!fr.img && fr.img.complete && fr.img.naturalWidth > 0;
    const on = new Set<HTMLImageElement>();
    const put = (fr: Frame, alpha: number) => {
      const im = fr.img!;
      if (alpha <= 0.001) return;
      const dl = ((al - fr.angle) * Math.PI) / 180, cs = Math.cos(dl), sn = Math.sin(dl), [l1, l2, l3, l4] = this.Lm, [i1, i2, i3, i4] = this.Li;
      const r1 = l1 * cs + l2 * sn, r2 = -l1 * sn + l2 * cs, r3 = l3 * cs + l4 * sn, r4 = -l3 * sn + l4 * cs;
      const m11 = r1 * i1 + r2 * i3, m12 = r1 * i2 + r2 * i4, m21 = r3 * i1 + r4 * i3, m22 = r3 * i2 + r4 * i4, dz = Math.max(-1.2, Math.min(1.2, zN - fr.liftMm));
      im.style.transformOrigin = `${px - fr.x}px ${py - fr.y}px`;
      im.style.transform = `translate(${z[0] * dz}px,${z[1] * dz}px) matrix(${m11},${m21},${m12},${m22},0,0)`;
      im.style.opacity = String(alpha);
      on.add(im);
    };
    const ws = new Map<Frame, number>(), add = (fr: Frame, w: number) => { if (w > 0.002) ws.set(fr, (ws.get(fr) || 0) + w); };
    const ca = this.bracket(this.cols, al, (c) => c.angle, (c) => c.fs.some(ok));
    if (ca) for (const [c, wc] of [[ca[0], 1 - ca[2]], [ca[1], ca[2]]] as [Col, number][]) {
      const cz = this.bracket(c.fs, zN, (fr) => fr.liftMm, ok);
      if (cz) { add(cz[0], wc * (1 - cz[2])); add(cz[1], wc * cz[2]); }
    }
    if (!PL && ws.size > 1) { const best = [...ws].sort((x, y) => y[1] - x[1])[0][0]; ws.clear(); ws.set(best, 1); }
    for (const [fr, w] of ws) put(fr, Math.min(1, w));
    for (const im of this.shown) if (!on.has(im)) im.style.opacity = '0';
    this.shown = on;
  }

  // ——— states ———
  private hasNext() { return this.index < this.items.length - 1; }
  private fire(ev: Ev) {
    const prev = this.st, reason = this.ctx.reason, hasNext = this.hasNext();
    const s = transition(prev, ev, { ...this.ctx, hasNext });
    this.ctx = s.ctx;
    this.kick();
    if (!s.changed) return;
    this.st = s.state;
    if (ev === 'RETURNED') {
      if (s.state === 'loading') { this.index++; this.trackChanged(); }
      else if (reason === 'end' && this.items.length > 1) { this.index = 0; this.trackChanged(); }
    }
    this.emit('statechange', { state: s.state, prev });
    this.enter(s.state, prev);
    this.aria();
  }
  private enter(s: State, prev: State) {
    const name = this.meta?.title || 'track';
    if (s === 'hover' || s === 'idle') { this.settle(); if (prev === 'paused' || prev === 'playing') this.session('none'); }
    else if (s === 'loading') this.startPlay();
    else if (s === 'playing') { this.tNote = now(); this.emit('play', { track: this.meta }); this.session('playing'); this.say(`Playing ${name}`); }
    else if (s === 'paused') { this.pauseSeq(); this.emit('pause', { track: this.meta, currentTime: this.currentTime }); this.session('paused'); this.say('Paused'); }
    else if (s === 'ended') { const r = this.ctx.reason || 'end'; this.endSeq(r); if (r === 'end') { this.emit('ended', { track: this.meta }); this.say('Ended'); } this.session('none'); }
  }
  /**
   * The Quiet scene's arm path (vinyl-graphite, r4/anim.py in the render project), on one clock: lift 0.42 s → the swing starts 0.32 s in (0.9 s for the 30° to the
   * lead-in, 1.2 s for longer arcs) → the lower starts 0.04 s before the swing ends (0.42 s); ease-in-out throughout. Heights are tip mm above the record:
   * the arm swings at `peak` (18 = the scene's hover, 10 = cue, 6 = pause) or higher if it already is; mid-swing (between the rest and the lead-in,
   * where the grid has only the swing heights) it keeps the swing height it is at.
   */
  private async armTo(angle: number, zEnd: number, peak: number): Promise<boolean> {
    const g = this.seq, T = now(), a0 = this.armA, z0 = this.armZ, da = Math.abs(angle - a0), P = this.poses();
    if (da <= 0.05) return Math.abs(zEnd - z0) <= 0.01 || ((await this.liftTw(zEnd, 0.42, T)) && g === this.seq);
    const sw = [...this.lv().swing].sort((x, y) => x - y), mid = a0 > P.rest.angle + 0.05 && a0 < P.ready.angle - 0.05;
    const H = mid ? sw.reduce((b, v) => (Math.abs(v - z0) < Math.abs(b - z0) ? v : b)) : sw.find((v) => v >= Math.max(peak, z0) - 0.01) ?? sw[sw.length - 1];
    const up = Math.abs(H - z0) > 0.01, s0 = up ? 0.32 : 0, s1 = s0 + (da > 32 ? 1.2 : 0.9);
    if (up && H > z0) this.snd('arm', 0.8);
    const swing = this.tw('arm', s1 - s0, (p) => (this.armA = mix(a0, angle, p)), eio, false, T + s0);
    if (up && (!(await this.liftTw(H, 0.42, T)) || g !== this.seq)) return false;
    const down = Math.abs(zEnd - H) > 0.01 ? this.liftTw(zEnd, 0.42, T + s1 - 0.04) : Promise.resolve(true);
    const [a, b] = await Promise.all([swing, down]);
    return a && b && g === this.seq;
  }
  private coast(d = 2) { const w0 = this.omega; return this.tw('spin', d, (p) => (this.omega = w0 * (1 - p) * (1 - p)), coast); }
  private async settle() {
    const g = ++this.seq, P = this.poses(), L = this.lv();
    this.resuming = false;
    if (this.recA > 0) {
      this.player?.pause(true);
      this.coast();
      if (!(await this.armTo(P.rest.angle, L.rest, this.armA > P.ready.angle + 0.05 ? L.pause : L.cue)) || g !== this.seq) return;
      if (!(await this.tw('rec', 0.5, (p) => (this.recA = 1 - p), eio, true)) || g !== this.seq) return;
      this.recP = 0;
    }
    if (this.st === 'hover') await this.armTo(P.ready.angle, L.cue, L.hover);
    else if (this.st === 'idle') await this.armTo(P.rest.angle, L.rest, L.cue);
  }
  /**
   * The scene's click beat (t from the click): the record fades in 0.12–0.42 s and settles from 6 mm by 0.70 s, the platter spins up 0.60–1.60 s
   * (smoothstep to 33⅓), the needle drops from ready 0.95–1.65 s while it spins up; the sound starts as it lands.
   */
  private async startPlay() {
    const g = ++this.seq, P = this.poses(), L = this.lv(), on = this.recA > 0.5, T = now();
    this.resuming = false;
    this.loadArm();
    if (!on) { this.recP = 0; this.theta = Math.random() * 360; this.tw('rec', 0.7, (p) => { const t = p * 0.7; this.recA = eout(seg(t, 0.12, 0.42)); this.recP = eout(seg(t, 0.12, 0.7)); }, lin, true, T); }
    const ready = Math.abs(this.armA - P.playStart.angle) <= 0.05 && Math.abs(this.armZ - L.cue) <= 0.05;
    const arm = ready ? Promise.resolve(true) : this.armTo(P.playStart.angle, L.cue, L.cue);
    const w0 = this.omega;
    this.tw('spin', on ? 0.5 : 1.0, (p) => (this.omega = mix(w0, RPM, p)), sstep, false, T + (on ? 0 : 0.6));
    try { await this.prepare(); } catch (e) { if (g === this.seq) { this.err(e); this.fire('ERROR'); } return; }
    if (!(await arm) || g !== this.seq) return;
    if (!(await this.liftTw(L.play, 0.7, Math.max(now(), T + 0.95))) || g !== this.seq) return;
    this.snd('needle');
    try { await this.player!.play(0); } catch (e) { if (g === this.seq) { this.err(e); this.fire('ERROR'); } return; }
    if (g !== this.seq) { this.player?.pause(false); return; }
    this.fire('LOADED');
  }
  /** С2769: the needle lifts where it is, the label coasts to a stop (~2 s) with a fading blur; the hint freezes with ▶. */
  private pauseSeq() {
    ++this.seq;
    this.resuming = false;
    this.tNote = now();
    this.player?.pause(true);
    this.liftTw(this.lv().pause, 0.25, now(), eout);
    this.coast(2);
  }
  /** С2770: spin back up, the needle drops into the same groove, the time continues. */
  private async resume() {
    if (this.st !== 'paused' || this.resuming) return;
    const g = ++this.seq;
    this.resuming = true;
    this.tNote = now();
    const w0 = this.omega, T = now();
    this.tw('spin', 0.5, (p) => (this.omega = mix(w0, RPM, p)), eio, false, T);
    if (!(await this.liftTw(this.lv().play, 0.35, T + 0.15)) || g !== this.seq) return;
    this.snd('needle', 0.7);
    try { await this.player!.play(); } catch (e) { this.resuming = false; this.err(e); return; }
    if (g !== this.seq) return;
    this.resuming = false;
    this.fire('RESUME');
  }
  private async endSeq(r: Reason) {
    const g = ++this.seq, P = this.poses();
    this.resuming = false;
    if (r === 'end') {
      this.armA = P.runout.angle;
      const groove = async (t: number) => { await wait(t); if (g === this.seq) this.snd('groove', 0.9); };
      groove(0.2); groove(2.0);
      await wait(2.6);
      if (g !== this.seq) return;
    } else {
      await this.player?.pause(true);
      if (g !== this.seq) return;
    }
    const sp = this.coast(2), arm = this.armTo(P.rest.angle, this.lv().rest, this.lv().pause);
    await Promise.all([sp, arm]);
    if (g !== this.seq) return;
    if (!(await this.tw('rec', 0.5, (p) => (this.recA = 1 - p), eio, true)) || g !== this.seq) return;
    this.recP = 0;
    this.fire('RETURNED');
  }

  // ——— input, sound, hints ———
  private warm() {
    const ua = (navigator as any).userActivation;
    this.loadArm();
    if (this.sfx.on && (!ua || ua.hasBeenActive) && this.sfx.wake()) { this.sfx.load(this.clickName() || 'classic'); this.sfx.load('arm'); }
  }
  private clickName() { const c = pick(this.getAttribute('click-sound'), CLICKS, 'classic' as string); return c === 'off' ? '' : c; }
  private snd(name: string, gain = 1) { if (name) this.sfx.play(name, gain); }
  /** The volume attribute (0–100, default 100) as 0–1: it scales the music and the deck's own sounds. */
  private vol() { const v = parseFloat(this.getAttribute('volume') ?? ''); return isFinite(v) ? Math.min(100, Math.max(0, v)) / 100 : 0.15; }
  /** hint-gap (screen px, default 20: the ring's arrow to the deck's edge, at any size) → the shift from the built-in gap (40 px at size 260), in hint px. */
  private gap() { const v = parseFloat(this.getAttribute('hint-gap') ?? ''); return (isFinite(v) ? Math.min(200, Math.max(0, v)) : 20) / this.u - 40 * 686 / 260; }
  private userToggle() {
    this.sfx.wake(true);
    if (this.audio && this.meta?.kind === 'audio') this.audio.unlock();
    this.snd(this.clickName());
    this.toggle();
  }
  private rebuildHints() {
    this.hints?.el.remove();
    this.hints = null;
    const mo = pick(this.getAttribute('hint-motion'), MOTIONS, 'rise' as Motion), dm = pick(this.getAttribute('time-digits'), DIGITS, 'instant' as DigitMode);
    this.hints = new Hints(this.hl, mo, dm, this.reduced);
    this.kick();
  }
  private hintIn(t: number) {
    const s = this.st, hov = this.ctx.hovered, m = this.meta;
    const r = this.getBoundingClientRect(), u = this.u, vw = document.documentElement.clientWidth || innerWidth;
    const flip = /^top/.test(this.getAttribute('corner') || '') || r.top < 60;
    // the «click to play» pill; now playing from the click for 3 s
    const want = hov || this.focused || s === 'loading' || ((s === 'playing' || s === 'paused') && t - this.tNote < 3);
    const live = s === 'playing' || s === 'paused' || s === 'ended';
    const pi = this.getAttribute('play-icon'), g = this.gap(), D = this.dk; // D: the deck's extent in hint px over 686
    return {
      want, b: s !== 'idle' && s !== 'hover', title: m?.title || 'Untitled', artist: m?.artist || '', cover: m?.cover || '',
      pos: live && this.player ? this.player.time : 0, dur: this.dur(), paused: s === 'paused' || this.resuming,
      anchor: (flip ? [308.9 * D, Math.max(446.3 * D + 23.7 + g, 446.3 * D)] : [308.9 * D, Math.min(-106.5 - g, -2.3)]) as [number, number], vp: [(24 - r.left) / u, (vw - 24 - r.left) / u] as [number, number],
      flip, copy: this.missing ? 'track not found' : this.getAttribute('copy') || 'click to play', icon: pi != null && !/^(off|false|0|no)$/i.test(pi), reduced: this.reduced,
    };
  }
  private tick(t: number) {
    if (this.st !== 'playing' || t - this.tTU < 0.25) return;
    this.tTU = t;
    const ct = this.currentTime;
    this.emit('timeupdate', { currentTime: ct, duration: this.dur() });
  }
  private dur() { return this.player?.duration || this.meta?.duration || 0; }
  private aria() {
    const m = this.meta, name = [m?.title, m?.artist].filter(Boolean).join(' by ') || 'track';
    const verb = this.st === 'playing' ? 'Pause' : this.st === 'paused' ? 'Resume' : this.st === 'loading' ? 'Loading' : 'Play';
    this.hit.setAttribute('aria-label', `${verb} ${name}`);
  }
  private say(s: string) { this.sr.textContent = s; }
  private emit(type: string, detail?: any) { this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true })); }
  private err(e: any) { this.emit('error', { error: e, message: String(e?.message || e) }); }
  private session(st: 'playing' | 'paused' | 'none') {
    const ms = typeof navigator !== 'undefined' ? (navigator as any).mediaSession : null, m = this.meta;
    if (!ms) return;
    try {
      if (st === 'playing' && typeof MediaMetadata !== 'undefined') ms.metadata = new MediaMetadata({ title: m?.title || '', artist: m?.artist || '', album: m?.album || '', artwork: m?.cover ? [{ src: m.cover, sizes: '600x600' }] : [] });
      ms.playbackState = st;
    } catch {}
    if (st !== 'playing') return;
    const set = (a: string, f: ((d: any) => void) | null) => { try { ms.setActionHandler(a, f); } catch {} };
    set('play', () => this.play());
    set('pause', () => this.pause());
    set('stop', () => this.stop());
    set('nexttrack', this.items.length > 1 ? () => this.next() : null);
    set('seekto', (d) => { if (d?.seekTime != null) this.currentTime = d.seekTime; });
  }

  // ——— tracks ———
  private refreshTracks() {
    const g = (a: string) => this.getAttribute(a) ?? undefined;
    const one: TrackItem = { src: g('src'), cover: g('cover'), title: g('title'), artist: g('artist'), album: g('album'), track: g('track'), spotify: g('spotify') };
    this.items = this.list?.length ? this.list : one.src || one.track || one.spotify ? [one] : [];
    if (this.index >= this.items.length) this.index = 0;
    const key = JSON.stringify(this.items[this.index] || null);
    if (key === this.itemKey) return;
    if (['loading', 'playing', 'paused'].includes(this.st)) this.fire('STOP');
    this.trackChanged();
  }
  private async trackChanged() {
    const it = this.items[this.index];
    this.itemKey = JSON.stringify(it || null);
    if (!it) { this.meta = null; this.missing = false; this.cover(); return; }
    const key = this.itemKey, idx = this.index;
    let p = this.metas.get(key);
    if (!p) { p = this.resolve(it); this.metas.set(key, p); p.catch(() => this.metas.delete(key)); }
    try {
      const m = await p;
      if (key !== this.itemKey) return;
      this.meta = m; this.missing = false;
      this.audioPl().src = m.src!;
      this.cover(); this.aria(); this.kick();
      this.emit('trackchange', { track: m, index: idx });
    } catch (e) { if (key === this.itemKey) { this.meta = null; this.missing = true; this.err(e); this.kick(); } }
  }
  private async resolve(it: TrackItem): Promise<Meta> {
    const abs = (u?: string) => (u ? new URL(u, document.baseURI).href : undefined);
    let m: Meta;
    if (it.spotify) {
      // Spotify's embed can't be hidden (its terms), so a Spotify link plays the same song's iTunes preview in our own pill.
      const uri = spotifyUri(it.spotify), name = it.title || (uri?.startsWith('spotify:track:') ? (await spotifyMeta(uri)).title : '');
      const r = name ? await itunes([it.artist, name].filter(Boolean).join(' '), undefined, name) : null;
      if (!r) throw new Error(`vinyl-deck: track not found for ${it.spotify}`);
      m = { ...r, spotify: uri! };
    } else if (it.src) {
      const src = abs(it.src)!, tg = await readTags(src);
      m = { kind: 'audio', src, title: tg?.title, artist: tg?.artist, album: tg?.album };
      if (tg?.picture) m.cover = URL.createObjectURL(new Blob([tg.picture.data as BlobPart], { type: tg.picture.mime || 'image/jpeg' }));
    } else if (it.track) {
      const r = await itunes(it.track);
      if (!r) throw new Error(`vinyl-deck: no preview found for "${it.track}"`);
      m = r;
    } else throw new Error('vinyl-deck: set src, track or spotify');
    for (const k of ['title', 'artist', 'album'] as const) if (it[k]) m[k] = it[k];
    if (it.cover) m.cover = abs(it.cover);
    if (!m.title && m.src) m.title = decodeURIComponent(m.src.split('/').pop()!.split('?')[0]).replace(/\.\w+$/, '');
    return m;
  }
  private async prepare() {
    if (!this.meta || JSON.stringify(this.items[this.index] || null) !== this.itemKey) await this.trackChanged();
    const m = this.meta;
    if (!m) throw new Error('vinyl-deck: nothing to play');
    const a = this.audioPl(); a.src = m.src!; this.player = a; await a.ready();
  }
  private audioPl() {
    if (!this.audio) { this.audio = new AudioPlayer(); this.audio.setGain(this.vol()); this.audio.onended = () => { if (this.st === 'playing' && this.player === this.audio) this.fire('END'); }; }
    return this.audio;
  }
  private cover() { const c = this.meta?.cover; this.labels.forEach((l) => (l.style.backgroundImage = c ? `url("${c.replace(/"/g, '%22')}")` : '')); }
}
