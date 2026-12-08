// Headless browser check: hover → click → playing → pause → resume → Media Session → Space/Esc → end → auto-return, reduced motion.
// Prints failures and one pass line (scripts/lib/check.cjs). Screenshots only when SHOTS names a folder.
const os = require('os'), fs = require('fs');
const { run } = require('./lib/check.cjs');
const { serve } = require('./serve.cjs');
const SHOTS = process.env.SHOTS || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLAY = async (pg) => {
  const c = await pg.evaluate(() => { const b = document.querySelector('vinyl-deck').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await pg.mouse.move(c[0], c[1], { steps: 2 }); await new Promise((r) => setTimeout(r, 250)); await pg.mouse.click(c[0], c[1]);
  await pg.waitForFunction(() => document.querySelector('vinyl-deck').state === 'playing', { timeout: 8000 });
};
serve(0).then(async (srv) => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    await run(async ({ open, ok }) => {
      const p = await open(base + '/tests/fixture.html', { w: 1280, h: 800 });
      const S = () => p.evaluate(() => {
        const d = document.querySelector('vinyl-deck'), r = d.shadowRoot, tip = r.querySelector('.tip'), cs = tip && getComputedStyle(tip);
        return { st: d.state, a: d.armA, z: d.armZ, w: d.omega, rec: d.recA, th: d.theta, t: d.currentTime, dur: d.duration, title: d.nowPlaying && d.nowPlaying.title,
          tip: !!tip && cs.display !== 'none' && +cs.opacity > 0.5, tipB: !!tip && tip.classList.contains('b'), tipPaused: !!tip && tip.classList.contains('paused'),
          copy: r.querySelector('.cp') && r.querySelector('.cp').textContent, ti: r.querySelector('.B .ti') && r.querySelector('.B .ti').textContent,
          imgs: r.querySelectorAll('.st img').length, aria: r.querySelector('.hit').getAttribute('aria-label') };
      });
      const until = async (f, ms = 8000) => { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await S(); if (f(s)) return s; await sleep(80); } return S(); };
      const near = (x, y, e = 0.05) => Math.abs(x - y) <= e;
      const box = await p.evaluate(() => { const r = document.querySelector('vinyl-deck').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: 'jpeg', quality: 85, captureBeyondViewport: false, clip: { x: box.x - 190, y: box.y - 110, width: box.w + 214, height: box.h + 110 } }); };

      let s = await until((s) => s.title === 'Low Tide' && s.imgs > 30);
      ok(s.title === 'Low Tide', 'ID3 title read from the mp3', s.title);
      ok(s.imgs > 30, 'deck layers built from the manifest', s.imgs);
      await p.keyboard.press('Space'); await sleep(300);
      ok((await S()).st === 'idle', 'Space does nothing when the deck is not focused');

      await p.mouse.move(cx, cy, { steps: 4 });
      s = await until((s) => s.st === 'hover' && near(s.a, 30.02, 0.1) && near(s.z, 10, 0.05), 3000);
      ok(s.st === 'hover' && near(s.a, 30.02, 0.1) && near(s.z, 10, 0.05), 'hover: arm swings to ready, lifted 10 mm', JSON.stringify([s.st, s.a, s.z]));
      ok(s.tip && s.copy === 'click to play', 'hover: «click to play» hint', JSON.stringify([s.tip, s.copy]));
      await shot('1-hover');

      await p.mouse.click(cx, cy);
      s = await until((s) => s.st !== 'hover', 1000);
      ok(s.st === 'loading', 'click → loading', s.st);
      s = await until((s) => s.st === 'playing', 7000);
      ok(s.st === 'playing', 'needle drops → playing', s.st);
      ok(near(s.rec, 1, 0.01) && near(s.w, 200, 1) && near(s.z, 0.2, 0.05), 'record on, 33⅓ rpm, needle down', JSON.stringify([s.rec, s.w, s.z]));
      ok(s.tipB && s.ti === 'Low Tide', 'ring hint: now playing', JSON.stringify([s.tipB, s.ti]));
      ok(/^Pause Low Tide/.test(s.aria), 'aria-label says Pause', s.aria);
      const ms = await p.evaluate(() => ({ h: ['play', 'pause', 'stop', 'seekto'].filter((k) => typeof __ms[k] === 'function'), t: navigator.mediaSession.metadata && navigator.mediaSession.metadata.title }));
      ok(ms.h.length === 4 && ms.t === 'Low Tide', 'Media Session: metadata + play/pause/stop/seekto handlers', JSON.stringify(ms));
      await sleep(1500);
      s = await S();
      ok(s.t > 1, 'audio time runs', s.t);
      await shot('2-playing');

      await p.mouse.click(cx, cy);
      s = await until((s) => s.st === 'paused' && s.z > 5.95, 1500);
      ok(s.st === 'paused' && s.z > 5.95, 'click → paused, needle lifts 6 mm in place', JSON.stringify([s.st, s.z, s.a]));
      ok(s.tipPaused, 'hint shows ▶ while paused');
      await sleep(900);
      s = await S();
      ok(s.w > 1, 'label still coasting ~1 s after pause', s.w);
      await sleep(1300);
      const s1 = await S(); await sleep(500); const s2 = await S();
      ok(s2.w < 0.5 && s1.t === s2.t && near(s2.a, s.a, 0.01), 'platter stops in ~2 s, time frozen, arm stays', JSON.stringify([s2.w, s1.t, s2.t]));
      await shot('3-paused');

      await p.mouse.click(cx, cy);
      s = await until((s) => s.st === 'playing', 2500);
      ok(s.st === 'playing' && near(s.z, 0.2, 0.05) && !s.tipPaused, 'click → resume: needle drops, pause icon back', JSON.stringify([s.st, s.z, s.tipPaused]));
      await sleep(700);
      ok((await S()).t > s2.t + 0.3, 'time continues from the same spot');
      const vol = await p.evaluate(async () => {
        const D = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume'), seen = [], d = document.querySelector('vinyl-deck'), t = () => new Promise((r) => setTimeout(r, 60));
        Object.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, get() { return D.get.call(this); }, set(v) { seen.push(v); D.set.call(this, v); } });
        d.setAttribute('volume', '40'); await t(); const sfx = d.sfx.vol;
        d.removeAttribute('volume'); await t();
        Object.defineProperty(HTMLMediaElement.prototype, 'volume', D);
        return { seen, sfx };
      });
      ok(vol.seen[0] === 0.4 && vol.seen[vol.seen.length - 1] === 0.15 && vol.sfx === undefined, 'volume="40": the music at 40 %, back to the default 15 % without it; deck sounds untouched', JSON.stringify(vol));
      const gp = await p.evaluate(async () => {
        const d = document.querySelector('vinyl-deck'), r = d.shadowRoot, t = () => new Promise((res) => setTimeout(res, 150)), top = (q) => r.querySelector(q).getBoundingClientRect().top;
        const deckTop = d.getBoundingClientRect().top, o = {};
        o.ring = top('.tip'); d.setAttribute('hint-gap', '80'); await t(); o.ring80 = top('.tip');
        d.setAttribute('hint-gap', '0'); await t(); o.ring0 = top('.tip'); o.arrow = Math.round(r.querySelector('.tip > i').getBoundingClientRect().bottom - deckTop);
        d.removeAttribute('hint-gap'); await t();
        return o;
      });
      ok(near(gp.ring80 - gp.ring, -60, 1.5) && gp.ring0 - gp.ring > 15 && gp.arrow <= 1, 'hint-gap: 80 lifts the ring tooltip 60 px above the default 20, 0 puts its arrow on the deck edge', JSON.stringify(gp));
      await sleep(400);

      await p.evaluate(() => __ms.pause());
      s = await until((s) => s.st === 'paused', 1500);
      ok(s.st === 'paused', 'Media Session pause handler');
      await p.evaluate(() => __ms.play());
      s = await until((s) => s.st === 'playing', 2500);
      ok(s.st === 'playing', 'Media Session play handler');

      await p.evaluate(() => document.querySelector('vinyl-deck').shadowRoot.querySelector('.hit').focus());
      await p.keyboard.press('Space');
      s = await until((s) => s.st === 'paused', 1500);
      ok(s.st === 'paused', 'Space (focused) pauses');
      await p.keyboard.press('Space');
      s = await until((s) => s.st === 'playing', 2500);
      ok(s.st === 'playing', 'Space (focused) resumes');
      await p.keyboard.press('Escape');
      s = await until((s) => s.st === 'ended', 1000);
      ok(s.st === 'ended', 'Esc stops', s.st);
      s = await until((s) => (s.st === 'hover' || s.st === 'idle') && s.rec === 0, 6000);
      ok((s.st === 'hover' || s.st === 'idle') && s.rec === 0, 'after stop: arm back, record gone', JSON.stringify([s.st, s.rec]));

      await p.mouse.click(cx, cy);
      s = await until((s) => s.st === 'playing', 7000);
      ok(s.st === 'playing', 'plays again');
      await p.mouse.move(5, 5);
      await p.evaluate(() => { const d = document.querySelector('vinyl-deck'); d.currentTime = d.duration - 1.2; });
      s = await until((s) => s.st === 'ended', 3500);
      ok(s.st === 'ended', 'track end → ended');
      s = await until((s) => s.st === 'idle' && s.rec === 0 && near(s.a, 0, 0.05) && near(s.z, 1.82, 0.05), 9000);
      ok(s.st === 'idle' && s.rec === 0 && near(s.a, 0, 0.05), 'lock groove, then auto-return: arm on its rest, empty deck', JSON.stringify([s.st, s.rec, s.a, s.z]));
      const ev = await p.evaluate(() => ({ e: __ev.filter((x) => x[0] === 'error'), ended: __ev.some((x) => x[0] === 'ended') }));
      ok(ev.ended, '«ended» event');
      ok(ev.e.length === 0, 'no error events', JSON.stringify(ev.e));
      await p.close();

      const q = await open(base + '/tests/fixture.html', { w: 1280, h: 800, reduced: true });
      await q.waitForFunction(() => { const d = document.querySelector('vinyl-deck'); return d.nowPlaying && d.shadowRoot.querySelectorAll('.st img').length > 30; });
      await q.mouse.click(cx, cy);
      await q.waitForFunction(() => document.querySelector('vinyl-deck').state === 'playing', { timeout: 6000 }).catch(() => {});
      const r1 = await q.evaluate(() => document.querySelector('vinyl-deck').theta); await sleep(400);
      const r2 = await q.evaluate(() => [document.querySelector('vinyl-deck').state, document.querySelector('vinyl-deck').theta]);
      ok(r2[0] === 'playing' && r1 === r2[1], 'reduced motion: plays without spinning', JSON.stringify([r1, r2]));
      await q.close();

      // sizes 60 / 100 / 400: below 180 the hint keeps the 180 px scale and sits on the deck; click at 60 → now playing over the deck
      const z = await open(base + '/tests/fixture.html', { w: 1280, h: 800 });
      await z.waitForFunction(() => { const d = document.querySelector('vinyl-deck'); return d.nowPlaying && d.shadowRoot.querySelectorAll('.st img').length > 30; });
      const zs = {}, bad = [];
      for (const size of [60, 100, 400]) {
        await z.evaluate((v) => document.querySelector('vinyl-deck').setAttribute('size', String(v)), size); await sleep(300);
        const D = await z.evaluate(() => { const b = document.querySelector('vinyl-deck').getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width }; });
        const zc = [D.l + D.w / 2, (D.t + D.b) / 2];
        let clip = null;
        for (const h of ['ring']) {
          await z.mouse.move(5, 5); await sleep(350); await z.mouse.move(zc[0], zc[1], { steps: 3 }); await sleep(1200);
          const g = await z.evaluate(() => {
            const r = document.querySelector('vinyl-deck').shadowRoot, R = (q) => { const b = r.querySelector(q).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, x: (b.left + b.right) / 2 }; };
            return { tip: R('.tip'), arrow: R('.tip>i'), u: parseFloat(r.querySelector('.hl').style.transform.slice(6)), fs: parseFloat(getComputedStyle(r.querySelector('.cp')).fontSize), b: r.querySelector('.tip').classList.contains('b') };
          });
          clip = clip || { x: Math.floor(g.tip.l) - 24, y: Math.floor(g.tip.t) - 24, width: Math.ceil(g.tip.r - g.tip.l) + 48, height: Math.ceil(D.t - g.tip.t) + 30 };
          if (SHOTS) await z.screenshot({ path: `${SHOTS}/size${size}-${h}.jpg`, type: 'jpeg', quality: 90, clip: { x: Math.max(0, D.l - 260), y: Math.max(0, D.t - 200), width: 1280 - Math.max(0, D.l - 260), height: 800 - Math.max(0, D.t - 200) } });
          const gap = D.t - g.arrow.b, px = g.fs * g.u, u = Math.max(size, 180) / 686;
          zs[size + h] = { gap: +gap.toFixed(1), px: +px.toFixed(1), ax: Math.round(g.arrow.x - D.l) };
          if (Math.abs(g.u - u) > 1e-4 || g.arrow.x < D.l || g.arrow.x > D.r || gap < 12 || gap > 26 || px < 13 || g.b) bad.push(size + h);
        }
      }
      ok(!bad.length, 'sizes 60/100/400: the hint keeps the 180 px scale below 180 (text ≥ 13 px), the arrow sits over the deck ~20 px above it', JSON.stringify({ bad, zs }));
      await z.evaluate(() => document.querySelector('vinyl-deck').setAttribute('size', '60')); await sleep(300);
      const z60 = await z.evaluate(() => { const b = document.querySelector('vinyl-deck').getBoundingClientRect(); return [b.left + b.width / 2, (b.top + b.bottom) / 2, b.left, b.right]; });
      await z.mouse.click(z60[0], z60[1]);
      await z.waitForFunction(() => document.querySelector('vinyl-deck').state === 'playing', { timeout: 7000 }).catch(() => {});
      await sleep(900);
      const c60 = await z.evaluate(() => { const d = document.querySelector('vinyl-deck'), r = d.shadowRoot, tip = r.querySelector('.tip'), a = r.querySelector('.tip>i').getBoundingClientRect();
        return { st: d.state, b: tip.classList.contains('b'), w: Math.round(tip.getBoundingClientRect().width), ax: (a.left + a.right) / 2 }; });
      ok(c60.st === 'playing' && c60.b && c60.ax > z60[2] && c60.ax < z60[3], 'size 60: click plays, the pill turns into now playing over the deck', JSON.stringify(c60));
      await z.close();

      // ——— demo page: floating panel, bare top bar, themes, every control live, XL deck not upscaled, stacked under 900 px ———
      const ready = (pg) => pg.waitForFunction(() => { const e = document.querySelector('#deck'), im = e && e.shadowRoot && [...e.shadowRoot.querySelectorAll('.st img')];
        return im && im.length > 30 && im.every((i) => i.complete) && e.nowPlaying; }, { timeout: 20000 }).catch(() => {});
      for (const [w, h, dpr] of [[1440, 900, 2], [1280, 800, 2], [2340, 1276, 1]]) {
        const g = await open(base + '/demo/', { w, h, dpr, dark: true }); // the page follows prefers-color-scheme on first load
        await ready(g);
        for (const corner of ['bottom-right', 'top-left']) { // deck + hint centred in the canvas, whatever the corner
          await g.evaluate((v) => { const b = document.querySelector(`[data-k=corner][data-v=${v}]`); b && b.click(); }, corner); await sleep(150);
          const c = await g.evaluate(() => { const C = document.querySelector('#canvas').getBoundingClientRect(), D = document.querySelector('#deck').getBoundingClientRect(), hh = Math.max(D.width, 180) * (0.37 - 40 / 260) + __demo.S['hint-gap'] * __demo.Z, top = /^top/.test(document.querySelector('#deck').getAttribute('corner'));
            const g0 = top ? D.top : D.top - hh, g1 = top ? D.bottom + hh : D.bottom;
            return { dx: (D.left + D.right) / 2 - (C.left + C.right) / 2, dy: (g0 + g1) / 2 - (C.top + C.bottom) / 2 }; });
          ok(Math.abs(c.dx) <= 2 && Math.abs(c.dy) <= 3, `demo ${w}×${h}: deck centred in the canvas (${corner})`, c);
        }
        await g.evaluate(() => { const b = document.querySelector('[data-k=corner][data-v=bottom-right]'); b && b.click(); }); await sleep(150);
        const m = await g.evaluate(() => {
          const P = document.querySelector('#panel').getBoundingClientRect(), pcs = getComputedStyle(document.querySelector('#panel')), b = getComputedStyle(document.querySelector('#bar'));
          const e = document.querySelector('#deck'), st = e.shadowRoot.querySelector('.st'), k = st.getBoundingClientRect().width / st.offsetWidth, D = e.getBoundingClientRect();
          const imgs = [...e.shadowRoot.querySelectorAll('.st img')], dpr = devicePixelRatio;
          const px = (i) => i.naturalWidth * (/@2x\.webp$/.test(i.currentSrc) ? 2 : 1); // naturalWidth is density-corrected for srcset x candidates
          const up = imgs.filter((i) => px(i) < i.offsetWidth * k * dpr - 1).map((i) => i.currentSrc.split('/').pop());
          return { ins: [innerWidth - P.right, P.top, innerHeight - P.bottom], rad: pcs.borderTopLeftRadius, bw: pcs.borderTopWidth, psh: pcs.boxShadow, scroll: getComputedStyle(document.querySelector('#opts')).overflowY,
            bar: [b.backgroundColor, b.backgroundImage, b.borderTopWidth, b.borderBottomWidth, b.borderLeftWidth, b.borderRightWidth, b.boxShadow],
            dw: D.width, z: parseFloat((document.querySelector('#zoom').title.match(/at ([\d.]+)×/) || [])[1]), dRight: D.right, dTop: D.top, pLeft: P.left, k, up, xl: imgs.length > 30 && imgs.every((i) => /graphite-xl\/.+\.webp$/.test(i.currentSrc)) };
        });
        ok(m.ins.every((v) => v >= 12 && v <= 16), `${w}×${h}: panel inset 12–16 px from the window edges`, JSON.stringify(m.ins));
        ok(parseFloat(m.rad) >= 12 && parseFloat(m.rad) <= 14 && /^0px$/.test(m.bw) && /0px 0px 0px 0\.5px/.test(m.psh) && m.scroll === 'auto', `${w}×${h}: panel radius, hairline, scrolls inside`, JSON.stringify([m.rad, m.bw, m.psh, m.scroll]));
        ok(m.bar[0] === 'rgba(0, 0, 0, 0)' && m.bar[1] === 'none' && m.bar.slice(2, 6).every((v) => v === '0px') && m.bar[6] === 'none', `${w}×${h}: top bar has no fill and no border`, JSON.stringify(m.bar));
        ok(m.z <= 2 && near(m.dw, 200 * m.z, 1) && m.dRight <= m.pLeft && m.dTop >= 56, `${w}×${h}: default size 200 shown at the zoom (≤ 200 %), clear of the panel and the top bar`, JSON.stringify([m.dw, m.z, m.dRight, m.pLeft, m.dTop]));
        ok(m.xl && m.up.length === 0 && m.k <= 1, `${w}×${h} @${dpr}x: XL deck images not upscaled`, JSON.stringify([m.xl, m.k, m.up.slice(0, 3)]));
        if (w === 1440) {
          // the hint stays on the canvas
          await g.mouse.move(m.dRight - m.dw / 2, m.dTop + m.dw * 0.3, { steps: 4 }); await sleep(900);
          const t = await g.evaluate(() => { const r = document.querySelector('#deck').shadowRoot.querySelector('.tip'); const R = r && r.getBoundingClientRect(); return R && [R.top, R.right, document.querySelector('#panel').getBoundingClientRect().left]; });
          ok(t && t[0] >= 40 && t[1] <= t[2], 'hint shows on the canvas, under the top bar items and clear of the panel', JSON.stringify(t));
          if (SHOTS) await g.screenshot({ path: `${SHOTS}/demo-dark.jpg`, type: 'jpeg', quality: 82 });
          await g.mouse.move(5, 300);
          // theme toggle
          const th = await g.evaluate(async () => {
            const bg = () => getComputedStyle(document.body).backgroundColor, out = [document.documentElement.dataset.theme, bg()];
            document.querySelector('[data-theme-set=light]').click(); await new Promise((r) => setTimeout(r, 350));
            out.push(document.documentElement.dataset.theme, bg(), getComputedStyle(document.querySelector('#panel')).backgroundColor, localStorage.getItem('vd-theme'));
            return out;
          });
          ok(th[0] === 'dark' && th[1] === 'rgb(13, 13, 13)' && th[2] === 'light' && th[3] === 'rgb(239, 239, 239)' && th[4] === 'rgb(255, 255, 255)' && th[5] === 'light', 'theme toggle: dark → light, remembered', JSON.stringify(th));
          await sleep(300);
          if (SHOTS) await g.screenshot({ path: `${SHOTS}/demo-light.jpg`, type: 'jpeg', quality: 82 });
          // every control changes the component and the code
          const bad = await g.evaluate(async () => {
            const e = document.querySelector('#deck'), P = document.querySelector('#opts'), tick = () => new Promise((r) => setTimeout(r, 30));
            const snap = () => JSON.stringify([e.getAttributeNames().sort().map((a) => [a, e.getAttribute(a)]), e.getAttribute('style'), document.querySelector('#code').textContent]);
            const fail = [], vis = (el) => !el.closest('[hidden]');
            const tryOne = async (el, name, act) => {
              const a = snap(), zA = document.querySelector('#zoom').title; act(); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await tick();
              const b = JSON.parse(snap()), A = JSON.parse(a);
              const same = JSON.stringify([b[0], b[1]]) === JSON.stringify([A[0], A[1]]), codeOnly = /^o[xy] /.test(name), zoomed = /^size /.test(name) && document.querySelector('#zoom').title !== zA;
              if (same && !codeOnly && !zoomed) fail.push(name + ': component unchanged'); // offsets go to the code only (the deck stays centred); a bigger size zooms the canvas out
              if (b[2] === A[2]) fail.push(name + ': code unchanged');
            };
            let n = 0;
            const all = async () => {
              for (const el of [...P.querySelectorAll('[data-k]')]) {
                const k = el.dataset.k; if (!vis(el) || el.disabled || k === 'source') continue;
                if (el.dataset.v !== undefined) { if (el.getAttribute('aria-checked') !== 'true') { n++; await tryOne(el, `${k}=${el.dataset.v}`, () => el.click()); } }
                else if (el.classList.contains('tg')) { n++; await tryOne(el, k, () => el.click()); }
                else if (el.tagName === 'SELECT') { n++; await tryOne(el, k, () => { el.value = el.options[el.options.length - 1].value; }); }
                else if (el.type === 'number' || el.type === 'range') { n++; await tryOne(el, `${k} ${el.type}`, () => { el.value = String(Math.round((+el.min + +el.max) / 2 / +el.step) * +el.step + +el.step * (el.type === 'range' ? 3 : 2)); }); }
                else { n++; await tryOne(el, k, () => { el.value = el.dataset.k === 'spotify' ? 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' : 'Test ' + k; }); }
              }
            };
            await all();
            const t = P.querySelector('[data-show=spotify] input[data-k]'); n++; await tryOne(t, t.dataset.k, () => { t.value = 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b'; }); // a second link, other than the one all() typed
            return [n, fail];
          });
          ok(bad[1].length === 0 && bad[0] >= 18, `every panel control changes the component and the code (${bad[0]} controls)`, JSON.stringify(bad[1]));
          // Shadow switch: off hides the floor shadow and the hints' drop shadows and puts shadow="off" in the code
          const sh = await g.evaluate(async () => {
            const e = document.querySelector('#deck'), t = document.querySelector('#opts .tg[data-k=shadow]'), tick = () => new Promise((r) => setTimeout(r, 60));
            const st = () => { const r = e.shadowRoot, fl = r.querySelector('.fl'), tip = r.querySelector('.tip'); return [e.getAttribute('shadow'), fl ? getComputedStyle(fl).display : 'missing', fl ? getComputedStyle(fl).filter : '', tip ? getComputedStyle(tip).boxShadow : 'none', /shadow="off"/.test(document.querySelector('#code').textContent)]; };
            if (!t) return null;
            if (e.getAttribute('shadow') === 'off') { t.click(); await tick(); }
            const on = st(); t.click(); await tick(); const off = st(); t.click(); await tick();
            return { on, off, back: st() };
          });
          ok(sh && sh.on[0] === null && sh.on[1] === 'block' && /blur/.test(sh.on[2]) && !sh.on[4] && sh.off[0] === 'off' && sh.off[1] === 'none' && !/px \d+px \d+px/.test(sh.off[3]) && sh.off[4] && sh.back[1] === 'block',
            'Shadow switch: off hides the floor and hint shadows, code gets shadow="off"', JSON.stringify(sh));
          // Spotify: the link plays the same song's iTunes preview in our pill; no embed, no iframe; no match → «track not found»
          const sp = await g.evaluate(async () => {
            const e = document.querySelector('#deck'), t = () => new Promise((r) => setTimeout(r, 100));
            for (const k of ['title', 'artist']) { const i = document.querySelector(`#opts input[data-k=${k}]`); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }
            for (let i = 0; i < 80 && !/apple|itunes/.test((e.nowPlaying && e.nowPlaying.src) || ''); i++) await t();
            const m = e.nowPlaying, r = { src: m && m.src, title: m && m.title, frames: e.shadowRoot.querySelectorAll('iframe').length + document.querySelectorAll('iframe').length };
            e.setAttribute('spotify', 'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAAA');
            for (let i = 0; i < 60 && !e.missing; i++) await t();
            r.missing = e.missing;
            const L = document.querySelector('#opts input[data-k=spotify]'); L.value = 'https://open.spotify.com/track/6LxSe8YmdPxy095Ux6znaQ'; L.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            for (let i = 0; i < 60 && e.missing; i++) await t();
            r.after = e.missing;
            return r;
          });
          ok(/apple|itunes/.test(sp.src || '') && sp.title && sp.frames === 0, 'Spotify link → the same song\'s iTunes preview, no embed', JSON.stringify(sp));
          ok(sp.missing === true && sp.after === false, 'Spotify link with no match → «track not found», cleared by the next link', JSON.stringify(sp));
          // Code tabs: HTML | Framer; Copy (panel and top bar) copies the active tab; the Framer code takes the current options as its defaults
          const ct = await g.evaluate(async () => {
            const $ = (s) => document.querySelector(s), tick = () => new Promise((r) => setTimeout(r, 40)), o = {};
            let copied = null; navigator.clipboard.writeText = async (t) => { copied = t; };
            const copy = async (sel) => { copied = null; $(sel).click(); await tick(); return copied; };
            o.tabs = [...document.querySelectorAll('[data-code]')].map((t) => [t.textContent.trim(), t.getAttribute('role'), t.getAttribute('aria-selected')]);
            o.html = $('#code').textContent.startsWith('<script type="module"') && (await copy('.code [data-copy]')) === __demo.code;
            $('[data-code=framer]').click(); await tick();

            const sz = $('input[type=range][data-k=size]'); sz.value = '300'; sz.dispatchEvent(new Event('input', { bubbles: true }));
            await tick();
            const f = __demo.framer, m = /const DEFAULTS = (\{[\s\S]*?\n\})/.exec(f), D = m && Function('return ' + m[1])(), S = __demo.S;
            o.defaults = !!D && !('corner' in D) && !('offsetX' in D) && !('finish' in D) && D.volume === S.volume && !('hint' in D) && D.size === 300 && D.sound === S.sound && D.playIcon === S['play-icon']
              && D.hintMotion === S['hint-motion'] && D.clickSound === S['click-sound'] && D.label === S.label && D.shadow === S.shadow && D.source === S.source && D.theme === document.documentElement.dataset.theme;
            o.shown = $('#code').textContent === f && /addPropertyControls\(VinylDeck/.test(f) && $('[data-code=framer]').getAttribute('aria-selected') === 'true' && $('[data-code=html]').getAttribute('aria-selected') === 'false';
            o.copy = [(await copy('.code [data-copy]')) === f, (await copy('.bar [data-copy]')) === f];
            $('[data-code=html]').click(); await tick();
            o.back = (await copy('.bar [data-copy]')) === __demo.code && $('#code').textContent.startsWith('<script') && !$('#opts').hidden;
            return { o, f };
          });
          ok(JSON.stringify(ct.o.tabs) === JSON.stringify([['HTML', 'tab', 'true'], ['Framer', 'tab', 'false']]) && ct.o.html, 'code tabs HTML | Framer, HTML first and copied', JSON.stringify(ct.o));
          ok(ct.o.shown && ct.o.defaults, 'Framer tab: the code component, with the current options as its defaults', JSON.stringify(ct.o));
          ok(ct.o.copy.every(Boolean) && ct.o.back, 'Copy and the top-bar Copy code copy the active tab', JSON.stringify(ct.o));
          let tsxOk; try { require('esbuild').transformSync(ct.f, { loader: 'tsx' }); tsxOk = true; } catch (e) { tsxOk = e.message.split('\n').slice(0, 3).join(' '); }
          ok(tsxOk === true, 'the generated Framer code parses as TSX', tsxOk);
          // Link field: the paste button puts the clipboard text in the link and applies it
          const ps = await g.evaluate(async () => {
            const $ = (s) => document.querySelector(s), tick = () => new Promise((r) => setTimeout(r, 60));
            const b = $('[data-show=spotify] [data-paste]'), url = 'https://open.spotify.com/track/7qiZfU4dY1lWllzX7mPBI3';
            navigator.clipboard.readText = async () => '  ' + url + ' ';
            b.click(); await tick();
            const good = __demo.S.spotify === url && $('[data-show=spotify] input[data-k=spotify]').value === url && __demo.code.includes(url);
            navigator.clipboard.readText = async () => { throw new Error('denied'); };
            b.click(); await tick();
            return { shown: !!b && b.offsetWidth > 0, label: b && b.getAttribute('aria-label'), good, fallback: document.activeElement === $('[data-show=spotify] input[data-k=spotify]') };
          });
          ok(ps.shown && ps.label === 'Paste link' && ps.good && ps.fallback, 'Link field paste button fills and applies the link; a blocked clipboard focuses the field', JSON.stringify(ps));
          // Space: plays and pauses from anywhere on the page, also after a click on a control; not while typing in a field
          await g.evaluate(() => { const d = document.querySelector('#deck'); d.__n = 0; d.__t = d.toggle; d.toggle = () => { d.__n++; }; document.activeElement?.blur(); });
          const sp1 = async () => { await g.keyboard.press('Space'); return g.evaluate(() => document.querySelector('#deck').__n); };
          const spc = { body: await sp1() };
          await g.click('[data-call=stop]'); spc.afterClick = await sp1();
          await g.focus('#opts input[data-k=title]'); spc.typing = await sp1();
          await g.evaluate(() => { const d = document.querySelector('#deck'); d.toggle = d.__t; document.activeElement?.blur(); });
          ok(spc.body === 1 && spc.afterClick === 2 && spc.typing === 2, 'Space plays and pauses from the page and after a click on a control, not in a text field', JSON.stringify(spc));
        }
        await g.close();
      }
      const n = await open(base + '/demo/', { w: 820, h: 900 });
      await ready(n);
      const sk = await n.evaluate(() => { const c = document.querySelector('#canvas').getBoundingClientRect(), p = document.querySelector('#panel').getBoundingClientRect(), d = document.querySelector('#deck').getBoundingClientRect();
        return [p.top >= c.bottom, p.width > 700, d.right <= c.right + 1 && d.left >= -1, document.documentElement.scrollWidth <= innerWidth]; });
      ok(sk.every(Boolean), 'under 900 px: canvas above, panel below, no sideways scroll', JSON.stringify(sk));
      await n.close();
      const th = await open(base + '/demo/', { w: 1280, h: 800, dark: true });
      await ready(th);
      const TH = () => th.evaluate(() => { const g = document.getElementById('theme').getBoundingClientRect();
        return { t: document.documentElement.dataset.theme, b: [...document.querySelectorAll('#theme button')].map((b) => { const r = b.getBoundingClientRect();
          return [b.dataset.themeSet, b.getAttribute('aria-checked'), getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)', Math.round(r.left - g.left), Math.round(g.right - r.right), Math.round(r.top - g.top), Math.round(g.bottom - r.bottom)]; }) }; });
      const good = (m, t) => m.t === t && m.b.every((b) => b[2] === (b[0] === t)) && m.b[0][3] === m.b[1][4] && m.b.every((b) => b[5] === b[6]);
      const m1 = await TH();
      await th.click('[data-theme-set=light]'); await sleep(150); const m2 = await TH();
      await th.evaluate(() => { for (const b of document.querySelectorAll('#theme button')) b.setAttribute('aria-checked', String(b.dataset.themeSet === 'dark')); }); const m3 = await TH();
      await th.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await th.reload(); await ready(th); const m4 = await TH();
      ok(good(m1, 'dark') && m1.b[1][1] === 'true' && good(m2, 'light') && m2.b[0][1] === 'true' && good(m3, 'light') && good(m4, 'light') && m4.b[0][1] === 'true',
        'theme switch: first load follows prefers-color-scheme; the highlight follows the page theme and sits centred', JSON.stringify([m1, m2, m3, m4]));
      const sec = await th.evaluate(() => Object.fromEntries([...document.querySelectorAll('#opts .sec')].map((s) => [s.querySelector('.sh').textContent.trim(), [...s.querySelectorAll('.row.r .l')].map((l) => l.textContent)])));
      ok(String(sec.Music) === 'Volume' && !sec.Sound.includes('Volume') && String(sec.Shadow) === 'Shadow' && !sec.Deck.includes('Shadow') && sec.Hint.includes('Gap'),
        'panel: Music (track volume) and Shadow are their own sections; Gap sits under Hint', JSON.stringify(sec));
      const hg = await th.evaluate(async () => { const r = document.querySelector('[data-k="hint-gap"]'), d = document.querySelector('#deck');
        r.value = 70; r.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((res) => setTimeout(res, 100));
        return { attr: d.getAttribute('hint-gap'), code: document.querySelector('#code').textContent.includes('hint-gap="70"'), vol: document.querySelector('[data-k="volume"]').value, vattr: d.getAttribute('volume') }; });
      ok(hg.attr != null && hg.code && hg.vol === '15' && hg.vattr === null, 'demo: the Gap slider sets hint-gap (the code shows hint-gap="70"); Volume starts at 15 with no attribute', JSON.stringify(hg));
      await th.close();
    }, { allowErrors: !!process.env.ALLOW_NET_ERRORS });
  } finally { srv.close(); }
});
