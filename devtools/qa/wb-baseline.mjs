import { open } from './wb-lib.mjs';
const tag = process.argv[2] || 'base';
const s = await open({ url: '?go&noos&p=0.235' });
const { page, shot, setP, ev } = s;
for (const [name, hour, lights] of [['day', 13, true], ['gold', 18.5, true], ['night', 23, true], ['off', 23, false]]) {
  await ev(([h, l]) => { __office.room.windows?.setTimeOfDay?.(h); __office.bus.emit('lights:main', l); }, [hour, lights]);
  for (const p of [0.235, 0.31, 0.365, 0.43]) {
    if (name !== 'day' && (p === 0.31 || p === 0.43)) continue;
    await setP(p, 1500);
    await page.mouse.move(720, 30);
    await page.waitForTimeout(700);
    await shot(`wb-${tag}-${name}-p${String(p).replace('0.', '')}.png`);
  }
}
console.log('ERRS', s.errs.length);
await s.close();
