// Where on the rail can a real mouse reach the tower's power button?
import { open } from './shell-lib.mjs';
const s = await open('?go', { size: [1366, 800] });
const pg = s.page;
await s.tod(13);
for (const p of [0.66, 0.70, 0.74, 0.77, 0.80, 0.83, 0.86, 0.88, 0.90, 0.93]) {
  await s.p(p, 1800);
  const at = await s.at('pc-power'); let hit = null;
  if (at && at[0] > 0 && at[0] < 1366 && at[1] > 0 && at[1] < 800) {
    scan: for (const dy of [0, -5, 5, -10, 10, -16, 16]) for (const dx of [0, -5, 5, -10, 10, -16, 16]) { await pg.mouse.move(at[0] + dx, at[1] + dy); await pg.waitForTimeout(90); const h = await s.ev(`__interact.hoveredId`); if (h === 'pc-power') { hit = [dx, dy]; break scan; } }
  }
  // what is under the projected centre?
  await pg.mouse.move(at ? at[0] : 10, at ? at[1] : 10); await pg.waitForTimeout(120);
  console.log('p', p, 'station', await s.ev('__office.state.station'), 'at', JSON.stringify(at && at.slice(0, 2)), 'hit', JSON.stringify(hit), 'under centre:', (await s.ev(`__interact.hoveredId`)));
  if (p === 0.88 || p === 0.83) await s.shot('lead-power-' + p);
}
await s.close();
