import { open, sampler } from './shell-lib.mjs';
const s = await open('?go&noos&p=0.57');
const sm = await sampler(s);
await s.page.mouse.move(640, 60);
for (const [name, h, main] of [['day', 13, true], ['nightoff', 23, false]]) {
  await s.tod(h); await s.ev(`__office.bus.emit('lights:main', ${main})`); await s.sleep(3000);
  const reg = [176, 107, 906, 552];
  const a = await sm.read(reg, 8);
  await s.shot(`shell-base-hoverAB-${name}-off`, { x: 150, y: 80, width: 960, height: 620 });
  // hover pass forced on with an object far from the TV strip (the wall clock)
  await s.ev(`(() => { const sp = __interact.get('clock'); __office.engine.setHover([sp.object]); })()`);
  await s.sleep(400);
  const b = await sm.read(reg, 8);
  await s.shot(`shell-base-hoverAB-${name}-on`, { x: 150, y: 80, width: 960, height: 620 });
  await s.ev(`__office.engine.setHover([])`);
  await s.sleep(300);
  const c = await sm.read(reg, 8);
  console.log(name, 'hover off', JSON.stringify(a), '\n   hover on', JSON.stringify(b), '\n   off again', JSON.stringify(c));
}
await s.close();
