// Real OS on the CRT: boot across PC_BOOT, canvas <-> DOM hand-over at OS_VISIBLE, power button, shutdown.
import { open } from './desk-lib.mjs';
const tag = process.argv[2] || 'os0';
const q = await open('?go&osapps=core');
const st = () => q.ev(`({ p: +__office.state.p.toFixed(3), os: __os.state, pcOn: __office.state.pcOn, fire: __office.room.desk.fireState, vis: getComputedStyle(__os.root).visibility, active: document.body.classList.contains('os-active') })`);
// screen quad corners in px vs DOM root rect
const quad = () => q.ev(`(() => { const o = __office, m = o.room.desk.crtScreen, L = o.L.CRT; const pr = (x, y) => { const v = new o.THREE.Vector3(x, y, L.screenZ).project(o.camera); return [+((v.x * .5 + .5) * innerWidth).toFixed(1), +((-v.y * .5 + .5) * innerHeight).toFixed(1)]; };
  const r = __os.root.getBoundingClientRect();
  return { tl: pr(L.screenCx - L.screenW / 2, L.screenCy + L.screenH / 2), br: pr(L.screenCx + L.screenW / 2, L.screenCy - L.screenH / 2), dom: [+r.left.toFixed(1), +r.top.toFixed(1), +r.right.toFixed(1), +r.bottom.toFixed(1)] }; })()`);
const clipAround = async (pad = 60) => { const k = await quad(); const x = Math.max(0, k.tl[0] - pad), y = Math.max(0, k.tl[1] - pad); return { x, y, width: Math.min(1440 - x, k.br[0] - k.tl[0] + pad * 2), height: Math.min(900 - y, k.br[1] - k.tl[1] + pad * 2) }; };
await q.page.mouse.move(720, 450);
for (const p of [0.79, 0.80, 0.81]) { await q.p(p, 1000); console.log('pre-boot', JSON.stringify(await st()), JSON.stringify(await quad())); await q.shot(`desk-${tag}-off-p${String(p).replace('.', '')}`, await clipAround()); }
await q.p(0.83, 500); await q.p(0.85, 600);
console.log('crossed', JSON.stringify(await st())); await q.shot(`desk-${tag}-post-p085`);
await q.sleep(2200); console.log('post+', JSON.stringify(await st())); await q.shot(`desk-${tag}-post2-p085`);
await q.sleep(2200); console.log('splash', JSON.stringify(await st())); await q.shot(`desk-${tag}-splash-p085`);
await q.sleep(4200); console.log('desktop', JSON.stringify(await st())); await q.shot(`desk-${tag}-desktop-p085`);
for (const p of [0.88, 0.93, 0.955, 0.99]) { await q.p(p, 1300); console.log('on', JSON.stringify(await st()), JSON.stringify(await quad())); await q.shot(`desk-${tag}-on-p${String(p).replace('.', '')}`); }
// back across OS_VISIBLE with the desktop up: canvas vs DOM
for (const p of [0.85, 0.81, 0.80, 0.79]) { await q.p(p, 1300); console.log('back', JSON.stringify(await st())); await q.shot(`desk-${tag}-back-p${String(p).replace('.', '')}`, await clipAround()); await q.shot(`desk-${tag}-backfull-p${String(p).replace('.', '')}`); }
console.log('ERRS', q.errs.length);
await q.close();
