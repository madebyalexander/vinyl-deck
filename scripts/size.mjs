// Bundle size report: JS (raw / gzip) and the deck images a page loads.
import { readFileSync, readdirSync, statSync } from 'fs';
import { gzipSync } from 'zlib';
import { join } from 'path';
const kb = (n) => (n / 1024).toFixed(1) + ' kB';
for (const f of ['dist/vinyl-deck.js', 'dist/vinyl-deck.iife.js']) { const b = readFileSync(f); console.log(`${f.padEnd(26)} ${kb(b.length).padStart(9)}  gzip ${kb(gzipSync(b, { level: 9 }).length)}`); }
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const imgs = walk('dist/assets').filter((p) => p.endsWith('.webp'));
const sum = (l) => l.reduce((s, p) => s + statSync(p).size, 0);
const x2 = imgs.filter((p) => p.includes('@2x')), x1 = imgs.filter((p) => !p.includes('@2x'));
console.log(`deck images 1x: ${x1.length} files ${kb(sum(x1))} · 2x: ${x2.length} files ${kb(sum(x2))} (a page loads one set)`);
console.log(`sfx ${kb(sum(walk('dist/sfx').filter((p) => p.endsWith('.wav'))))} (lazy, after the first click) · font ${kb(sum(walk('dist/fonts').filter((p) => p.endsWith('.woff2'))))} (only for hint="note")`);
