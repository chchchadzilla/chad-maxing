// Draw calls / triangles / shadow casters. usage: node qa/wb-perf.mjs <tag>
import { open } from './wb-lib.mjs';
const tag = process.argv[2] || 'perf';
async function sample(url, label, p = 0.365) {
  const s = await open({ url });
  const { page, ev } = s;
  await page.mouse.move(720, 450); await page.waitForTimeout(1500);
  const rows = [];
  for (let i = 0; i < 14; i++) { rows.push(await ev(() => { const f = __office.engine.perf; return [f.calls, f.tris, +f.update.toFixed(3), +f.render.toFixed(2), +f.frame.toFixed(2)]; })); await page.waitForTimeout(137); }
  const mm = (k) => [Math.min(...rows.map((r) => r[k])), Math.max(...rows.map((r) => r[k]))];
  const wb = await ev(() => { const g = __office.room.whiteboard?.group; if (!g) return null; let meshes = 0, cast = 0, vis = 0, tris = 0; const mats = new Set(), geos = new Set(); g.traverse((o) => { if (o.isMesh) { meshes++; if (o.castShadow) cast++; let v = true; for (let q = o; q; q = q.parent) if (!q.visible) v = false; const mv = Array.isArray(o.material) ? true : o.material.visible; if (v && mv) { vis++; const ge = o.geometry; tris += (ge.index ? ge.index.count : ge.attributes.position.count) / 3; } (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m)); geos.add(o.geometry); } }); return { meshes, drawn: vis, cast, tris: Math.round(tris), materials: mats.size, geometries: geos.size }; });
  const mem = await ev(() => ({ ...__office.engine.renderer.info.memory }));
  console.log(`${tag} ${label}: calls ${mm(0)} tris ${mm(1)} update ms ${mm(2)} render ms ${mm(3)} frame ms ${mm(4)} mem ${JSON.stringify(mem)} wb ${JSON.stringify(wb)} errs ${s.errs.length}`);
  await s.close();
  return { calls: mm(0), tris: mm(1) };
}
await sample('?go&noos&mods=-&p=0.365', 'empty  p.365');
await sample('?go&noos&mods=whiteboard&p=0.365', 'wb only p.365');
await sample('?go&noos&p=0.365', 'full   p.365');
await sample('?go&noos&p=0.235', 'full   p.235');
