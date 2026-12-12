// Window sizes: HUD overlap, caption crop, OS fit, perf.  node qa/review-room-sizes.mjs <w> <h> <dsf> [mobile]
import { open } from './review-room-lib.mjs';
const [w, h, dsf, mob] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4] || 1), process.argv[5] === 'mobile'];
const tag = `${w}x${h}@${dsf}`;
const s = await open('?go', { size: [w, h], dsf, mobile: mob });
await s.tod(13);
const overlaps = () => s.page.evaluate(() => {
  const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return false; let o = 1; for (let a = el; a && a !== document.body; a = a.parentElement) o *= +getComputedStyle(a).opacity; return o > 0.15; };
  const items = [];
  const add = (name, el) => { if (!vis(el)) return; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return; items.push({ name, l: r.left, t: r.top, r: r.right, b: r.bottom, fs: parseFloat(getComputedStyle(el).fontSize) }); };
  add('brand', document.querySelector('.brand')); add('tools', document.querySelector('.hud-tools')); add('stations', document.querySelector('.stations'));
  document.querySelectorAll('#captions .cap').forEach((c, i) => { if (vis(c)) c.querySelectorAll('h1,h2,p').forEach((e, j) => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); items.push({ name: `cap${i}.${e.tagName}${j}`, l: r.left, t: r.top, r: r.right, b: r.bottom, fs: parseFloat(getComputedStyle(e).fontSize) }); }); });
  const hint = document.querySelector('.hint.on'); if (hint && hint.textContent) { const rg = document.createRange(); rg.selectNodeContents(hint); const r = rg.getBoundingClientRect(); items.push({ name: 'hint', l: r.left, t: r.top, r: r.right, b: r.bottom, fs: parseFloat(getComputedStyle(hint).fontSize) }); }
  add('chip', document.querySelector('.tv-remote-chip.on')); add('readout', document.querySelector('.tv-readout.on'));
  const su = document.getElementById('btn-standup'); if (su && !su.hidden) add('standup', su);
  add('cue', document.querySelector('.scroll-cue'));
  document.querySelectorAll('.panel').forEach((p, i) => add('panel' + i, p));
  const out = [], off = [];
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) off.push(`${a.name} [${Math.round(a.l)},${Math.round(a.t)},${Math.round(a.r)},${Math.round(a.b)}]`);
    for (let j = i + 1; j < items.length; j++) { const b = items[j]; if (a.name.split('.')[0] === b.name.split('.')[0]) continue; const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (ox > 2 && oy > 2) out.push(`${a.name}x${b.name} (${Math.round(ox)}x${Math.round(oy)}px)`); }
  }
  return { overlap: out, offscreen: off, small: items.filter((q) => q.fs < 11).map((q) => q.name + ':' + q.fs) };
});
for (const p of [0, 0.03, 0.235, 0.31, 0.365, 0.5, 0.57, 0.77, 0.88, 0.99]) {
  await s.p(p, p === 0.57 ? 5000 : p === 0.99 ? 7000 : 2200);
  const o = await overlaps();
  const perf = await s.perf(6, 200);
  console.log(`${tag} p=${p}`, JSON.stringify(o), 'perf', JSON.stringify(perf));
  await s.shot(`size-${tag}-p${p}`);
}
const r = await s.ev(`(() => { const e = __office.os?.root.getBoundingClientRect(); return e ? { os: [Math.round(e.left), Math.round(e.top), Math.round(e.right), Math.round(e.bottom)], vw: innerWidth, vh: innerHeight, scale: +(e.width / __office.os.width).toFixed(3), pr: __office.engine.size.pr, quality: __office.state.quality, buf: __office.engine.renderer.domElement.width + 'x' + __office.engine.renderer.domElement.height } : null; })()`);
console.log(tag, 'OS', JSON.stringify(r));
console.log('ERRS', JSON.stringify(s.errs));
await s.close();
