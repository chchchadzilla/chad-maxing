// QA helper for the desk module. Run with cwd = devtools:  node qa/desk-<name>.mjs
import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', 'shots');
export const BASE = 'http://127.0.0.1:4319/';

export async function open(query = '?go&noos', { size = [1440, 900], mobile = false, touch = false, dsf = 1 } = {}) {
  const browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dsf, isMobile: mobile, hasTouch: touch || mobile });
  const page = await context.newPage();
  const errs = [];
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { errs.push(t + ': ' + m.text()); console.log((t === 'error' ? 'ERR ' : 'WARN ') + m.text()); } });
  page.on('pageerror', (e) => { errs.push('pageerror: ' + e.message); console.log('ERR pageerror: ' + (e.stack || e.message)); });
  page.on('requestfailed', (r) => console.log('ERR requestfailed: ' + r.url()));
  page.on('response', (r) => { if (r.status() >= 400) console.log('ERR http ' + r.status() + ' ' + r.url()); });
  await page.goto(BASE + query, { waitUntil: 'load', timeout: 45000 });
  await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const api = {
    browser, page, errs, context,
    ev: (js) => page.evaluate(`(async () => { return (${js}); })()`),
    sleep: (ms) => page.waitForTimeout(ms),
    async p(v, wait = 900) { await page.evaluate((f) => window.__setScroll(f), v); await page.waitForTimeout(wait); },
    async shot(name, clip) { const f = path.join(SHOTS, name + '.png'); fs.mkdirSync(path.dirname(f), { recursive: true }); await page.screenshot({ path: f, clip }); console.log('SHOT ' + f); return f; },
    async tod(h) { await page.evaluate((hh) => window.__office.room.windows?.setTimeOfDay(hh), h); },
    proj: (x, y, z) => page.evaluate(([x, y, z]) => { const o = window.__office, v = new o.THREE.Vector3(x, y, z).project(o.camera); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight), +v.z.toFixed(4)]; }, [x, y, z]),
    /** screen px of the centre of an interactive's bounding box (or of a named child object) */
    async at(id, childName) { return page.evaluate(([id, childName]) => { const o = window.__office, s = window.__interact.get(id); if (!s) return null; let obj = s.object; if (childName) obj = obj.getObjectByName(childName) || obj; const b = new o.THREE.Box3().setFromObject(obj), c = b.getCenter(new o.THREE.Vector3()).project(o.camera); return [Math.round((c.x * 0.5 + 0.5) * innerWidth), Math.round((-c.y * 0.5 + 0.5) * innerHeight)]; }, [id, childName]); },
    /** find a screen px where a real pick lands on this id (scans the projected bbox) */
    async find(id) { return page.evaluate((id) => {
      const o = window.__office, T3 = o.THREE, s = window.__interact.get(id); if (!s) return null;
      const b = new T3.Box3().setFromObject(s.object); const pts = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const v = new T3.Vector3(x, y, z).project(o.camera); pts.push([(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]); }
      const x0 = Math.max(2, Math.min(...pts.map((p) => p[0]))), x1 = Math.min(innerWidth - 2, Math.max(...pts.map((p) => p[0])));
      const y0 = Math.max(2, Math.min(...pts.map((p) => p[1]))), y1 = Math.min(innerHeight - 2, Math.max(...pts.map((p) => p[1])));
      const rc = new T3.Raycaster(); rc.layers.enableAll();
      const roots = window.__interact.ids().map((i) => window.__interact.get(i)).filter((q) => !q.enabled || q.enabled()).map((q) => q.object);
      const owner = (obj) => { for (let k = obj; k; k = k.parent) { const f = window.__interact.ids().map((i) => window.__interact.get(i)).find((q) => q.object === k); if (f) return f.id; } return null; };
      let best = null, hits = 0, total = 0; const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const N = 14;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const x = x0 + (x1 - x0) * i / N, y = y0 + (y1 - y0) * j / N; total++;
        rc.setFromCamera(new T3.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), o.camera);
        const h = rc.intersectObjects(roots, true).find((q) => { for (let k = q.object; k; k = k.parent) if (!k.visible) return false; return true; });
        if (h && owner(h.object) === id) { hits++; const d = Math.hypot(x - cx, y - cy); if (!best || d < best[2]) best = [Math.round(x), Math.round(y), d]; }
      }
      return best ? { x: best[0], y: best[1], hits, total, w: Math.round(x1 - x0), h: Math.round(y1 - y0) } : { x: null, hits: 0, total, w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
    }, id); },
    async tip() { return page.evaluate(() => { const t = document.getElementById('tooltip'); return { on: t.classList.contains('on'), text: t.innerText.replace(/\n/g, ' | '), cursor: document.body.style.cursor, hov: window.__interact.hoveredId, outline: window.__office.engine.passes.hover.enabled }; }); },
    async toasts() { return page.evaluate(() => [...document.querySelectorAll('#hud .toast, .toast')].map((e) => e.innerText)); },
    async perf(n = 8, gap = 250) { const out = []; for (let i = 0; i < n; i++) { out.push(await page.evaluate(() => { const p = window.__office.engine.perf; return { u: +p.update.toFixed(2), r: +p.render.toFixed(2), f: +p.frame.toFixed(1), calls: p.calls, tris: p.tris }; })); await page.waitForTimeout(gap); }
      const mm = (k) => [Math.min(...out.map((o) => o[k])), Math.max(...out.map((o) => o[k]))];
      return { update: mm('u'), render: mm('r'), frame: mm('f'), calls: mm('calls'), tris: mm('tris') }; },
    async stats() { return page.evaluate(() => { const o = window.__office, g = o.room.desk?.group; let meshes = 0, tris = 0, cast = 0, vis = 0; g?.traverse((c) => { if (c.isMesh || c.isPoints || c.isSprite) { meshes++; if (c.castShadow) cast++; const geo = c.geometry; if (geo) { const n = geo.index ? geo.index.count : geo.attributes.position.count; tris += (n / 3) * (c.isInstancedMesh ? c.count : 1); } } }); const m = o.engine.renderer.info.memory; return { meshes, tris: Math.round(tris), cast, geo: m.geometries, tex: m.textures }; }); },
    async close() { await browser.close(); },
  };
  return api;
}
