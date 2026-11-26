// Regenerates docs/*.png from the live demo. Exits non-zero on any console error.
// Usage: npm run dev (in another terminal), then node scripts/screenshots.mjs [baseUrl]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(execSync('npm root -g').toString().trim() + '/playwright'); }

const base = process.argv[2] || 'http://localhost:5173/';
const shots = [
  { name: 'overview', run: 'italian', viewport: { width: 1440, height: 1000 } },
  { name: 'refund-blocked', run: 'refund', viewport: { width: 1440, height: 1100 } },
  { name: 'escalated', run: 'escalate', viewport: { width: 1440, height: 1000 } },
  { name: 'posted', run: 'posted', viewport: { width: 1440, height: 1000 } },
  { name: 'mobile', run: 'refund', device: 'iPhone 13', fullPage: false },
];
const browser = await playwright.chromium.launch();
let errors = 0;
for (const s of shots) {
  const ctx = await browser.newContext(s.device ? { ...playwright.devices[s.device], deviceScaleFactor: 2 } : { viewport: s.viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') { errors++; console.error(`[${s.name}] ${m.text()}`); } });
  page.on('pageerror', (e) => { errors++; console.error(`[${s.name}] ${e.message}`); });
  await page.goto(`${base}?run=${s.run}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__ready === true);
  if (s.device) await page.locator('#desk').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `docs/${s.name}.png`, fullPage: s.fullPage ?? false });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) { errors++; console.error(`[${s.name}] horizontal scroll`); }
  await ctx.close();
  console.log('saved docs/' + s.name + '.png');
}
await browser.close();
process.exit(errors ? 1 : 0);
