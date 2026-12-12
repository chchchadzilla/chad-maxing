// Baseline: TV at each station where it is on screen, day / golden / night / lights off, on + off.
import { open } from './tv-lib.mjs';
const tag = process.argv[2] || 'b0';
const t = await open('?go&noos');
const S = [['room', 0.235], ['walk', 0.455], ['tv', 0.57], ['leave', 0.665], ['desk', 0.77]];
for (const [tod, name] of [[13, 'day'], [18.5, 'gold'], [23, 'night']]) {
  await t.tod(tod);
  for (const [id, p] of S) {
    if (tod !== 13 && (id === 'walk' || id === 'desk')) continue;
    await t.p(p, 1400);
    if (id === 'tv') await t.sleep(3500);
    await t.shot(`tv-${tag}-${name}-${id}`);
    console.log(id, JSON.stringify(await t.tv()));
  }
}
// lights off at night, tv station
await t.ev(`__office.bus.emit('lights:main', false)`);
await t.p(0.57, 1500); await t.sleep(3500);
await t.shot(`tv-${tag}-night-off-tv`);
await t.p(0.235, 1500);
await t.shot(`tv-${tag}-night-off-room`);
await t.tod(13);
await t.p(0.57, 1500); await t.sleep(3500);
await t.shot(`tv-${tag}-day-lightsoff-tv`);
// set off, by hand
await t.ev(`__office.bus.emit('lights:main', true)`);
await t.ev(`__office.room.tv.power(false)`);
await t.sleep(2500);
await t.shot(`tv-${tag}-day-tv-setoff`);
console.log('ERRS', t.errs.length);
await t.close();
