// Headless Chrome for the repo's checks (puppeteer-core, a devDependency, drives the installed Chrome).
// Set CHROME to the browser binary if it is not in a standard place.
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const CHROME = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && fs.existsSync(p));

function launch(opts = {}) {
  if (!CHROME) throw new Error('no Chrome found: set CHROME to the browser binary');
  return puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 90000, ...opts });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { launch, wait };
