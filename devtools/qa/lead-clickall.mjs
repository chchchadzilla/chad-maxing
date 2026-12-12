// Lead pass: click every registered interactive twice via the test hook, at the room overview, and report errors per id.
import { open } from './shell-lib.mjs';
const s = await open('?go&noos', { size: [1280, 800] });
await s.p(0.235, 1200);
const ids = await s.ev(`__interact.ids()`);
console.log('IDS', ids.length, ids.join(' '));
const bad = [];
for (const id of ids) {
  const before = s.errs.length;
  for (let k = 0; k < 2; k++) {
    await s.page.evaluate((id) => { try { window.__interact.click(id); } catch (e) { console.error('click threw ' + id + ': ' + (e.stack || e.message)); } }, id);
    await s.sleep(140);
    await s.page.evaluate(() => { if (window.__ui.modalOpen) window.__ui.closeModal(); });
  }
  await s.sleep(120);
  if (s.errs.length > before) bad.push(id);
}
await s.sleep(2500);
console.log('BAD', JSON.stringify(bad));
console.log('STATE', JSON.stringify(await s.ev(`({p:__office.state.p, station:__office.state.station, tvOn:__office.state.tvOn, modal:__ui.modalOpen})`)));
await s.shot('lead-clickall-after');
// reversibility: forward and back twice
for (let r = 0; r < 2; r++) { for (let p = 0; p <= 1.0001; p += 0.05) await s.p(p, 220); for (let p = 1; p >= -0.0001; p -= 0.05) await s.p(Math.max(0, p), 220); }
await s.sleep(1500);
await s.shot('lead-reverse-door');
console.log('ERRS', s.errs.length, JSON.stringify(s.errs.slice(0, 20)));
await s.close();
