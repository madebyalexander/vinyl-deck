export interface Player {
  kind: 'audio';
  ready(): Promise<void>;
  play(at?: number): Promise<void>;
  pause(fade?: boolean): Promise<void>;
  seek(t: number): void;
  readonly time: number;
  readonly duration: number;
  onended: () => void;
  unlock(): void;
  destroy(): void;
}

function ramp(a: HTMLAudioElement, d: number) {
  return new Promise<void>((res) => {
    const t0 = performance.now(), v0 = a.volume;
    const step = () => { const p = Math.min(1, (performance.now() - t0) / (d * 1000)); a.volume = v0 * (1 - p); p < 1 ? setTimeout(step, 16) : res(); };
    step();
  });
}

/** An <audio> element: fades out over 0.15 s on pause, resumes at the same spot. */
export class AudioPlayer implements Player {
  kind = 'audio' as const;
  a = new Audio();
  live = false;
  gain = 1; // the volume attribute, 0–1
  onended = () => {};
  constructor() {
    this.a.preload = 'metadata';
    this.a.addEventListener('ended', () => { this.live = false; this.onended(); });
  }
  setGain(v: number) { this.gain = v; if (this.live) this.a.volume = v; }
  set src(url: string) { if (this.a.getAttribute('src') !== url) { this.a.src = url; } }
  ready() {
    const a = this.a;
    a.preload = 'auto';
    return new Promise<void>((res, rej) => {
      if (a.readyState >= 3) return res();
      const ok = () => { off(); res(); }, bad = () => { off(); rej(a.error || new Error('Audio failed to load')); };
      const off = () => { a.removeEventListener('canplay', ok); a.removeEventListener('error', bad); };
      a.addEventListener('canplay', ok);
      a.addEventListener('error', bad);
      if (a.readyState === 0) a.load();
    });
  }
  /** Called inside the click: a muted play() lets iOS Safari start the sound later, when the needle drops. */
  unlock() {
    const a = this.a;
    if (this.live || !a.getAttribute('src')) return;
    a.muted = true;
    a.play().then(() => { if (!this.live) a.pause(); a.muted = false; }, () => { a.muted = false; });
  }
  async play(at?: number) {
    const a = this.a;
    if (at != null) a.currentTime = at;
    a.volume = this.gain;
    a.muted = false;
    this.live = true;
    await a.play();
  }
  async pause(fade = true) {
    const a = this.a;
    this.live = false;
    if (fade && !a.paused) await ramp(a, 0.15);
    a.pause();
    a.volume = this.gain;
  }
  seek(t: number) { this.a.currentTime = t; }
  get time() { return this.a.currentTime || 0; }
  get duration() { return isFinite(this.a.duration) ? this.a.duration : 0; }
  destroy() { this.live = false; this.a.pause(); this.a.removeAttribute('src'); this.a.load(); }
}
