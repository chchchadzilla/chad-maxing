import { open } from './furn-lib.mjs';
const tag = process.argv[2] || 'b0';
const s = await open('?go&noos');
console.log('CENSUS furniture', JSON.stringify(await s.census('furniture')));
console.log('CENSUS clock', JSON.stringify(await s.census('clock')));
const stations = [['room', 0.235], ['wb', 0.365], ['approach', 0.455], ['sitdown', 0.49], ['tv', 0.57], ['leave', 0.66], ['desk', 0.77]];
const tods = [['day', 13], ['gold', 18.5], ['night', 23]];
for (const [tn, th] of tods) {
  await s.tod(th); await s.sleep(400);
  for (const [n, p] of stations) { await s.p(p, 1100); await s.shot(`furniture-${tag}-${n}-${tn}`); }
}
await s.lights(false); await s.sleep(600);
for (const [n, p] of stations) { await s.p(p, 1100); await s.shot(`furniture-${tag}-${n}-night-off`); }
await s.tod(13); await s.sleep(400);
for (const [n, p] of [['room', 0.235], ['tv', 0.57]]) { await s.p(p, 1100); await s.shot(`furniture-${tag}-${n}-day-off`); }
await s.lights(true);
console.log('PERF full p=0.235', JSON.stringify((await s.p(0.235), await s.perf())));
console.log('PERF full p=0.57', JSON.stringify((await s.p(0.57), await s.perf())));
console.log('ERRS', s.errs.length);
await s.close();
