// Review helper (adversarial pass). Run with cwd = devtools: node qa/review-room-<name>.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', 'shots', 'review');
export const BASE = 'http://127.0.0.1:4319/';

/**
 * opts: size, mobile, touch, dsf, init (string), autoplay (true = allow without gesture), human (true = navigator.webdriver false),
 *       reducedMotion, extraArgs, waitGate (default true), noWebgl
 */
export async function open(query = '?go&noos', opts = {}) {
  const { size = [1280, 800], mobile = false, touch = false, dsf = 1, init = null, autoplay = true, human = false, reducedMotion = false, extraArgs = [], waitGate = true, quiet = false } = opts;
  const args = ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', ...extraArgs];
  if (autoplay) args.push('--autoplay-policy=no-user-gesture-required');
  if (human) args.push('--disable-blink-features=AutomationControlled');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: touch || mobile, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  if (human) await page.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); } catch {} });
  if (init) await page.addInitScript(init);
  const errs = [], logs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); if (!quiet) console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); } else logs.push(m.text()); });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => { if (!quiet) console.log('ERR requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || '')); });
  page.on('response', (r) => { if (r.status() >= 400) console.log('ERR http ' + r.status() + ' ' + r.url()); });
  const reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto(BASE + query, { waitUntil: 'load', timeout: 45000 });
  if (waitGate) {
    await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 });
    await page.waitForTimeout(1500);
  }
  const api = {
    browser, context, page, errs, logs, reqs,
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    sleep: (ms) => page.waitForTimeout(ms),
    async p(v, wait = 900) { await page.evaluate((f) => window.__setScroll(f), v); await page.waitForTimeout(wait); },
    async shot(name, clip) { const f = path.join(SHOTS, name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f, clip }); console.log('SHOT ' + f); return f; },
    async tod(h) { await page.evaluate((hh) => window.__office.room.windows?.setTimeOfDay(hh), h); },
    async at(id) { return page.evaluate((id) => { const o = window.__office, s = window.__interact.get(id); if (!s) return null; const b = new o.THREE.Box3().setFromObject(s.object), c = b.getCenter(new o.THREE.Vector3()).project(o.camera); return [Math.round((c.x * 0.5 + 0.5) * innerWidth), Math.round((-c.y * 0.5 + 0.5) * innerHeight), c.z]; }, id); },
    async perf(n = 8, gap = 250) { const out = []; for (let i = 0; i < n; i++) { out.push(await page.evaluate(() => { const p = window.__office.engine.perf; return { u: +p.update.toFixed(2), r: +p.render.toFixed(2), f: +p.frame.toFixed(1), calls: p.calls, tris: p.tris }; })); await page.waitForTimeout(gap); }
      const avg = (k) => +(out.reduce((a, o) => a + o[k], 0) / out.length).toFixed(2);
      return { update: avg('u'), render: avg('r'), frame: avg('f'), calls: out[out.length - 1].calls, tris: out[out.length - 1].tris }; },
    /** state snapshot of the story */
    snap: () => page.evaluate(() => {
      const o = window.__office, r = o.room, st = o.state;
      const cap = [...document.querySelectorAll('#captions .cap')].map((c) => +getComputedStyle(c).opacity > 0.05 && getComputedStyle(c).visibility !== 'hidden' ? 1 : 0).join('');
      return {
        p: +st.p.toFixed(4), station: st.station, entered: st.entered, tvOn: st.tvOn, pcOn: st.pcOn,
        door: r.shell ? +r.shell.door.open.toFixed(3) : null,
        leafY: r.shell ? +r.shell.door.leaf.rotation.y.toFixed(4) : null,
        arm: r.shell ? r.shell.arm.root.visible : null,
        shades: r.windows ? r.windows.shades.map((s) => +s.t.toFixed(2)).join(',') : null,
        shadeTargets: r.windows ? r.windows.shades.map((s) => s.target).join(',') : null,
        lights: r.shell ? r.shell.lightsOn : null,
        led: r.lights?.state ? JSON.stringify(r.lights.state) : null,
        caps: cap, hint: document.querySelector('.hint')?.textContent, osActive: document.body.classList.contains('os-active'),
        modal: window.__ui.modalOpen, lenisStopped: window.__scroll.lenis.isStopped, scrollY: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight,
        cam: o.camera.position.toArray().map((v) => +v.toFixed(3)).join(','), fov: +o.camera.fov.toFixed(2),
      };
    }),
    async close() { await browser.close(); },
  };
  return api;
}
