import { open, sampler } from './shell-lib.mjs';
const s = await open('?go&noos&p=0.57');
const sm = await sampler(s);
for (const [name, h, main] of [['day', 13, true], ['night-off', 23, false]]) {
  await s.tod(h); await s.ev(`__office.bus.emit('lights:main', ${main})`); await s.sleep(2500);
  await s.page.mouse.move(640, 60); await s.sleep(600);
  const tl = await s.proj(3.59, 1.55 + 0.59, 0.3 - 1.03), br = await s.proj(3.59, 1.55 - 0.59, 0.3 + 1.03);
  const reg = [Math.min(tl[0], br[0]) - 40, Math.min(tl[1], br[1]) - 40, Math.abs(br[0] - tl[0]) + 80, Math.abs(br[1] - tl[1]) + 80].map(Math.round);
  console.log(name, 'region', reg);
  await sm.start(reg); await s.sleep(500);
  // unrelated props: meh-frame, coffee-maker, tuity (real clicks at their projected centres)
  for (const id of ['meh-frame', 'coffee-maker', 'tuity', 'clock']) {
    const c = await s.at(id); if (!c) continue;
    await s.page.mouse.move(c[0], c[1], { steps: 3 }); await s.sleep(250);
    await s.page.mouse.down(); await s.page.mouse.up(); await s.sleep(700);
  }
  await s.page.mouse.move(640, 60); await s.sleep(500);
  const out = await sm.stop();
  const means = out.map((o) => o[0]), clips = out.map((o) => o[2]);
  console.log(name, 'frames', out.length, 'mean min/max', Math.min(...means), Math.max(...means), 'clip% min/max', Math.min(...clips), Math.max(...clips));
  console.log(' series mean:', means.filter((_, i) => i % 4 === 0).join(' '));
  console.log(' series clip:', clips.filter((_, i) => i % 4 === 0).join(' '));
}
await s.close();
