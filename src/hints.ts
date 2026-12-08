/** The hint by the deck, in the scene's deck units (688 × 444 per deck), ported from vinyl-graphite (С2719 ring by default). */
import { clamp, mix, seg, eio, eout, EO, EIO, spr, mmss } from './util';
import { Digits, DigitMode } from './digits';

export type Motion = 'rise' | 'stagger' | 'bloom' | 'spring' | 'mask';
export interface HintIn {
  want: boolean; b: boolean; title: string; artist: string; cover: string; pos: number; dur: number; paused: boolean;
  anchor: [number, number]; vp: [number, number]; flip: boolean; copy: string; icon: boolean; reduced: boolean;
}

const RC = 2 * Math.PI * 41.5;
const PAUSE = '<g class="gz" transform="translate(29 29) scale(1.25)"><rect x="5.2" y="3.6" width="4.9" height="16.8" rx="1.5"/><rect x="13.9" y="3.6" width="4.9" height="16.8" rx="1.5"/></g>';
const PLAY = '<g class="gy" transform="translate(33 30.25) scale(1.25)"><path d="M2.2 2.2 L18.8 11 L2.2 19.8 Z"/></g>';
const RING = `<svg class="ring" viewBox="0 0 88 88" aria-hidden="true"><circle class="rt" cx="44" cy="44" r="41.5"/><circle class="rp" cx="44" cy="44" r="41.5" transform="rotate(-90 44 44)" stroke-dasharray="0 ${RC}"/>${PAUSE}${PLAY}</svg>`;
const PI = '<svg class="pi" viewBox="0 0 20 22" aria-hidden="true"><path d="M2.2 2.2 L18.8 11 L2.2 19.8 Z"/></svg>';
const TIME = '<span class="ar"></span><span class="dot"> · </span><span class="tm"></span>';
const PILL = `<div class="lay A">${PI}<span class="cp"></span></div>`;
/** the ring tooltip: the «click to play» pill (A) → now playing: cover, title, artist · time, progress ring (B) */
const RTIP = `<i></i><div class="clip">${PILL}<div class="lay B"><div class="cv"></div><div class="tx"><b class="ti"></b><s>${TIME}</s></div>${RING}</div></div>`;

type Curves = { ap: number; mp: number; fa: number; fb: number };
// appear (ap), size morph (mp), «click to play» out (fa), now-playing in (fb), from the scene's beats 1.95 (show) and 4.7 (click)
const CURVES: Record<Motion, (a: number, m: number | null) => Curves> = {
  rise: (a, m) => ({ ap: eout(seg(a, 0, 0.3)), mp: eio(seg(m, 0, 0.5)), fa: 1 - eout(seg(m, 0, 0.22)), fb: eout(seg(m, 0.1, 0.45)) }),
  stagger: (a, m) => ({ ap: EO(seg(a, 0, 0.2)), mp: EIO(seg(m, 0, 0.42)), fa: 1 - EO(seg(m, 0, 0.12)), fb: EO(seg(m, 0.14, 0.5)) }),
  bloom: (a, m) => ({ ap: EO(seg(a, 0, 0.26)), mp: EIO(seg(m, 0, 0.45)), fa: 1 - EO(seg(m, 0, 0.2)), fb: EO(seg(m, 0.12, 0.46)) }),
  spring: (a, m) => ({ ap: spr(a, 0.55, 22), mp: m == null ? 0 : spr(m, 0.72, 14), fa: 1 - EO(seg(m, 0, 0.14)), fb: m == null ? 0 : spr(m - 0.1, 0.6, 20) }),
  mask: (a, m) => ({ ap: EO(seg(a, 0, 0.3)), mp: EIO(seg(m, 0, 0.45)), fa: 1 - eio(seg(m, 0, 0.25)), fb: eio(seg(m, 0.15, 0.5)) }),
};

export class Hints {
  el: HTMLElement;
  private A: HTMLElement | null = null;
  private B: HTMLElement | null = null;
  private digits: Digits[] = [];
  private vis = false; private tShow = 0; private tHide = -1; private tMorph = -1; private b = false; private bAtShow = false;
  private sz = [0, 0, 0, 0]; private dirty = true; private key = ''; private tmLen = 0; private prog = -1;

  constructor(layer: HTMLElement, public motion: Motion, dm: DigitMode, reduced: boolean) {
    const el = (this.el = document.createElement('div'));
    el.className = 'tip';
    el.innerHTML = RTIP;
    this.A = el.querySelector('.A');
    this.B = el.querySelector('.B');
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
    this.digits = [...el.querySelectorAll<HTMLElement>('.tm')].map((t) => new Digits(t, dm, reduced));
    layer.appendChild(el);
  }

  private q(s: string) { return this.el.querySelectorAll<HTMLElement>(s); }

  private fill(s: HintIn) {
    const key = [s.title, s.artist, s.cover, s.copy, s.icon].join('\u0001');
    if (key !== this.key) {
      this.key = key;
      this.dirty = true;
      this.q('.cp').forEach((e) => (e.textContent = s.copy));
      this.q('.ti').forEach((e) => (e.textContent = s.title));
      this.q('.ar').forEach((e) => (e.textContent = s.artist));
      this.q('.dot').forEach((e) => (e.style.display = s.artist ? '' : 'none'));
      this.q('.cv').forEach((e) => (e.style.backgroundImage = s.cover ? `url("${s.cover.replace(/"/g, '%22')}")` : ''));
      this.el.classList.toggle('icon', s.icon);
    }
    const tm = mmss(s.pos);
    if (tm.length !== this.tmLen) { this.tmLen = tm.length; this.dirty = true; }
    for (const d of this.digits) d.set(tm);
    this.el.classList.toggle('paused', s.paused);
    this.el.classList.toggle('b', this.b);
    const p = s.dur > 0 ? clamp(s.pos / s.dur) : 0;
    if (Math.abs(p - this.prog) > 1e-4) {
      this.prog = p;
      this.q('.rp').forEach((e) => e.setAttribute('stroke-dasharray', `${RC * p} ${RC}`));
    }
  }

  /** Draws one frame; true while it is still animating. */
  update(t: number, s: HintIn): boolean {
    if (s.want && !this.vis && this.tHide < 0) {
      this.vis = true; this.tShow = t; this.b = this.bAtShow = s.b; this.tMorph = -1; this.key = ''; this.dirty = true;
      this.el.style.display = 'block';
    }
    if (this.vis && this.tHide < 0 && (!s.want || (!s.b && this.b))) this.tHide = t;
    if (this.tHide >= 0 && t - this.tHide >= 0.2) {
      this.tHide = -1; this.vis = false; this.el.style.display = 'none';
      return s.want;
    }
    if (!this.vis) return false;
    if (this.tHide < 0 && s.b && !this.b) { this.b = true; this.tMorph = t; this.key = ''; }
    this.fill(s);
    const ta = t - this.tShow, tm = this.b ? (this.tMorph < 0 ? 9 : t - this.tMorph) : null;
    const op = this.tHide >= 0 ? 1 - (t - this.tHide) / 0.2 : 1;
    this.box(s, ta, tm, op);
    return this.tHide >= 0 || ta < 2.2 || (tm != null && tm < 1.3);
  }

  private box(s: HintIn, ta: number, tm: number | null, op: number) {
    const A = this.A!, B = this.B!, st = this.el.style, mo = this.motion, red = s.reduced;
    const c = CURVES[red ? 'rise' : mo](ta, tm);
    if (!this.b) { c.mp = 0; c.fa = 1; c.fb = 0; }
    if (this.dirty) { this.sz = [A.offsetWidth, A.offsetHeight, B.offsetWidth, B.offsetHeight]; this.dirty = false; }
    const [wa, ha, wb, hb] = this.sz;
    const w = mix(wa, wb, c.mp), h = mix(ha, hb, c.mp), [ax, ay] = s.anchor;
    const x = clamp(ax - w / 2, s.vp[0], Math.max(s.vp[0], s.vp[1] - w)), y = s.flip ? ay + 24 : ay - 24 - h;
    const ox = clamp(ax - x, 36, w - 36), oy = s.flip ? -18 : h + 18;
    (this.el.firstElementChild as HTMLElement).style.left = ox - 20 + 'px';
    this.el.classList.toggle('flip', s.flip);
    let o = c.ap, tf = '', fl = '', cp = '';
    if (!red) switch (mo) {
      case 'rise': tf = `translateY(${(1 - c.ap) * 12}px) scale(${0.94 + 0.06 * c.ap})`; break;
      case 'stagger': tf = `scale(${0.96 + 0.04 * c.ap})`; break;
      case 'bloom': tf = `scale(${0.9 + 0.1 * c.ap})`; fl = c.ap < 1 ? `blur(${(1 - c.ap) * 10}px)` : ''; break;
      case 'spring': tf = `scale(${0.86 + 0.14 * c.ap})`; o = clamp(c.ap * 3); break;
      case 'mask': o = 1; cp = c.ap < 1 ? `circle(${c.ap * Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) + 1}px at ${ox}px ${oy}px)` : ''; break;
    }
    Object.assign(st, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', opacity: String(o * op), transform: tf, transformOrigin: `${ox}px ${oy}px`, filter: fl, clipPath: cp });
    A.style.left = (w - wa) / 2 + 'px'; A.style.top = (h - ha) / 2 + 'px';
    B.style.left = (w - wb) / 2 + 'px'; B.style.top = (h - hb) / 2 + 'px';
    this.layers(c, tm, wb, red);
  }

  private layers(c: Curves, tm: number | null, wb: number, red: boolean) {
    const A = this.A!.style, B = this.B!.style, mo = red ? 'fade' : this.motion;
    A.opacity = String(clamp(c.fa)); B.opacity = String(clamp(c.fb));
    A.filter = A.transform = B.filter = B.transform = '';
    (B as any).webkitMaskImage = B.maskImage = '';
    if (mo === 'rise') { A.filter = c.fa < 1 ? `blur(${(1 - c.fa) * 6}px)` : ''; A.transform = `scale(${0.96 + 0.04 * c.fa})`; B.transform = `translateY(${(1 - c.fb) * 8}px)`; }
    else if (mo === 'bloom') { A.transform = `scale(${0.9 + 0.1 * c.fa})`; A.filter = c.fa < 1 ? `blur(${(1 - c.fa) * 6}px)` : ''; B.transform = `scale(${0.9 + 0.1 * c.fb})`; B.filter = c.fb < 1 ? `blur(${(1 - c.fb) * 6}px)` : ''; }
    else if (mo === 'spring') { A.transform = `scale(${0.86 + 0.14 * c.fa})`; B.transform = `scale(${0.86 + 0.14 * c.fb})`; B.opacity = String(clamp(c.fb * 3)); }
    else if (mo === 'mask') { B.opacity = this.b ? '1' : '0'; const X = c.fb * (wb + 56); (B as any).webkitMaskImage = B.maskImage = c.fb < 1 ? `linear-gradient(90deg,#000 ${X - 56}px,transparent ${X}px)` : ''; }
    if (mo === 'stagger') {
      B.opacity = this.b ? '1' : '0';
      [...this.B!.children].forEach((ch, i) => {
        const f = tm == null ? 0 : EO(seg(tm, 0.14 + 0.05 * i, 0.44 + 0.05 * i)), s = (ch as HTMLElement).style;
        s.opacity = String(f); s.transform = `translateY(${(1 - f) * 10}px)`; s.filter = f < 1 ? `blur(${(1 - f) * 3}px)` : '';
      });
    }
  }
}
