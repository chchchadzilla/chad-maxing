import { open } from './shell-lib.mjs';
const COUNT = `(() => { const o = __office; const out = {}; for (const id of ['shell','windows','lights']) { const g = o.room[id]?.group; if (!g) continue; let meshes = 0, cast = 0, recv = 0, tris = 0, vis = 0; g.traverse((m) => { if (m.isMesh || m.isSprite) { meshes++; if (m.castShadow) cast++; if (m.receiveShadow) recv++; const ge = m.geometry; if (ge) { const n = ge.index ? ge.index.count : ge.attributes.position.count; tris += (n / 3) * (m.isInstancedMesh ? m.count : 1); } } }); out[id] = { meshes, cast, recv, tris: Math.round(tris) }; } const arm = o.room.shell?.arm?.root; if (arm) { let n = 0; arm.traverse((m) => { if (m.isMesh) n++; }); out.arm = n; } out.mem = { geo: o.engine.renderer.info.memory.geometries, tex: o.engine.renderer.info.memory.textures }; let sc = 0; o.scene.traverse((m) => { if (m.isMesh && m.castShadow) sc++; }); out.sceneCasters = sc; return out; })()`;
for (const [name, q] of [['empty', '?go&noos&mods=-'], ['mine', '?go&noos&mods=shell,windows,lights'], ['full', '?go&noos']]) {
  const s = await open(q);
  await s.tod(13);
  console.log('==', name, JSON.stringify(await s.ev(COUNT)));
  for (const p of [0, 0.235, 0.57, 0.77]) { await s.p(p, 1800); console.log('  p=' + p, JSON.stringify(await s.perf(8, 250))); }
  await s.close();
}
