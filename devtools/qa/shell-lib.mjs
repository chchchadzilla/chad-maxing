// QA helper for shell/windows/lights. Run with cwd = devtools:  node qa/shell-<name>.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', 'shots');
export const BASE = 'http://127.0.0.1:4319/';

export async function open(query = '?go&noos', { size = [1280, 800], mobile = false, touch = false, dsf = 1, init = null } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: touch || mobile });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); } });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => console.log('ERR requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) console.log('ERR http ' + r.status() + ' ' + r.url()); });
  await page.goto(BASE + query, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const api = {
    browser, page, errs,
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    sleep: (ms) => page.waitForTimeout(ms),
    async p(v, wait = 900) { await page.evaluate((f) => window.__setScroll(f), v); await page.waitForTimeout(wait); },
    async shot(name, clip) { const f = path.join(SHOTS, name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f, clip }); console.log('SHOT ' + f); return f; },
    async tod(h) { await page.evaluate((hh) => window.__office.room.windows?.setTimeOfDay(hh), h); },
    /** project a world point to viewport px */
    proj: (x, y, z) => page.evaluate(([x, y, z]) => { const o = window.__office, v = new o.THREE.Vector3(x, y, z).project(o.camera); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight), v.z]; }, [x, y, z]),
    /** world-space centre of the object registered under an interact id, projected */
    async at(id) { return page.evaluate((id) => { const o = window.__office, s = window.__interact.get(id); if (!s) return null; const b = new o.THREE.Box3().setFromObject(s.object), c = b.getCenter(new o.THREE.Vector3()).project(o.camera); return [Math.round((c.x * 0.5 + 0.5) * innerWidth), Math.round((-c.y * 0.5 + 0.5) * innerHeight), c.z]; }, id); },
    async perf(n = 8, gap = 250) { const out = []; for (let i = 0; i < n; i++) { out.push(await page.evaluate(() => { const p = window.__office.engine.perf; return { u: +p.update.toFixed(2), r: +p.render.toFixed(2), f: +p.frame.toFixed(1), calls: p.calls, tris: p.tris }; })); await page.waitForTimeout(gap); }
      const mm = (k) => [Math.min(...out.map((o) => o[k])), Math.max(...out.map((o) => o[k]))];
      return { update: mm('u'), render: mm('r'), frame: mm('f'), calls: mm('calls'), tris: mm('tris') }; },
    async close() { await browser.close(); },
  };
  return api;
}

/** Install an in-page per-frame luminance sampler. region = [x, y, w, h] in viewport px. */
export async function sampler(s) {
  await s.page.evaluate(() => {
    const gl = document.getElementById('stage');
    const c = document.createElement('canvas'); const g = c.getContext('2d', { willReadFrequently: true });
    window.__samp = { on: false, region: [0, 0, 10, 10], out: [] };
    const loop = () => {
      const S = window.__samp;
      if (S.on) {
        const [x, y, w, h] = S.region, sx = gl.width / innerWidth, sy = gl.height / innerHeight;
        c.width = w; c.height = h;
        g.drawImage(gl, x * sx, y * sy, w * sx, h * sy, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data; let sum = 0, mx = 0, clip = 0, r = 0, gg = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += l; if (l > mx) mx = l; if (d[i] >= 250 && d[i + 1] >= 250 && d[i + 2] >= 244) clip++; r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4;
        S.out.push([+(sum / n).toFixed(1), +mx.toFixed(0), +(clip / n * 100).toFixed(2), Math.round(r / n), Math.round(gg / n), Math.round(b / n)]);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  return {
    start: (region) => s.page.evaluate((r) => { window.__samp.region = r; window.__samp.out = []; window.__samp.on = true; }, region),
    stop: () => s.page.evaluate(() => { window.__samp.on = false; return window.__samp.out; }),
    /** one-off: [mean, max, clip%, r, g, b] averaged over a few frames */
    async read(region, frames = 6) { await s.page.evaluate((r) => { window.__samp.region = r; window.__samp.out = []; window.__samp.on = true; }, region); await s.page.waitForTimeout(frames * 40 + 120); const o = await s.page.evaluate(() => { window.__samp.on = false; return window.__samp.out; }); if (!o.length) return null; const last = o.slice(-frames); const avg = (k) => +(last.reduce((a, v) => a + v[k], 0) / last.length).toFixed(2); return { mean: avg(0), max: Math.max(...last.map((v) => v[1])), clip: avg(2), rgb: [avg(3), avg(4), avg(5)] }; },
  };
}
