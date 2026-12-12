import { open } from './furn-lib.mjs';
const q = process.argv[2] || '?go&noos&mods=furniture,clock';
const s = await open(q);
for (const mod of ['furniture', 'clock']) {
  console.log('CENSUS', mod, JSON.stringify(await s.census(mod)));
}
const rows = await s.page.evaluate(() => {
  const o = window.__office, g = o.room.furniture.group, by = {}, big = [];
  g.traverse((m) => {
    if (!m.isMesh && !m.isSprite) return;
    const path = []; for (let p = m.parent; p && p !== g; p = p.parent) path.unshift(p.name || p.type);
    const key = path.slice(0, 2).join('/') || '(root)';
    const ge = m.geometry; const t = Math.round((ge.index ? ge.index.count : ge.attributes.position.count) / 3);
    let vis = true; for (let p = m; p; p = p.parent) if (!p.visible) vis = false;
    const r = by[key] || (by[key] = { meshes: 0, vis: 0, tris: 0, casters: 0, draws: 0 });
    r.meshes++; r.tris += t; if (vis) { r.vis++; r.draws += Array.isArray(m.material) ? new Set(m.material).size : 1; } if (m.castShadow && vis) r.casters++;
    big.push([t, path.join('/') + ' :: ' + (ge.type || '')]);
  });
  big.sort((a, b) => b[0] - a[0]);
  return { by, big: big.slice(0, 30) };
});
let tot = { meshes: 0, vis: 0, tris: 0, casters: 0, draws: 0 };
for (const [k, r] of Object.entries(rows.by)) { console.log(k.padEnd(40), JSON.stringify(r)); for (const f in tot) tot[f] += r[f]; }
console.log('TOTAL'.padEnd(40), JSON.stringify(tot));
if (process.argv[3]) for (const b of rows.big) console.log(b[0], b[1]);
console.log('PERF', JSON.stringify(await s.perf()));
await s.close();
