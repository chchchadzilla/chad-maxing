// Lead QA: does anything near the TV flash white when unrelated things are clicked with a real mouse?
// Samples every rendered frame of the TV wall region for 900 ms after each click; reports the worst frame.
import { open, sampler } from './shell-lib.mjs';
const s = await open('?go&noos&p=0.57');
const sm = await sampler(s);
for (const [name, h, main] of [['day', 13, true], ['night', 23, true], ['nightoff', 23, false]]) {
  await s.tod(h); await s.ev(`__office.bus.emit('lights:main', ${main})`); await s.sleep(3000);
  const reg = [176, 107, 906, 552];
  await sm.start(reg); await s.sleep(900); const base = await sm.stop();
  const bMax = Math.max(...base.map((f) => f[1])), bClip = Math.max(...base.map((f) => f[2])), bMean = base.reduce((a, f) => a + f[0], 0) / base.length;
  console.log(name, 'baseline frames', base.length, 'mean', bMean.toFixed(1), 'max', bMax, 'clip%', bClip);
  for (const [x, y, what] of [[190, 680, 'pawn'], [815, 695, 'frame'], [1030, 660, 'coffee'], [30, 250, 'clock'], [1220, 340, 'books'], [640, 760, 'console'], [100, 500, 'wall']]) {
    await s.page.mouse.move(x, y, { steps: 5 }); await s.sleep(150);
    await sm.start(reg);
    await s.page.mouse.down(); await s.page.mouse.up();
    await s.sleep(900);
    const out = await sm.stop();
    const mx = Math.max(...out.map((f) => f[1])), clip = Math.max(...out.map((f) => f[2])), means = out.map((f) => f[0]);
    console.log('  click', what, 'frames', out.length, 'mean', Math.min(...means), '..', Math.max(...means), 'max', mx, 'clip%', clip);
  }
}
console.log('ERRS', s.errs?.length ?? 'n/a');
await s.close();
