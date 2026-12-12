import { open, sampler } from './shell-lib.mjs';
const tag = process.argv[2] || 'base';
const s = await open('?go&noos&p=0.57');
const sm = await sampler(s);
await s.tod(13); await s.sleep(2500);
// sweep the pointer from the screen centre down across the bottom edge of the TV to the credenza; log hovered ids
const top = await s.proj(3.55, 1.55, 0.3), edge = await s.proj(3.55, 1.55 - 0.5625 - 0.03, 0.3 + 0.5);
console.log('tv centre', top, 'bottom edge', edge);
let last = null; const seen = [];
for (let y = edge[1] - 60; y <= edge[1] + 90; y += 4) {
  await s.page.mouse.move(edge[0], y); await s.sleep(70);
  const h = await s.ev(`__interact.hoveredId`);
  if (h !== last) { seen.push([y, h]); last = h; }
}
console.log('hover sequence down the bottom edge:', JSON.stringify(seen));
const ledY = seen.find((v) => v[1] === 'led-tv');
if (ledY) {
  await s.page.mouse.move(edge[0], ledY[0] + 4); await s.sleep(500);
  await s.shot(`shell-${tag}-tvhover-day`);
  console.log('tooltip', JSON.stringify(await s.ev(`document.getElementById('tooltip').innerText`)), 'cursor', await s.ev(`document.body.style.cursor`));
  await s.tod(23); await s.ev(`__office.bus.emit('lights:main', false)`); await s.sleep(2500);
  await s.shot(`shell-${tag}-tvhover-nightoff`);
} else console.log('led-tv never hovered on this sweep');
await s.close();
