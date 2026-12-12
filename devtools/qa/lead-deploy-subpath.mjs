// Lead deploy check (dynamic): load the site as if it were hosted under /sub/dir/ and walk the whole journey.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage();
const escapes = [], bad = [], errs = []; let n = 0, bytes = 0; const first = { n: 0, bytes: 0 }; let entered = false;
await page.route('**/*', async (route) => {
  const u = new URL(route.request().url());
  if (u.host !== '127.0.0.1:4319') { if (!/^data:|^blob:/.test(u.href)) escapes.push('EXTERNAL ' + u.href.slice(0, 120)); return route.abort(); }
  if (!u.pathname.startsWith('/sub/dir/')) { escapes.push('ESCAPED ' + u.pathname); return route.abort(); }
  const real = 'http://127.0.0.1:4319' + u.pathname.slice('/sub/dir'.length) + u.search;
  const r = await route.fetch({ url: real }).catch((e) => null);
  if (!r) return route.abort();
  if (r.status() >= 400) bad.push(r.status() + ' ' + u.pathname);
  const len = +(r.headers()['content-length'] || 0); n++; bytes += len; if (!entered) { first.n++; first.bytes += len; }
  return route.fulfill({ response: r });
});
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 200)); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 200)));
const t0 = Date.now();
await page.goto('http://127.0.0.1:4319/sub/dir/', { waitUntil: 'load' });
await page.waitForFunction(() => !document.body.classList.contains('is-loading'), null, { timeout: 60000 });
console.log('gate ready after', Date.now() - t0, 'ms;', first.n, 'requests,', (first.bytes / 1048576).toFixed(2), 'MB before entering');
entered = true;
// enter through the real gate
const gate = await page.evaluate(() => { const b = [...document.querySelectorAll('button, a')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && /enter|come in|knock|start|open/i.test(e.textContent); }); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, b.textContent.trim()]; });
console.log('gate button', JSON.stringify(gate));
if (gate) await page.mouse.click(gate[0], gate[1]); else await page.keyboard.press('Enter');
await page.waitForTimeout(2500);
console.log('entered', await page.evaluate(() => window.__office && window.__office.state.entered));
for (const p of [0.1, 0.235, 0.33, 0.57, 0.77, 0.88, 0.99]) { await page.evaluate((f) => window.__setScroll(f), p); await page.waitForTimeout(p === 0.99 ? 11000 : p === 0.57 ? 5000 : 1800); }
console.log('at PC: os', await page.evaluate(() => window.__os && window.__os.state));
await page.evaluate(() => { window.__os.run('slopcop'); }); await page.waitForTimeout(2500);
await page.evaluate(() => { window.__os.open('D:/Tuity Film.mp4'); }); await page.waitForTimeout(3500);
console.log('film playing', await page.evaluate(() => { const v = document.querySelector('.w95-window video'); return v ? [v.readyState, +v.currentTime.toFixed(1)] : null; }));
console.log('TOTAL', n, 'requests,', (bytes / 1048576).toFixed(2), 'MB (content-length sum)');
console.log('ESCAPES', escapes.length, JSON.stringify([...new Set(escapes)].slice(0, 12)));
console.log('HTTP>=400', bad.length, JSON.stringify(bad.slice(0, 12)));
console.log('CONSOLE', errs.length, JSON.stringify(errs.slice(0, 8)));
await browser.close();
