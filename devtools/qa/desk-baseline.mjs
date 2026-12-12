// Baseline: every rail pose where the desk is on screen, at day / golden / night / lights-off.
import { open } from './desk-lib.mjs';
const tag = process.argv[2] || 'b0';
const q = await open('?go&noos');
const POSES = [0.235, 0.70, 0.77, 0.83, 0.88, 0.93, 0.99];
const TODS = process.argv[3] ? process.argv[3].split(',') : ['day', 'gold', 'night', 'off'];
for (const tod of TODS) {
  if (tod === 'day') await q.tod(13); if (tod === 'gold') await q.tod(18.5); if (tod === 'night') await q.tod(23);
  if (tod === 'off') { await q.tod(23); await q.ev(`window.__office.bus.emit('lights:main', false)`); }
  await q.sleep(600);
  for (const p of POSES) { await q.p(p, 1100); await q.shot(`desk-${tag}-${tod}-p${String(p).replace('.', '')}`); }
}
console.log('STATS', JSON.stringify(await q.stats()));
await q.close();
