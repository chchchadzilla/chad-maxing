import { open } from './shell-lib.mjs';
const s = await open('?go&noos', { size: [1280, 800] });
await s.p(Number(process.argv[2] || 0.235), 1500);
const out = await s.page.evaluate(() => {
  const o = window.__office, T = o.THREE;
  const top = {}; const sub = {};
  const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(o.camera.projectionMatrix, o.camera.matrixWorldInverse));
  const sph = new T.Sphere();
  o.scene.traverse((m) => {
    if (!m.isMesh && !m.isPoints && !m.isLine && !m.isSprite) return;
    let vis = true; const chain = [];
    for (let a = m; a; a = a.parent) { if (!a.visible) vis = false; chain.push(a.name || a.type); }
    if (!vis) return;
    chain.reverse();
    const k = chain[1] || '?'; const k2 = chain.slice(1, 3).join('/');
    const t = top[k] || (top[k] = { meshes: 0, casters: 0, l0: 0, inView: 0, tiny: 0, tinyCasters: 0, tris: 0, inst: 0 });
    t.meshes++;
    if (m.castShadow) t.casters++;
    if (m.layers.mask & 1) t.l0++;
    if (m.isInstancedMesh) t.inst++;
    const g = m.geometry; if (g) { if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
      if (fr.intersectsSphere(sph)) t.inView++;
      if (sph.radius < 0.05) { t.tiny++; if (m.castShadow) t.tinyCasters++; }
      t.tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); }
    const u = sub[k2] || (sub[k2] = 0); sub[k2] = u + 1;
  });
  const subs = Object.entries(sub).sort((a, b) => b[1] - a[1]).slice(0, 45);
  return { top, subs, mem: o.engine.renderer.info.memory, programs: o.engine.renderer.info.programs.length };
});
console.table(out.top);
console.log(out.subs.map(([k, v]) => v + ' ' + k).join('\n'));
console.log(JSON.stringify(out.mem), out.programs);
await s.close();
