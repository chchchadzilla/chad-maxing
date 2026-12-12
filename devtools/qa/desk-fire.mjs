import { open } from './desk-lib.mjs';
const tag = process.argv[2] || 'f0';
const q = await open('?go&noos');
await q.page.mouse.move(720, 450);
await q.p(0.77, 800);
await q.ev(`__office.room.desk.ignite()`);
await q.sleep(250); await q.shot(`desk-${tag}-ignite-p077`);
await q.sleep(2500);
for (const tod of ['day', 'night']) {
  await q.tod(tod === 'day' ? 13 : 23); await q.sleep(500);
  for (const p of [0.70, 0.77, 0.83, 0.845, 0.86, 0.90, 0.93]) { await q.p(p, 1100); await q.shot(`desk-${tag}-${tod}-p${String(p).replace('.', '')}`); }
}
// pointer parallax extreme right at the seated pose
await q.tod(13); await q.p(0.86, 900); await q.page.mouse.move(1430, 300); await q.sleep(1200); await q.shot(`desk-${tag}-day-p086-right`);
console.log('PERF burning', JSON.stringify(await q.perf(6, 200)));
await q.close();
