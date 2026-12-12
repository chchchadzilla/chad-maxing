// Motion probe: which meshes change local transform / visibility / material / colour while everything is exercised?
// Anything listed here must never be folded away by a static bake. Run with cwd = devtools: node qa/lead-probe.mjs desk,shell,windows
import { open } from './shell-lib.mjs';
const roots = (process.argv[2] || 'desk,shell,windows').split(',');
const s = await open('?go&noos' + (process.argv[3] || ''), { size: [1280, 800], init: 'window.__bakeLog = [];' });
await s.page.evaluate((roots) => {
  const o = window.__office; const rec = new Map();
  const path = (m) => { const c = []; for (let a = m; a && a !== o.scene; a = a.parent) c.push((a.name || a.type) + (a.parent ? '#' + a.parent.children.indexOf(a) : '')); return c.reverse().join('/'); };
  const sig = (m) => { const mats = Array.isArray(m.material) ? m.material : [m.material];
    return { mx: Array.from(m.matrix.elements).map((v) => v.toFixed(4)).join(','), vis: m.visible, mat: mats.map((q) => q ? q.uuid : '').join(','), col: mats.map((q) => q && q.color ? q.color.getHexString() + (q.emissive ? q.emissive.getHexString() + (q.emissiveIntensity ?? '') : '') + (q.opacity ?? '') : '').join(','), geo: m.geometry ? m.geometry.uuid : '', ver: m.geometry ? Object.values(m.geometry.attributes).map((a) => a.version).join('.') + '/' + (m.geometry.drawRange.count) : '', par: m.parent ? m.parent.uuid : '', kids: m.children.length }; };
  const collect = () => { const list = []; for (const child of o.scene.children) if (roots.includes(child.name)) child.traverse((m) => { if (m.isMesh) list.push(m); }); return list; };
  for (const m of collect()) { m.updateMatrix(); rec.set(m, { path: path(m), base: sig(m), changed: new Set() }); }
  const dropped = [], vcs = [];
  for (const b of (window.__bakeLog || [])) { for (const d of b.dropped) dropped.push({ m: d.mesh, root: b.root, base: sig(d.mesh), par: d.parent.name, hit: new Set() }); for (const m of b.vcSources) vcs.push({ m, root: b.root, base: m.color.getHexString(), hit: false }); }
  window.__probeBake = () => ({ dropped: dropped.length, vc: vcs.length,
    droppedChanged: dropped.filter((d) => d.hit.size).map((d) => d.root + '/' + d.par + ' ' + d.m.geometry.type + ' #' + (d.m.material.color ? d.m.material.color.getHexString() : '') + ' [' + [...d.hit].join(',') + ']'),
    vcChanged: vcs.filter((v) => v.hit).map((v) => v.root + ' #' + v.base + ' -> #' + v.m.color.getHexString()) });
  o.engine.onUpdate(() => { for (const d of dropped) { d.m.updateMatrix(); const n = sig(d.m); for (const k in n) if (k !== 'par' && n[k] !== d.base[k]) d.hit.add(k); if (d.m.parent) d.hit.add('reattached'); } for (const v of vcs) if (v.m.color.getHexString() !== v.base || (v.m.emissive && v.m.emissive.getHex() && v.m.emissiveIntensity > 0)) v.hit = true; });
  window.__probe = { rec, tick() { for (const [m, r] of rec) { if (m.matrixAutoUpdate) m.updateMatrix(); const n = sig(m); for (const k in n) if (n[k] !== r.base[k]) r.changed.add(k); } },
    report() { const out = []; for (const [m, r] of rec) if (r.changed.size) out.push(r.path + '  [' + [...r.changed].join(',') + ']  geo=' + m.geometry.type + ' mat=' + (m.material.type || 'multi') + ' #' + (m.material.color ? m.material.color.getHexString() : '')); return { total: rec.size, out }; } };
  o.engine.onUpdate(() => window.__probe.tick());
}, roots);
const ids = await s.ev(`__interact.ids()`);
for (const st of [0.235, 0.57, 0.77, 0.88]) {
  await s.p(st, 500);
  for (const id of ids) { await s.page.evaluate((id) => { try { window.__interact.click(id); } catch (e) {} if (window.__ui.modalOpen) window.__ui.closeModal(); }, id); await s.sleep(60); }
  await s.sleep(1500);
}
// hovers fire onHover: sweep the pointer over the canvas at two stations
for (const st of [0.235, 0.77, 0.88]) { await s.p(st, 400); for (let y = 80; y < 780; y += 70) for (let x = 40; x < 1260; x += 60) await s.page.mouse.move(x, y); }
for (let r = 0; r < 2; r++) { for (let p = 0; p <= 1.0001; p += 0.025) await s.p(p, 120); for (let p = 1; p >= -0.0001; p -= 0.025) await s.p(Math.max(0, p), 120); }
for (const h of [13, 18.5, 20, 23]) { await s.tod(h); await s.sleep(300); }
await s.ev(`__office.bus.emit('lights:main', false)`); await s.sleep(500); await s.ev(`__office.bus.emit('lights:main', true)`);
await s.ev(`__office.room.desk.ignite()`); await s.sleep(2500); await s.ev(`__office.room.desk.pokeBox()`); await s.ev(`__office.room.desk.useExtinguisher()`); await s.sleep(4000);
await s.sleep(6000);
console.log('BAKE', JSON.stringify(await s.ev(`__probeBake()`), null, 1));
const rep = await s.ev(`__probe.report()`);
console.log('TOTAL meshes', rep.total, 'changed', rep.out.length);
console.log(rep.out.join('\n'));
console.log('ERRS', s.errs.length);
await s.close();
