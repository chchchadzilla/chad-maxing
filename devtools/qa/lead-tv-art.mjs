import { open } from './shell-lib.mjs';
const s = await open('?go', { size: [1280, 800] }); const pg = s.page; await s.tod(13);
await s.p(0.57, 5000);
for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter']) { await pg.keyboard.press(k); await pg.waitForTimeout(700); }
await pg.waitForTimeout(2500); await s.shot('lead-tv-settings');
for (const k of ['ArrowDown', 'Enter', 'Backspace', 'ArrowDown', 'ArrowDown', 'Enter', 'Backspace', 'Backspace']) { await pg.keyboard.press(k); await pg.waitForTimeout(600); }
await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(3000); await s.shot('lead-tv-apps');
console.log('ERRS', s.errs.length, JSON.stringify(s.errs.slice(0, 4)));
await s.close();
