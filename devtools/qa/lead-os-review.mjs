// Lead: re-check the OS reviewer's findings after the fixes.
import { openOs } from './lead-os-lib.mjs';
const watchdog = setTimeout(() => { console.log('TIMEOUT: stuck'); process.exit(2); }, 150000);
const s = await openOs('');
const fsx = (js) => s.ev(`(() => { const fs = __os.fs; try { return (${js}); } catch (e) { return 'THROW ' + e.code + ' ' + e.message; } })()`);
const D = 'C:\\\\My Documents';
// 1 journal: folder + three big pictures, then reload
await fsx(`(fs.mkdir('${D}\\\\Art'), fs.write('${D}\\\\Art\\\\notes.txt', 'hello'), 1)`);
for (let i = 0; i < 3; i++) console.log('big write', i, await fsx(`(fs.write('${D}\\\\Art\\\\pic${i}.bmp', '', { meta: { url: 'data:image/png;base64,' + 'A'.repeat(170000) } }), 'ok')`));
for (let i = 0; i < 4; i++) await fsx(`(fs.write('${D}\\\\Art\\\\pic0.bmp', '', { meta: { url: 'data:image/png;base64,' + 'B'.repeat(330000) } }), 'ok')`);
console.log('resave x4 ok; journal chars', await s.ev(`Object.keys(localStorage).map((k) => k + ':' + localStorage[k].length).join(' ')`));
let n = 0, last = ''; for (let i = 0; i < 12; i++) { last = await fsx(`(fs.write('${D}\\\\Art\\\\huge${i}.bmp', '', { meta: { url: 'A'.repeat(330000) } }), 'ok')`); if (last !== 'ok') break; n++; }
console.log('distinct 330k files accepted before full:', n, '| then:', String(last).slice(0, 80));
// rename rules
await fsx(`(fs.write('${D}\\\\casetest.txt', 'x'), fs.write('${D}\\\\other.txt', 'y'), fs.mkdir('${D}\\\\Stuff'), 1)`);
console.log('case rename ->', await fsx(`fs.rename('${D}\\\\casetest.txt', 'CaseTest.txt')`), '| listed as', await fsx(`fs.list('${D}').map((e) => e.name).filter((x) => /case/i.test(x)).join(',')`));
console.log('rename onto folder name ->', await fsx(`fs.rename('${D}\\\\other.txt', 'Stuff')`));
console.log('rename to .. ->', await fsx(`fs.rename('${D}\\\\other.txt', '..')`));
console.log('rename with slash ->', await fsx(`fs.rename('${D}\\\\other.txt', '<b>bold</b>.txt')`));
console.log('rename 259 chars ->', String(await fsx(`fs.rename('${D}\\\\other.txt', 'a'.repeat(255) + '.txt')`)).slice(0, 60));
await s.page.reload({ waitUntil: 'load' }); await s.page.waitForFunction(() => window.__os && window.__os.state === 'desktop', null, { timeout: 60000 }); await s.sleep(800);
console.log('after reload: Art has', await fsx(`fs.exists('${D}\\\\Art') ? fs.list('${D}\\\\Art').map((e) => e.name).join(',') : 'MISSING'`), '| case file', await fsx(`fs.list('${D}').map((e) => e.name).filter((x) => /case/i.test(x)).join(',')`));
// labels
console.log('label', await s.ev(`(async () => { const m = await import('/src/os/wm.js'); const r = m.labelNodes('Flagship AI && Psychometrics'); const q = m.labelNodes('&File'); const z = m.labelNodes('a&&b.txt'); return JSON.stringify([r.text, r.key, q.text, q.key, z.text, z.key]); })()`));
// desktop delete twice + double prompt
await fsx(`(fs.write('C:\\\\Chadows\\\\Desktop\\\\note.txt', 'version 0'), 1)`); await s.sleep(500);
const del = async () => { await s.click('.os-icon', '^note\\.txt$'); await s.key('Delete', 500); const y = await s.find('.w95-window.active button', '^Yes$'); if (y) { await s.page.mouse.click(y.x, y.y); await s.sleep(600); } };
await del(); await fsx(`(fs.write('C:\\\\Chadows\\\\Desktop\\\\note.txt', 'version 1'), 1)`); await s.sleep(500); await del();
console.log('bin holds', await fsx(`fs.list('C:\\\\Recycled').map((e) => e.name + '=' + fs.read(e.path)).join(' | ')`), '| open windows', JSON.stringify(await s.wins()));
await s.ev(`__os.run('notepad')`); await s.sleep(600); await s.click('.w95-window.active textarea', null); await s.type('x');
await s.ev(`(__os.wm.byApp('notepad')[0].close(), 1)`); await s.sleep(500); await s.ev(`(__os.wm.byApp('notepad')[0].close(), 1)`); await s.sleep(500);
console.log('prompts after closing twice:', (await s.wins()).filter((w) => w.title === 'Notepad' && w.app !== 'notepad').length, JSON.stringify((await s.wins()).map((w) => w.title)));
await s.key('n', 500);
// resize grip
await s.ev(`__os.run('notepad')`); await s.sleep(600);
const r0 = await s.ev(`(() => { const w = __os.wm.active; const r = w.el.getBoundingClientRect(); return [r.right, r.bottom, w.w, w.h]; })()`);
await s.page.mouse.move(r0[0] - 9, r0[1] - 9); await s.page.mouse.down(); await s.page.mouse.move(r0[0] + 40, r0[1] + 30, { steps: 5 }); await s.page.mouse.up(); await s.sleep(300);
console.log('grip drag from 9 px inside:', r0[2] + 'x' + r0[3], '->', await s.ev(`__os.wm.active.w + 'x' + __os.wm.active.h`));
// drag far left
const tb = await s.find('.w95-window.active .w95-titlebar', null); await s.page.mouse.move(tb.x - 40, tb.y); await s.page.mouse.down(); await s.page.mouse.move(-900, tb.y, { steps: 6 }); await s.page.mouse.up(); await s.sleep(300);
console.log('dragged far left: x', await s.ev(`__os.wm.active.x`), 'w', await s.ev(`__os.wm.active.w`), 'visible px', await s.ev(`__os.wm.active.x + __os.wm.active.w`));
await s.ev(`__os.fs.reset && __os.fs.reset()`);
console.log('ERRS', s.errs.length, JSON.stringify(s.errs.slice(0, 3)));
clearTimeout(watchdog); await s.close();
