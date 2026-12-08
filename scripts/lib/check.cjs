// Browser checks that print only what failed and one summary line; exit code 1 on failure.
//   run(async ({ open, ok }) => { const p = await open(url, { w: 1280, h: 900 }); ok(cond, 'label', detail); });
// open() collects page errors; run() fails on any of them unless { allowErrors: true }.
const { launch, wait } = require('./browser.cjs');

async function run(fn, { allowErrors = false, verbose = !!process.env.VERBOSE } = {}) {
  const b = await launch();
  let pass = 0;
  const fails = [], errors = [];
  const ok = (cond, label, detail) => {
    if (cond) { pass++; if (verbose) console.log('  ok  ', label); }
    else { fails.push(label); console.log('  FAIL', label, detail === undefined ? '' : JSON.stringify(detail).slice(0, 400)); }
    return !!cond;
  };
  const open = async (url, { w = 1280, h = 900, dpr = 1, dark = false, reduced = false, clear = true } = {}) => {
    const p = await b.newPage();
    await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
    const feats = [];
    if (dark) feats.push({ name: 'prefers-color-scheme', value: 'dark' });
    if (reduced) feats.push({ name: 'prefers-reduced-motion', value: 'reduce' });
    if (feats.length) await p.emulateMediaFeatures(feats);
    if (clear) await p.evaluateOnNewDocument(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
    p.on('pageerror', (e) => errors.push(String(e.message || e).split('\n')[0]));
    await p.goto(url, { waitUntil: 'load', timeout: 120000 });
    return p;
  };
  try {
    await fn({ open, ok, wait, browser: b });
  } catch (e) {
    fails.push('threw: ' + e.message);
    console.log('  FAIL threw:', e.message.split('\n')[0]);
  } finally {
    await b.close();
  }
  if (errors.length && !allowErrors) {
    fails.push('page errors');
    console.log('  FAIL page errors:', errors.slice(0, 3).join(' | ').slice(0, 400));
  }
  console.log(fails.length ? `${fails.length} failed, ${pass} passed` : `all ${pass} passed`);
  process.exitCode = fails.length ? 1 : 0;
}

module.exports = { run, wait };
