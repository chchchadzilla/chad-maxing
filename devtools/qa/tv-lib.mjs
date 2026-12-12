// QA helper for the TV module. Run with cwd = devtools:  node qa/tv-<name>.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', 'shots');
export const BASE = 'http://127.0.0.1:4319/';

export async function open(query = '?go&noos', { size = [1440, 900], mobile = false, touch = false, dsf = 1, quiet = false } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: touch || mobile });
  const page = await context.newPage();
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); } else if (!quiet && m.text().startsWith('QA ')) console.log(m.text()); });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => { errs.push('requestfailed ' + r.url()); console.log('ERR requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || '')); });
  page.on('response', (r) => { if (r.status() >= 400) { errs.push('http ' + r.status()); console.log('ERR http ' + r.status() + ' ' + r.url()); } });
  await page.goto(BASE + query, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const api = {
    browser, page, errs, context,
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    sleep: (ms) => page.waitForTimeout(ms),
    async p(v, wait = 900) { await page.evaluate((f) => window.__setScroll(f), v); await page.waitForTimeout(wait); },
    /** scroll from a to b in n small steps (like a wheel), gap ms between steps */
    async sweep(a, b, n = 30, gap = 50) { for (let i = 1; i <= n; i++) { await page.evaluate((f) => window.__setScroll(f), a + (b - a) * i / n); await page.waitForTimeout(gap); } },
    async shot(name, clip) { const f = path.join(SHOTS, name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f, clip }); console.log('SHOT ' + f); return f; },
    async tod(h) { await page.evaluate((hh) => window.__office.room.windows?.setTimeOfDay(hh), h); },
    proj: (x, y, z) => page.evaluate(([x, y, z]) => { const o = window.__office, v = new o.THREE.Vector3(x, y, z).project(o.camera); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight), v.z]; }, [x, y, z]),
    /** launcher canvas px (0..1280, 0..720) -> viewport px */
    cv: (cx, cy) => page.evaluate(([cx, cy]) => { const o = window.__office, TV = o.L.TV; const sx = TV.x - 0.0192; const v = new o.THREE.Vector3(sx, TV.y + TV.screenH / 2 - (cy / 720) * TV.screenH, TV.z - TV.screenW / 2 + (cx / 1280) * TV.screenW).project(o.camera); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight)]; }, [cx, cy]),
    // the camera has pointer parallax, so a target moves as the mouse approaches it: converge on it like a hand would
    async moveCv(cx, cy) { let x = 0, y = 0; for (let i = 0; i < 5; i++) { const [nx, ny] = await api.cv(cx, cy); const done = Math.abs(nx - x) + Math.abs(ny - y) < 2; x = nx; y = ny; await page.mouse.move(x, y, { steps: 3 }); if (done) break; await page.waitForTimeout(260); } return [x, y]; },
    async clickCv(cx, cy) { const [x, y] = await api.moveCv(cx, cy); await page.waitForTimeout(80); await page.mouse.click(x, y); return [x, y]; },
    async moveTo(id) { let x = 0, y = 0; for (let i = 0; i < 6; i++) { const r = await api.at(id); if (!r) return null; const done = Math.abs(r[0] - x) + Math.abs(r[1] - y) < 2; x = r[0]; y = r[1]; await page.mouse.move(x, y, { steps: 3 }); if (done) break; await page.waitForTimeout(260); } return [x, y]; },
    async at(id) { return page.evaluate((id) => { const o = window.__office, s = window.__interact.get(id); if (!s) return null; const b = new o.THREE.Box3().setFromObject(s.object), c = b.getCenter(new o.THREE.Vector3()).project(o.camera); return [Math.round((c.x * 0.5 + 0.5) * innerWidth), Math.round((-c.y * 0.5 + 0.5) * innerHeight), c.z]; }, id); },
    tv: () => page.evaluate(() => { const t = window.__office.room.tv, s = window.__office.state; return { on: t.state.on, screen: t.state.screen, lean: +t.state.lean.toFixed(3), intent: t.state.intent, station: s.station, p: +s.p.toFixed(4), modal: window.__ui.modalOpen }; }),
    async perf(n = 8, gap = 250) { const out = []; for (let i = 0; i < n; i++) { out.push(await page.evaluate(() => { const p = window.__office.engine.perf; return { u: +p.update.toFixed(2), r: +p.render.toFixed(2), f: +p.frame.toFixed(1), calls: p.calls, tris: p.tris }; })); await page.waitForTimeout(gap); }
      const mm = (k) => [Math.min(...out.map((o) => o[k])), Math.max(...out.map((o) => o[k]))];
      return { update: mm('u'), render: mm('r'), frame: mm('f'), calls: mm('calls'), tris: mm('tris') }; },
    async close() { await browser.close(); },
  };
  return api;
}
