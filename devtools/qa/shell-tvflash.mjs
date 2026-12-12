import { open } from './shell-lib.mjs';
const tag = process.argv[2] || 'base';
const s = await open('?go&noos&p=0.57');
await s.tod(13);
await s.sleep(2500);
console.log('ids', JSON.stringify(await s.ev(`__interact.ids()`)));
// brightness probe: read LED instance colours + lamp intensity + halo colours of the tv strip
const probe = () => s.ev(`(() => { const L = __office.room.lights; const st = L.strips.find(s => s.id === 'tv'); const a = st.mesh.instanceColor.array; let mx = 0; for (let i = 0; i < a.length; i++) mx = Math.max(mx, a[i]); const g = st.glow.instanceColor.array; let gm = 0; for (let i = 0; i < g.length; i++) gm = Math.max(gm, g[i]); return { led: +mx.toFixed(3), glow: +gm.toFixed(3), lamp: +st.lamps[0].light.intensity.toFixed(3), hover: __interact.hoveredId, hoverOn: __office.engine.passes.hover.enabled }; })()`);
console.log('before', JSON.stringify(await probe()));
await s.shot(`shell-${tag}-tvflash-0`);
const pts = [[185, 690], [820, 700], [1040, 680], [1230, 340], [20, 250], [640, 400]];
let n = 1;
for (const [x, y] of pts) {
  await s.page.mouse.move(x, y, { steps: 6 });
  await s.sleep(120);
  console.log('hover', x, y, JSON.stringify(await probe()));
  await s.page.mouse.down(); await s.page.mouse.up();
  await s.sleep(60);
  console.log(' click+60', JSON.stringify(await probe()));
  await s.shot(`shell-${tag}-tvflash-${n}a`);
  await s.sleep(350);
  await s.shot(`shell-${tag}-tvflash-${n}b`);
  console.log(' click+500', JSON.stringify(await probe()));
  n++;
}
await s.close();
