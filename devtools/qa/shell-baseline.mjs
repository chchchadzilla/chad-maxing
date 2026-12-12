import { open } from './shell-lib.mjs';
const tag = process.argv[2] || 'base';
const only = process.argv[3] ? process.argv[3].split(',').map(Number) : null;
const q = process.argv[4] || '?go&noos';
const s = await open(q);
const PS = only || [0, 0.09, 0.125, 0.165, 0.235, 0.365, 0.57, 0.77, 0.88, 0.99];
const TODS = [['day', 13], ['gold', 18.5], ['night', 23]];
for (const [name, h] of TODS) {
  await s.tod(h);
  for (const p of PS) { await s.p(p, 1300); await s.shot(`shell-${tag}-${name}-p${String(p).replace('.', '')}`); }
}
await s.tod(23);
await s.ev(`__office.bus.emit('lights:main', false)`);
await s.sleep(1500);
for (const p of PS) { await s.p(p, 1300); await s.shot(`shell-${tag}-nightoff-p${String(p).replace('.', '')}`); }
await s.close();
