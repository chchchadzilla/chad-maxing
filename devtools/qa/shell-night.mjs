import { open } from './shell-lib.mjs';
const tag = process.argv[2] || 'night';
const ps = (process.argv[3] || '0.235,0.57,0.77').split(',').map(Number);
const modes = (process.argv[4] || 'solid').split(',');
const s = await open('?go&noos');
await s.tod(23); await s.ev(`__office.bus.emit('lights:main', false)`); await s.sleep(2500);
for (const m of modes) {
  await s.ev(`__office.room.lights.setMode('${m}')`);
  for (const p of ps) { await s.p(p, 1500); await s.shot(`shell-${tag}-${m}-p${String(p).replace('.', '')}`); }
}
await s.ev(`__office.room.lights.setMode('solid')`);
await s.close();
