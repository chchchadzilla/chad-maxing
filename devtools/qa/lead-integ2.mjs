// Lead QA: real click on a whiteboard sticky -> card (tooltip gone), then PC view chips; then phone touch taps.
import { open } from './shell-lib.mjs';
const mode = process.argv[2] || 'desk';
const s = await open('?go', mode === 'phone' ? { size: [390, 844], mobile: true, touch: true, dsf: 2 } : { size: [1366, 800] });
const pg = s.page; await s.tod(13);
const tap = async (x, y) => { if (mode === 'phone') await pg.touchscreen.tap(x, y); else { await pg.mouse.move(x, y, { steps: 5 }); await pg.waitForTimeout(350); await pg.mouse.click(x, y); } };
await s.p(0.40, 3000);
const ids = await s.ev(`__interact.ids().filter((i) => /^wb-|sticky|note/.test(i)).slice(0, 40)`);
console.log('ids', JSON.stringify(ids).slice(0, 400));
// find a sticky whose projected centre is on screen and really hovered there
let opened = null;
for (const id of ids) {
  const at = await s.at(id); if (!at || at[0] < 20 || at[0] > innerW() - 20 || at[1] < 80 || at[1] > innerH() - 120) continue;
  if (mode !== 'phone') { await pg.mouse.move(at[0], at[1], { steps: 4 }); await pg.waitForTimeout(400); const at2 = await s.at(id); await pg.mouse.move(at2[0], at2[1]); await pg.waitForTimeout(300); if ((await s.ev('__interact.hoveredId')) !== id) continue; await pg.mouse.click(at2[0], at2[1]); }
  else await pg.touchscreen.tap(at[0], at[1]);
  await pg.waitForTimeout(1100);
  if (await s.ev('__ui.modalOpen')) { opened = id; break; }
}
function innerW() { return mode === 'phone' ? 390 : 1366; } function innerH() { return mode === 'phone' ? 844 : 800; }
console.log('opened by real ' + (mode === 'phone' ? 'tap' : 'click') + ':', opened, 'modal', await s.ev('__ui.modalOpen'), 'hovered', await s.ev('__interact.hoveredId'), 'tooltip on', await s.ev(`(() => { const t = document.querySelector('.tooltip'); return t ? getComputedStyle(t).opacity : 'none'; })()`));
await s.shot('integ2-' + mode + '-card');
// Open on the PC by real tap
const b = await pg.evaluate(() => { const e = [...document.querySelectorAll('button')].find((x) => /open on the pc/i.test(x.textContent)); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
if (b) { await tap(b[0], b[1]); await pg.waitForTimeout(mode === 'phone' ? 16000 : 14000); }
console.log('after Open on the PC:', JSON.stringify(await s.ev(`({ station: __office.state.station, os: __os.state, win: __os.wm.active && __os.wm.active.title, active: document.body.classList.contains('os-active') })`)));
await s.shot('integ2-' + mode + '-pc');
// Start menu by real tap
const st = await pg.evaluate(() => { const r = document.querySelector('.w95-start').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; });
await tap(st[0], st[1]); await pg.waitForTimeout(700);
console.log('start button', JSON.stringify(st.map(Math.round)), 'menu open', await s.ev(`!!document.querySelector('.os-menus > *')`));
await s.shot('integ2-' + mode + '-start');
if (mode === 'phone') { const su = await pg.evaluate(() => { const r = document.querySelector('#btn-standup').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await pg.touchscreen.tap(su[0], su[1]); await pg.waitForTimeout(3000); console.log('stood up', await s.ev('__office.state.station')); await s.p(0.57, 4000); const tv = await s.at('tv-power'); if (tv) { await pg.touchscreen.tap(tv[0], tv[1]); await pg.waitForTimeout(2500); } console.log('tv', JSON.stringify(tv && tv.slice(0, 2).map(Math.round)), 'tvOn', await s.ev('__office.state.tvOn')); await s.shot('integ2-phone-tv'); }
console.log('ERRS', s.errs.length);
await s.close();
