import { open } from './shell-lib.mjs';
const s = await open('?go', { size: [390, 844], mobile: true, touch: true, dsf: 2 });
const pg = s.page; await s.tod(13);
await s.p(0.57, 5000);
console.log('hint:', await s.ev(`document.querySelector('.hint')?.textContent`), '| tvOn before', await s.ev('__office.state.tvOn'));
const ids = await s.ev(`__interact.ids().filter((i) => /^tv/.test(i))`); console.log(JSON.stringify(ids));
for (const id of ['tv-screen', 'tv-power', 'tv']) { const at = await s.at(id); console.log(id, JSON.stringify(at && at.map((v) => Math.round(v * 100) / 100))); }
const at = (await s.at('tv-screen')) || (await s.at('tv'));
await pg.touchscreen.tap(at[0], at[1]); await pg.waitForTimeout(3000);
console.log('after tap on screen: tvOn', await s.ev('__office.state.tvOn'));
await s.shot('lead-phone-tap-tv');
const pw = await s.at('tv-power'); await pg.touchscreen.tap(pw[0], pw[1]); await pg.waitForTimeout(2000);
console.log('after tap on power: tvOn', await s.ev('__office.state.tvOn'));
await pg.touchscreen.tap(pw[0], pw[1]); await pg.waitForTimeout(2500);
console.log('after 2nd tap on power: tvOn', await s.ev('__office.state.tvOn'));
// remote chip
const chip = await pg.evaluate(() => { const r = document.querySelector('.tv-remote-chip').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await pg.touchscreen.tap(chip[0], chip[1]); await pg.waitForTimeout(900); await s.shot('lead-phone-tap-remote');
// project card fit
await s.p(0.40, 2500); await s.ev(`__ui.showProject('CK-036')`); await pg.waitForTimeout(900);
console.log('card rect', await s.ev(`(() => { const r = document.querySelector('.project-card').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth]; })()`));
await s.shot('lead-phone-tap-card');
await s.ev(`document.querySelector('.modal')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`); await pg.waitForTimeout(500);
await s.ev(`__ui.showIndex()`); await pg.waitForTimeout(900); console.log('index rect', await s.ev(`(() => { const r = document.querySelector('.index-card').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth]; })()`)); await s.shot('lead-phone-tap-index');
console.log('ERRS', s.errs.length);
await s.close();
