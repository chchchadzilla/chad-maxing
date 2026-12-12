// Shared helpers for the journey QA drivers. Run with cwd = devtools (node qa/journey/<script>.mjs).
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.resolve(here, '..', '..', 'shots');
export const BASE = 'http://127.0.0.1:4319/';
export const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];

export async function launch(extraArgs = [], args = GPU_ARGS) {
  return chromium.launch({ channel: 'chrome', headless: true, args: [...args, ...extraArgs] });
}

export function logger(tag) {
  const file = path.join(here, `console-${tag}.log`);
  fs.writeFileSync(file, '');
  const seen = new Map();
  const log = (kind, text, loc) => {
    const key = kind + '|' + text.slice(0, 300);
    seen.set(key, (seen.get(key) || 0) + 1);
    fs.appendFileSync(file, `${kind} ${text.replace(/\n/g, ' \\n ')}${loc ? ' @ ' + loc : ''}\n`);
  };
  return {
    attach(page, label = '') {
      page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { const l = m.location(); log((t === 'error' ? 'ERR' : 'WARN') + (label ? `[${label}]` : ''), m.text(), l?.url ? `${l.url}:${l.lineNumber}` : ''); } });
      page.on('pageerror', (e) => log('PAGEERR' + (label ? `[${label}]` : ''), e.stack || e.message));
      page.on('requestfailed', (r) => log('REQFAIL' + (label ? `[${label}]` : ''), r.url() + ' ' + (r.failure()?.errorText || '')));
      page.on('response', (r) => { if (r.status() >= 400) log('HTTP' + r.status() + (label ? `[${label}]` : ''), r.url()); });
    },
    summary() { return [...seen.entries()].map(([k, n]) => `${n}x ${k}`); },
    file,
  };
}

export async function ready(page, wait = 2500) {
  await page.waitForFunction(() => { const l = document.getElementById('loader'); return !l || l.classList.contains('done'); }, null, { timeout: 90000 }).catch(() => console.log('WARN loader gate still up'));
  await page.waitForTimeout(wait);
}

export async function setP(page, p, wait = 700) {
  await page.evaluate((f) => window.__setScroll(f), p);
  await page.waitForTimeout(wait);
}

// in-page snapshot of journey state
export const SNAP = () => {
  const o = window.__office, s = o.state, cam = o.engine.camera;
  const vis = (el) => { if (!el) return null; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return { op: +cs.opacity, vis: cs.visibility, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), text: el.textContent.trim().replace(/\s+/g, ' ').slice(0, 80) }; };
  const caps = [...document.querySelectorAll('#captions .cap')].map(vis).filter((c) => c.vis !== 'hidden' && c.op > 0.02);
  const r = o.room || {};
  const out = {
    p: +s.p.toFixed(4), station: s.station, entered: s.entered, tvOn: s.tvOn, pcOn: s.pcOn, quality: s.quality,
    cam: cam.position.toArray().map((v) => +v.toFixed(3)), fov: +cam.fov.toFixed(1),
    navOn: document.querySelector('.stations button.on')?.dataset.station,
    hint: vis(document.querySelector('.hint')), cue: vis(document.querySelector('.scroll-cue')),
    caps, scrollY: Math.round(scrollY), hash: location.hash,
    osActive: document.body.classList.contains('os-active'), docW: document.documentElement.scrollWidth, innerW: innerWidth,
    perf: { f: +o.engine.perf.frame.toFixed(1), u: +o.engine.perf.update.toFixed(2), calls: o.engine.perf.calls },
  };
  try { out.door = +(r.shell?.door?.rotation?.y ?? r.shell?.doorPivot?.rotation?.y ?? NaN); } catch {}
  return out;
};

// min distance from the camera to scene geometry over a grid of rays through the frustum (excludes camera children = the arm)
export const NEAR = (grid = 9) => {
  const o = window.__office, THREE = o.THREE, cam = o.engine.camera, scene = o.engine.scene;
  if (!window.__qaRay) { window.__qaRay = new THREE.Raycaster(); window.__qaRay.layers.enableAll(); }
  const rc = window.__qaRay; rc.near = 0; rc.far = 3;
  const roots = scene.children.filter((c) => c !== cam && c.visible);
  let min = Infinity, name = '', at = null;
  const v = new THREE.Vector2();
  for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    v.set((i / (grid - 1)) * 2 - 1, (j / (grid - 1)) * 2 - 1);
    rc.setFromCamera(v, cam);
    const hits = rc.intersectObjects(roots, true);
    for (const h of hits) {
      let ok = true; for (let x = h.object; x; x = x.parent) if (!x.visible) { ok = false; break; }
      if (!ok || !h.object.isMesh) continue;
      const m = h.object.material; if (m && (m.visible === false || (m.transparent && m.opacity < 0.05))) continue;
      if (h.distance < min) { min = h.distance; let n = h.object.name; for (let x = h.object; x && !n; x = x.parent) n = x.name; let chain = []; for (let x = h.object; x && x !== scene; x = x.parent) if (x.name) chain.push(x.name); name = chain.slice(0, 4).join('<') || '(unnamed)'; at = [+v.x.toFixed(2), +v.y.toFixed(2)]; }
      break;
    }
  }
  return { min: +min.toFixed(3), name, at };
};

// Build contact sheets from a list of {file,label}: cols x rows per sheet, each cell cw px wide.
export async function contactSheets(browser, items, outPrefix, { cols = 3, rows = 2, cw = 720, ch = 450 } = {}) {
  const per = cols * rows; const outs = [];
  const page = await browser.newPage({ viewport: { width: cols * cw, height: rows * (ch + 22) }, deviceScaleFactor: 1 });
  for (let i = 0; i < items.length; i += per) {
    const chunk = items.slice(i, i + per);
    const cells = chunk.map((it) => `<figure><figcaption>${it.label}</figcaption><img src="data:image/png;base64,${fs.readFileSync(it.file).toString('base64')}"></figure>`).join('');
    await page.setContent(`<style>body{margin:0;background:#222;display:grid;grid-template-columns:repeat(${cols},${cw}px)}figure{margin:0;position:relative}figcaption{font:14px/22px monospace;color:#fff;background:#000;height:22px;padding-left:6px}img{width:${cw}px;height:${ch}px;display:block;object-fit:contain;background:#444}</style>${cells}`);
    await page.waitForTimeout(250);
    const out = `${outPrefix}-${String(i / per).padStart(2, '0')}.jpg`;
    await page.screenshot({ path: out, type: 'jpeg', quality: 82 });
    outs.push(out);
  }
  await page.close();
  return outs;
}

// mean absolute pixel difference (0..255) between two PNG files, computed in a blank page
export async function imgDiff(page, a, b) {
  return page.evaluate(async ([A, B]) => {
    const load = (s) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = s; });
    const [ia, ib] = await Promise.all([load(A), load(B)]);
    const w = 360, h = Math.round(360 * ia.height / ia.width);
    const get = (i) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(i, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
    const da = get(ia), db = get(ib); let s = 0, big = 0;
    for (let i = 0; i < da.length; i += 4) { const d = (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2])) / 3; s += d; if (d > 40) big++; }
    return { mean: +(s / (da.length / 4)).toFixed(2), bigPct: +(100 * big / (da.length / 4)).toFixed(2) };
  }, ['data:image/png;base64,' + fs.readFileSync(a).toString('base64'), 'data:image/png;base64,' + fs.readFileSync(b).toString('base64')]);
}
