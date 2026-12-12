// Lead pass: every station at day / night / night with main lights off. Run with cwd = devtools.
import { open } from './shell-lib.mjs';
const ST = [['door', 0], ['door-arm', 0.1], ['room', 0.235], ['whiteboard', 0.365], ['tv', 0.57], ['desk', 0.77], ['sit', 0.88], ['computer', 0.99]];
const mode = process.argv[2] || 'day';
const VP = { m390: { size: [390, 844], mobile: true, dsf: 2 }, t820: { size: [820, 1180], mobile: true, dsf: 1.5 }, l1366: { size: [1366, 768] } }[process.argv[4]] || { size: [1280, 800] };   // 4th arg: viewport
const s = await open(mode === 'os' ? '?go' : '?go&noos', VP);
if (mode === 'night' || mode === 'off') await s.tod(23);
if (mode === 'day' || mode === 'os') await s.tod(13);
if (mode === 'off') await s.ev(`__office.bus.emit('lights:main', false)`);
for (const [name, p] of ST) {
  await s.p(p, mode === 'os' && p > 0.8 ? 6000 : 1600);
  await s.shot(`lead${process.argv[3] || ''}-${mode}-${name}`);
  console.log(name, JSON.stringify(await s.perf(6, 120)), 'ids', await s.ev(`__interact.ids().length`));
}
console.log('ERRS', s.errs.length);
await s.close();
