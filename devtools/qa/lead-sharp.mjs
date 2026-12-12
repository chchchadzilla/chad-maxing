import { open } from './shell-lib.mjs';
const tag = process.argv[2] || 'a';
const s = await open('?go', { size: [1366, 800] }); const pg = s.page; await s.tod(13);
await s.p(0.99, 12000);
const w = await pg.evaluate(() => { const e = [...document.querySelectorAll('.w95-window.active button')].find((x) => /close/i.test(x.textContent)); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); if (w) await pg.mouse.click(w[0], w[1]);
await s.ev(`__os.run('explorer "C:/Projects"')`); await pg.waitForTimeout(1500);
// does the pinned transform move while the mouse moves?
const t0 = await s.ev(`document.querySelector('#os-layer > *, #os-layer').style.transform + '|' + (document.querySelector('.os-root')?.parentElement?.style.transform || '')`);
await pg.mouse.move(400, 300, { steps: 10 }); await pg.waitForTimeout(400); await pg.mouse.move(900, 500, { steps: 10 }); await pg.waitForTimeout(600);
const t1 = await s.ev(`document.querySelector('#os-layer > *, #os-layer').style.transform + '|' + (document.querySelector('.os-root')?.parentElement?.style.transform || '')`);
console.log('transform moved with mouse:', t0 !== t1, '| will-change:', await s.ev(`[...document.querySelectorAll('#os-layer, #os-layer *')].filter((e) => e.style.willChange).map((e) => e.className + ':' + e.style.willChange).join(',')`));
await pg.waitForTimeout(1500);
await s.shot('lead-sharp-' + tag, { x: 300, y: 120, width: 520, height: 300 });
console.log('ERRS', s.errs.length); await s.close();
