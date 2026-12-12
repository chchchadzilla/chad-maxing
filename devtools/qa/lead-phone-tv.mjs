import { open } from './shell-lib.mjs';
const s = await open('?go&noos', { size: [390, 844], mobile: true, dsf: 2 });
await s.tod(13); await s.p(0.57, 5000);
console.log(await s.ev(`(() => { const o = __office, L = o.L, r = __scroll.rig, c = o.engine.camera; const pr = (x, y, z) => { const v = new o.THREE.Vector3(x, y, z).project(c); return [Math.round((v.x * .5 + .5) * innerWidth), Math.round((-v.y * .5 + .5) * innerHeight)]; };
  return JSON.stringify({ TV: L.TV, rig: { yaw: r.yaw, pitch: r.pitch, dy: r.dragYaw, px: r.px, py: r.py }, cam: c.position.toArray().map(v => +v.toFixed(3)), zoom: c.zoom, fov: c.fov, lean: o.room.tv.state.lean,
    centre: pr(L.TV.x, L.TV.y, L.TV.z), zl: pr(L.TV.x, L.TV.y, L.TV.z - L.TV.w / 2), zr: pr(L.TV.x, L.TV.y, L.TV.z + L.TV.w / 2) }); })()`));
await s.close();
