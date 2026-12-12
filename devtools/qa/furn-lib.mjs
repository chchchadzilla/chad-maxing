// QA helper for furniture/clock. Run with cwd = devtools:  node qa/furn-<name>.mjs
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
    async lights(on) { await page.evaluate((v) => window.__office.bus.emit('lights:main', v), on); },
    /** freeze the camera at a pose (overrides the rail until cam(null)) */
    async cam(pose) { await page.evaluate((v) => { const o = window.__office; if (window.__qaCamOff) { window.__qaCamOff(); window.__qaCamOff = null; } if (!v) return; window.__qaCamOff = o.engine.onUpdate(() => { o.camera.position.set(v[0], v[1], v[2]); o.camera.lookAt(v[3], v[4], v[5]); if (v[6] && o.camera.fov !== v[6]) { o.camera.fov = v[6]; o.camera.updateProjectionMatrix(); } }); }, pose); await page.waitForTimeout(350); },
    proj: (x, y, z) => page.evaluate(([x, y, z]) => { const o = window.__office, v = new o.THREE.Vector3(x, y, z).project(o.camera); return [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight), +v.z.toFixed(4)]; }, [x, y, z]),
    /** screen px of the bbox centre of an interact id's object (or a sub-object path by name) */
    async at(id) { return page.evaluate((id) => { const o = window.__office, s = window.__interact.get(id); if (!s) return null; s.object.updateWorldMatrix(true, true); const b = new o.THREE.Box3().setFromObject(s.object), c = b.getCenter(new o.THREE.Vector3()).project(o.camera); return [Math.round((c.x * 0.5 + 0.5) * innerWidth), Math.round((-c.y * 0.5 + 0.5) * innerHeight), +c.z.toFixed(4)]; }, id); },
    /** what the interaction layer says is hovered + tooltip state + cursor + highlight count */
    hover: () => page.evaluate(() => { const t = document.getElementById('tooltip'); return { id: window.__interact.hoveredId, tip: t && t.classList.contains('on') ? t.innerText.replace(/\n/g, ' | ') : null, cursor: document.body.style.cursor, hl: window.__office.engine.passes.hover.selectedObjects.length, hlOn: window.__office.engine.passes.hover.enabled }; }),
    async perf(n = 10, gap = 250) { const out = []; for (let i = 0; i < n; i++) { out.push(await page.evaluate(() => { const p = window.__office.engine.perf; return { u: +p.update.toFixed(2), r: +p.render.toFixed(2), f: +p.frame.toFixed(1), calls: p.calls, tris: p.tris }; })); await page.waitForTimeout(gap); }
      const mm = (k) => [Math.min(...out.map((o) => o[k])), Math.max(...out.map((o) => o[k]))];
      return { update: mm('u'), render: mm('r'), frame: mm('f'), calls: mm('calls'), tris: mm('tris') }; },
    /** mesh / triangle / shadow-caster census of a room module's group */
    census: (mod) => page.evaluate((mod) => { const o = window.__office, g = o.room[mod]?.group; if (!g) return null; let meshes = 0, tris = 0, casters = 0, casterTris = 0, vis = 0; const geos = new Set(), mats = new Set();
      g.traverse((m) => { if (!m.isMesh && !m.isSprite) return; meshes++; if (m.visible) vis++; const ge = m.geometry; if (ge) { geos.add(ge); const t = (ge.index ? ge.index.count : ge.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); tris += t; if (m.castShadow) { casters++; casterTris += t; } } for (const mm of [].concat(m.material)) mats.add(mm); });
      const mem = o.engine.renderer.info.memory; return { meshes, vis, tris: Math.round(tris), casters, casterTris: Math.round(casterTris), geos: geos.size, mats: mats.size, memGeo: mem.geometries, memTex: mem.textures }; }, mod),
    async close() { await browser.close(); },
  };
  return api;
}
