export const CSS = `
:host{position:fixed;right:var(--ox);bottom:var(--oy);z-index:2147483000;display:block;width:var(--w);height:var(--h);-webkit-tap-highlight-color:transparent;--vd-label-brightness:.7}
:host([corner=bottom-left]){right:auto;left:var(--ox)}
:host([corner=top-right]){bottom:auto;top:var(--oy)}
:host([corner=top-left]){right:auto;bottom:auto;left:var(--ox);top:var(--oy)}
:host([corner=inline]),:host([corner=static]){position:relative;right:auto;bottom:auto;left:auto;top:auto;display:inline-block;vertical-align:bottom;z-index:auto}
:host([hidden]){display:none}
.w{position:absolute;inset:0}
.st{position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;user-select:none}
.st>*,.arm>img{position:absolute;left:0;top:0;-webkit-user-drag:none}
.fl{border-radius:50%;background:rgba(0,0,0,.2)}
.rec{transform-origin:0 0;visibility:hidden}
.rec>*{position:absolute;left:0;top:0}
.lb{border-radius:50%;background:#1d1d1f center/cover no-repeat;filter:brightness(var(--vd-label-brightness))}
.gh{opacity:0;transform-origin:50% 50%}
.sh{mix-blend-mode:screen;opacity:0}
.arm{inset:0;isolation:isolate}
.arm>img{opacity:0;mix-blend-mode:plus-lighter}
.hit{position:absolute;left:0;top:0;width:var(--w);height:var(--h);margin:0;padding:0;border:0;background:none;cursor:pointer;border-radius:14px;outline:none;color:inherit;font:inherit}
.hit:focus-visible{box-shadow:0 0 0 2px #fff,0 0 0 4px #0A84FF}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.hl{position:absolute;left:0;top:0;width:688px;height:444px;transform-origin:0 0;pointer-events:none;color:#fff;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;font-synthesis:none}
.tip{position:absolute;left:0;top:0;background:#0B0B0C;border-radius:36px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.tip>i{position:absolute;bottom:-18px;width:40px;height:40px;background:#0B0B0C;border-radius:5px;transform:rotate(45deg)}
.tip.flip>i{bottom:auto;top:-18px}
.clip{position:absolute;inset:0;overflow:hidden;border-radius:inherit}
.lay{position:absolute;left:0;top:0;display:flex;align-items:center;white-space:nowrap}
.A{padding:30px 48px;font-size:52px;font-weight:500;letter-spacing:-.01em;line-height:1.2}
.pi{display:none;flex:none;width:.664em;height:.73em;margin-right:.28em;fill:currentColor;stroke:currentColor;stroke-width:2.2;stroke-linejoin:round}
.icon .pi{display:block}
.B{gap:26px;padding:22px 24px 22px 22px}
.cv{width:96px;height:96px;border-radius:16px;flex:none;background:#2a2a2d center/cover no-repeat}
.tx{display:flex;flex-direction:column;min-width:0}
.ti{display:block;font-size:46px;font-weight:600;letter-spacing:-.015em;line-height:1.1;max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tx s{display:block;text-decoration:none;font-size:36px;font-weight:500;color:rgba(255,255,255,.58);line-height:1.15;margin-top:4px;max-width:520px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ring{width:88px;height:88px;flex:none;margin-left:6px}
.rt{fill:none;stroke:rgba(255,255,255,.2);stroke-width:5}
.rp{fill:none;stroke:#fff;stroke-width:5;stroke-linecap:round}
.ring g{fill:#fff}
.gy path{stroke:#fff;stroke-width:2.2;stroke-linejoin:round}
.gy,.paused .gz{display:none}
.paused .gy{display:inline}
.dg{font-variant-numeric:tabular-nums}
.dg .c{display:inline-block;position:relative;vertical-align:top}
.dg.m-roll .c,.dg.m-drop .c{overflow:hidden}
.dg .c>span{display:inline-block}
.dg .c>.o{position:absolute;left:0;top:0}
`;

/** Hints restyled for dark pages: an elevated graphite surface with a hairline instead of a black pill, light strokes and text. */
const dark = (h: string) => `
${h} .tip,${h} .tip>i{background:#2A2A2D}
${h} .tip{box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.1),inset 0 2px 0 rgba(255,255,255,.05),0 12px 32px rgba(0,0,0,.55)}
${h} .tip>i{box-shadow:inset -1.5px -1.5px 0 rgba(255,255,255,.1)}
${h} .fl{background:rgba(0,0,0,.7)}`;
/** shadow="off": no floor shadow under the deck and no blurred drop shadows on the hints (rings, hairlines and the focus ring stay). */
const flat = (h: string) => `
${h} .fl{display:none}
${h} .tip{box-shadow:none}`;
const flatDark = (h: string) => `${flat(h)}
${h} .tip{box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.1),inset 0 2px 0 rgba(255,255,255,.05)}`;
export const CSS_THEMES = dark(':host([theme=dark])') + `@media (prefers-color-scheme:dark){${dark(':host([theme=auto])')}}` +
  flat(':host([shadow=off])') + flatDark(':host([theme=dark][shadow=off])') + `@media (prefers-color-scheme:dark){${flatDark(':host([theme=auto][shadow=off])')}}`;
