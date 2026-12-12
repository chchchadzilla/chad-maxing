// Headless screenshot + console capture, safe to run in parallel (each call launches its own browser).
//
//   node devtools/shot.mjs --url "http://127.0.0.1:4173/dev/harness.html?mods=room/desk&cam=1.9,1.2,-1.6,1.9,1,-2.7" --out shots/desk.png
//
// Options:
//   --url <url>          page to open (required)
//   --out <file.png>     screenshot path (default devtools/shots/shot.png)
//   --size 1440x900      viewport
//   --wait 2500          ms to wait after load before acting
//   --eval "<js>"        JS evaluated in the page before the screenshot (may be repeated; awaited; result printed)
//   --click x,y          mouse click at viewport px (may be repeated; runs after evals, in order given)
//   --type "text"        keyboard.type after clicks
//   --key Enter          keyboard.press (may be repeated)
//   --after 600          ms to wait after actions, before the screenshot
//   --scroll 0.5         set page scroll to this fraction of max before actions
//   --full               full-page screenshot
// Exit code 0 always; console errors and page errors are printed as "ERR ..." lines so you can grep them.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = { evals: [], clicks: [], keys: [], steps: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => argv[++i];
  if (a === '--url') opt.url = next();
  else if (a === '--out') opt.out = next();
  else if (a === '--size') opt.size = next();
  else if (a === '--wait') opt.wait = Number(next());
  else if (a === '--after') opt.after = Number(next());
  else if (a === '--scroll') opt.scroll = Number(next());
  else if (a === '--eval') opt.steps.push(['eval', next()]);
  else if (a === '--click') opt.steps.push(['click', next()]);
  else if (a === '--dblclick') opt.steps.push(['dblclick', next()]);
  else if (a === '--move') opt.steps.push(['move', next()]);
  else if (a === '--type') opt.steps.push(['type', next()]);
  else if (a === '--key') opt.steps.push(['key', next()]);
  else if (a === '--sleep') opt.steps.push(['sleep', next()]);
  else if (a === '--full') opt.full = true;
}
if (!opt.url) { console.log('ERR missing --url'); process.exit(0); }
const [w, h] = (opt.size || '1440x900').split('x').map(Number);
const out = path.resolve(opt.out || path.join(here, 'shots', 'shot.png'));
fs.mkdirSync(path.dirname(out), { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
try {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); else if (process.env.SHOT_VERBOSE) console.log('LOG ' + m.text()); });
  page.on('pageerror', (e) => console.log('ERR pageerror: ' + (e.stack || e.message)));
  page.on('requestfailed', (r) => console.log('ERR requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  page.on('response', (r) => { if (r.status() >= 400) console.log('ERR http ' + r.status() + ' ' + r.url()); });
  await page.goto(opt.url, { waitUntil: 'load', timeout: 45000 });
  // if the page has the office loader, wait for the gate to drop before the settle wait
  await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 }).catch(() => console.log('WARN loader gate still up after 60s'));
  await page.waitForTimeout(opt.wait ?? 2500);
  if (opt.scroll != null) {
    await page.evaluate((f) => { const max = document.documentElement.scrollHeight - innerHeight; if (window.__setScroll) window.__setScroll(f); else window.scrollTo(0, max * f); }, opt.scroll);
    await page.waitForTimeout(1800);
  }
  for (const [kind, val] of opt.steps) {
    if (kind === 'eval') { try { const r = await page.evaluate(`(async () => { return (${val}); })()`); if (r !== undefined) console.log('EVAL ' + JSON.stringify(r)); } catch (e) { console.log('ERR eval: ' + e.message); } }
    else if (kind === 'click' || kind === 'dblclick' || kind === 'move') { const [x, y] = val.split(',').map(Number); if (kind === 'move') await page.mouse.move(x, y, { steps: 4 }); else if (kind === 'click') await page.mouse.click(x, y); else await page.mouse.dblclick(x, y); }
    else if (kind === 'type') await page.keyboard.type(val, { delay: 12 });
    else if (kind === 'key') await page.keyboard.press(val);
    else if (kind === 'sleep') await page.waitForTimeout(Number(val));
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(opt.after ?? 600);
  await page.screenshot({ path: out, fullPage: !!opt.full });
  console.log('SHOT ' + out);
} catch (e) {
  console.log('ERR shot: ' + e.message);
} finally {
  await browser.close();
}
