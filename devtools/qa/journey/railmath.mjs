// Numerically sample scroll.railAt over the dwell segments to measure drift between identical "hold" keys.
import { launch, ready, BASE } from './lib.mjs';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}?go&noos&mods=-`, { waitUntil: 'load' }); await ready(page, 800);
const out = await page.evaluate(() => {
  const L = window.__office.L, s = window.__scroll, res = [];
  for (let i = 0; i < L.RAIL.length - 1; i++) {
    const a = L.RAIL[i], b = L.RAIL[i + 1];
    const same = a.pos.every((v, k) => Math.abs(v - b.pos[k]) < 1e-9) && a.look.every((v, k) => Math.abs(v - b.look[k]) < 1e-9);
    if (!same) continue;
    let maxPos = 0, maxLook = 0, at = 0, maxAng = 0;
    const dir0 = [a.look[0] - a.pos[0], a.look[1] - a.pos[1], a.look[2] - a.pos[2]]; const n0 = Math.hypot(...dir0);
    for (let k = 0; k <= 200; k++) {
      const p = a.p + (b.p - a.p) * k / 200; const r = s.railAt(p);
      const dp = Math.hypot(r.pos.x - a.pos[0], r.pos.y - a.pos[1], r.pos.z - a.pos[2]);
      const dl = Math.hypot(r.look.x - a.look[0], r.look.y - a.look[1], r.look.z - a.look[2]);
      const d = [r.look.x - r.pos.x, r.look.y - r.pos.y, r.look.z - r.pos.z]; const n = Math.hypot(...d);
      const ang = Math.acos(Math.min(1, (d[0] * dir0[0] + d[1] * dir0[1] + d[2] * dir0[2]) / (n * n0))) * 180 / Math.PI;
      if (dp > maxPos) { maxPos = dp; at = p; } maxLook = Math.max(maxLook, dl); maxAng = Math.max(maxAng, ang);
    }
    const mid = s.railAt((a.p + b.p) / 2);
    res.push({ dwell: `${a.p}-${b.p}`, maxPosDrift_m: +maxPos.toFixed(3), atP: +at.toFixed(3), maxLookDrift_m: +maxLook.toFixed(3), maxAimDrift_deg: +maxAng.toFixed(2), midPos: mid.pos.toArray().map((v) => +v.toFixed(3)), keyPos: a.pos.map((v) => +v.toFixed(3)), midLook: mid.look.toArray().map((v) => +v.toFixed(3)), keyLook: a.look.map((v) => +v.toFixed(3)) });
  }
  // station landing poses
  const st = L.STATIONS.map((x) => { const r = s.railAt(x.p); return { id: x.id, p: x.p, pos: r.pos.toArray().map((v) => +v.toFixed(3)), look: r.look.toArray().map((v) => +v.toFixed(3)), fov: +r.fov.toFixed(1) }; });
  return { res, st };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
