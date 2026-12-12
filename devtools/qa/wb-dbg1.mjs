import { open } from './wb-lib.mjs';
const s = await open({ url: '?go&noos&p=0.365' });
const { page, shot, ev } = s;
await page.mouse.move(720, 450); await page.waitForTimeout(800);
const part = (n) => ev((i) => __office.room.whiteboard.test.screenOfPart(i), n);
// as a person: coming from the middle of the board down to the black marker
for (let k = 0; k < 4; k++) {
  const p = await part('black'); await page.mouse.move(p[0], p[1], { steps: 6 }); await page.waitForTimeout(300);
  console.log('try', k, p, await ev(() => [__interact.hoveredId, document.getElementById('tooltip').classList.contains('on'), __office.state.station, __office.state.p.toFixed(4)]));
}
await shot('wb-dbg-black.png');
// scan a horizontal line across the tray at the marker's y to see what is hoverable
const p = await part('black');
const row = [];
for (let x = p[0] - 120; x <= p[0] + 120; x += 12) { await page.mouse.move(x, p[1]); await page.waitForTimeout(60); row.push(await ev(() => __interact.hoveredId)); }
console.log(row.join(' | '));
const info = await ev(() => { const w = __office.room.whiteboard; const out = {}; const v = new __office.THREE.Vector3(); for (const n of ['black','red','blue','green']) { const o = w.group.getObjectByName('wb-marker-' + n); const b = new __office.THREE.Box3().setFromObject(o); const c = [b.min.clone(), b.max.clone()].map((q) => { q.project(__office.engine.camera); return [Math.round((q.x + 1) / 2 * innerWidth), Math.round((1 - q.y) / 2 * innerHeight)]; }); out[n] = c; } return out; });
console.log(JSON.stringify(info));
await s.close();
