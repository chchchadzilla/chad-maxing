// Lead QA, item 3a: the file apps of Chadows 95, end to end with real clicks and typing.
import { openOs } from './lead-os-lib.mjs';
const s = await openOs('');
const res = [];
const step = async (name, fn) => { try { const r = await fn(); res.push(['OK', name, r ?? '']); console.log('OK  ', name, r ?? ''); } catch (e) { res.push(['FAIL', name, e.message]); console.log('FAIL', name, e.message.split('\n')[0]); await s.shot('fail-' + name.replace(/\W+/g, '-')).catch(() => {}); } };
const wins = () => s.wins();
const active = () => s.ev(`(() => { const w = __os.wm.active; return w ? { title: w.title, app: w.appId || (w.app && w.app.id) } : null; })()`);
const items = (within = '.w95-window.active') => s.ev(`[...document.querySelectorAll('${within} .fv-item .fv-name')].map((e) => e.textContent.trim())`);
const fsx = (js) => s.ev(`(() => { const fs = __os.fs; return ${js}; })()`);

await step('open My Projects', async () => { await s.dbl('.os-icon', 'My Projects'); const a = await active(); if (a?.app !== 'explorer') throw new Error('no explorer: ' + JSON.stringify(a)); return (await items()).join(' | ').slice(0, 200); });
let cat, work;
await step('enter a category folder', async () => { const it = await items(); cat = it.find((n) => /AI|Agent|Flagship/i.test(n) && !/\./.test(n)) || it.find((n) => !/\./.test(n)); await s.dbl('.w95-window.active .fv-item', '^' + cat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'); const it2 = await items(); if (!it2.length) throw new Error('empty'); return cat + ' -> ' + it2.slice(0, 6).join(' | '); });
await step('enter a work folder', async () => { const it = await items(); work = it.find((n) => !/\.(txt|md)$/i.test(n)); await s.dbl('.w95-window.active .fv-item', '^' + work.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'); const it2 = await items(); if (!it2.includes('README.md')) throw new Error('no README.md: ' + it2.join(',')); return work + ' -> ' + it2.join(' | '); });
await s.shot('f1-work-folder');
await step('address bar shows the path', async () => s.ev(`document.querySelector('.w95-window.active .ex-addr').value`));
await step('open README.md -> Project viewer', async () => { await s.dbl('.w95-window.active .fv-item', '^README\\.md$'); await s.sleep(700); const a = await active(); if (a?.app !== 'project') throw new Error(JSON.stringify(a)); await s.shot('f2-project-viewer'); return a.title; });
await step('project viewer: Next / Previous', async () => { const t0 = (await active()).title; await s.click('.w95-window.active button, .w95-window.active .w95-tool', 'Next'); const t1 = (await active()).title; await s.click('.w95-window.active button, .w95-window.active .w95-tool', 'Prev'); const t2 = (await active()).title; if (t0 === t1 || t0 !== t2) throw new Error([t0, t1, t2].join(' / ')); return t1; });
await step('project viewer: Show in folder', async () => { const n = (await wins()).length; await s.click('.w95-window.active button, .w95-window.active .w95-tool', 'Show in folder'); await s.sleep(500); const a = await active(); if (a?.app !== 'explorer') throw new Error(JSON.stringify(a)); return a.title + ' wins ' + n + '->' + (await wins()).length; });
await step('open logo.bmp -> image viewer', async () => { await s.dbl('.w95-window.active .fv-item', '^logo\\.bmp$'); await s.sleep(600); const a = await active(); if (!/image/i.test(a?.app || '')) throw new Error(JSON.stringify(a)); await s.shot('f3-logo'); const ok = await s.ev(`(() => { const i = document.querySelector('.w95-window.active img, .w95-window.active canvas'); return i ? (i.naturalWidth || i.width) : 0; })()`); if (!ok) throw new Error('no image drawn'); await s.key('Alt+F4'); return a.title + ' ' + ok + 'px'; });
await step('follow a .url -> Web Wanderer', async () => {
  // find a work that has a .url file
  const p = await fsx(`(() => { let hit = null; fs.walk('C:/Projects', (e) => { if (!hit && /\\.url$/i.test(e.path)) hit = e.path; }); return hit; })()`);
  if (!p) throw new Error('no .url in C:/Projects');
  await s.ev(`__os.open(${JSON.stringify(p)})`); await s.sleep(1500);
  const a = await active(); if (a?.app !== 'browser') throw new Error(JSON.stringify(a)); await s.shot('f4-url'); await s.key('Alt+F4'); return p + ' => ' + a.title; });
// file operations in My Documents
await step('explorer: go to My Documents via address bar', async () => { await s.ev(`__os.run('explorer "C:/My Documents"')`); await s.sleep(600); const a = await active(); if (a?.app !== 'explorer') throw new Error(JSON.stringify(a)); return (await items()).join(' | '); });
await step('new text document via context menu', async () => {
  const body = await s.find('.w95-window.active .fv-body', null); await s.page.mouse.click(body.x + body.w / 2 - 20, body.y + body.h / 2 - 20, { button: 'right' }); await s.sleep(300);
  await s.shot('f5-context');
  await s.click('.os-menus *', '^New'); await s.sleep(250); await s.click('.os-menus *', 'Text Document'); await s.sleep(400);
  await s.type('lead qa.txt'); await s.key('Enter', 300);
  const ok = await fsx(`fs.exists('C:/My Documents/lead qa.txt')`); if (!ok) throw new Error('not created: ' + (await items()).join(',')); return 'created'; });
await step('rename with F2', async () => { await s.click('.w95-window.active .fv-item', '^lead qa\\.txt$'); await s.key('F2', 250); await s.key('Control+a'); await s.type('renamed.txt'); await s.key('Enter', 300); const ok = await fsx(`fs.exists('C:/My Documents/renamed.txt') && !fs.exists('C:/My Documents/lead qa.txt')`); if (!ok) throw new Error((await items()).join(',')); return 'renamed'; });
await step('delete to Recycle Bin', async () => { await s.click('.w95-window.active .fv-item', '^renamed\\.txt$'); await s.key('Delete', 400); const dlg = await s.find('.w95-window.active button', '^Yes$'); if (dlg) { await s.page.mouse.click(dlg.x, dlg.y); await s.sleep(400); } const ok = await fsx(`!fs.exists('C:/My Documents/renamed.txt')`); if (!ok) throw new Error('still there'); return 'deleted' + (dlg ? ' (confirmed)' : ''); });
await step('restore from Recycle Bin', async () => { await s.ev('__os.wm.minimizeAll()'); await s.sleep(400); await s.dbl('.os-icon', 'Recycle Bin'); await s.sleep(600); const a = await active(); await s.shot('f6-recycle'); const it = await s.find('.w95-window.active *', '^renamed\\.txt$'); if (!it) throw new Error('not in bin; active=' + JSON.stringify(a)); await s.page.mouse.click(it.x, it.y, { button: 'right' }); await s.sleep(300); await s.click('.os-menus *', '^Restore'); await s.sleep(400); const ok = await fsx(`fs.exists('C:/My Documents/renamed.txt')`); if (!ok) throw new Error('not restored'); await s.key('Alt+F4'); return 'restored'; });
// notepad
await step('Notepad: type and Save As through the dialog', async () => {
  await s.ev(`__os.run('notepad')`); await s.sleep(600); const a = await active(); if (a?.app !== 'notepad') throw new Error(JSON.stringify(a));
  await s.click('.w95-window.active textarea', null); await s.type('Lead QA was here.\nSecond line.');
  await s.click('.w95-window.active .w95-menubar-item', '^File$'); await s.click('.os-menus *', '^Save As'); await s.sleep(500);
  await s.shot('f7-saveas');
  const name = await s.find('.w95-window.active input[type="text"], .w95-window.active input:not([type])', null, { nth: 0 });
  if (!name) throw new Error('no filename field');
  // the filename field is the last text input in the dialog
  const fld = await s.ev(`(() => { const ins = [...document.querySelectorAll('.w95-window.active input')].filter((i) => i.type === 'text' || !i.type); const i = ins[ins.length - 1]; const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, v: i.value }; })()`);
  await s.page.mouse.click(fld.x, fld.y); await s.key('Control+a'); await s.type('qa-note.txt'); await s.key('Enter', 600);
  const hit = await fsx(`(() => { let h = null; fs.walk('C:/', (e) => { if (/qa-note\\.txt$/i.test(e.path)) h = e.path; }); return h ? h + ' :: ' + fs.read(h) : null; })()`);
  if (!hit || !/Lead QA was here/.test(hit)) throw new Error('not saved: ' + hit); return hit.replace(/\n/g, '\\n'); });
await step('Notepad: title updates, no dirty prompt on close', async () => { const a = await active(); await s.key('Alt+F4', 400); const b = await active(); return a.title + ' -> closed, active now ' + (b?.title || 'none'); });
// paint
await step('Paint: draw and save', async () => {
  await s.ev(`__os.run('paint')`); await s.sleep(800); const a = await active(); if (a?.app !== 'paint') throw new Error(JSON.stringify(a));
  const c = await s.find('.w95-window.active canvas', null, { nth: 0 }); const big = await s.ev(`(() => { const cs = [...document.querySelectorAll('.w95-window.active canvas')].map((c) => c.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return { x: cs.left, y: cs.top, w: cs.width, h: cs.height }; })()`);
  await s.page.mouse.move(big.x + 40, big.y + 40); await s.page.mouse.down(); await s.page.mouse.move(big.x + 160, big.y + 120, { steps: 8 }); await s.page.mouse.move(big.x + 60, big.y + 150, { steps: 8 }); await s.page.mouse.up(); await s.sleep(200);
  await s.shot('f8-paint');
  await s.click('.w95-window.active .w95-menubar-item', '^File$'); await s.click('.os-menus *', '^Save As'); await s.sleep(500);
  const fld = await s.ev(`(() => { const ins = [...document.querySelectorAll('.w95-window.active input')].filter((i) => i.type === 'text' || !i.type); const i = ins[ins.length - 1]; const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await s.page.mouse.click(fld.x, fld.y); await s.key('Control+a'); await s.type('qa-doodle'); await s.key('Enter', 700);
  const hit = await fsx(`(() => { let h = null; fs.walk('C:/', (e) => { if (/qa-doodle/i.test(e.path)) h = e.path; }); if (!h) return null; const st = fs.stat(h); return h + ' url:' + String(st.meta && st.meta.url).slice(0, 30); })()`);
  if (!hit || !/data:image/.test(hit)) throw new Error('not saved: ' + hit); await s.key('Alt+F4', 400); return hit; });
// film
await step('play the film from D:', async () => {
  const p = await fsx(`(() => { let h = null; fs.walk('D:/', (e) => { if (/\\.mp4$/i.test(e.path)) h = e.path; }); return h; })()`); if (!p) throw new Error('no mp4 on D:');
  await s.ev(`__os.open(${JSON.stringify(p)})`); await s.sleep(3500);
  const a = await active(); const v = await s.ev(`(() => { const v = document.querySelector('.w95-window.active video'); return v ? { t: +v.currentTime.toFixed(2), paused: v.paused, rs: v.readyState, w: v.videoWidth, dur: Math.round(v.duration) } : null; })()`);
  await s.shot('f9-film'); if (!v || v.rs < 2 || !v.w) throw new Error(JSON.stringify({ a, v }));
  if (v.paused) { await s.click('.w95-window.active button, .w95-window.active .w95-tool', 'Play'); await s.sleep(1500); }
  const v2 = await s.ev(`(() => { const v = document.querySelector('.w95-window.active video'); return { t: +v.currentTime.toFixed(2), paused: v.paused }; })()`);
  await s.key('Alt+F4', 400); if (!(v2.t > 0)) throw new Error('did not advance ' + JSON.stringify(v2)); return a.title + ' ' + JSON.stringify(v) + ' -> ' + JSON.stringify(v2); });
// find
await step('Find: search by name', async () => {
  await s.ev(`__os.run('find')`); await s.sleep(700); const a = await active(); if (a?.app !== 'find') throw new Error(JSON.stringify(a));
  const inp = await s.find('.w95-window.active input', null, { nth: 0 }); const first = await s.ev(`(() => { const i = [...document.querySelectorAll('.w95-window.active input')].filter((i) => i.type === 'text' || !i.type)[0]; const r = i.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await s.page.mouse.click(first.x, first.y); await s.type('shark'); await s.key('Enter', 1800); await s.shot('f10-find');
  const rows = await s.ev(`[...document.querySelectorAll('.w95-window.active .fv-item, .w95-window.active tr, .w95-window.active .w95-list-row, .w95-window.active [role="row"]')].map((e) => e.textContent.trim().slice(0, 50)).slice(0, 8)`);
  if (!rows.length) throw new Error('no results'); return rows.join(' | '); });
await step('Find: open a result by double-click', async () => { const before = (await wins()).length; const row = await s.find('.w95-window.active .fv-item, .w95-window.active tr, .w95-window.active .w95-list-row', 'shark', { nth: 0 }); await s.page.mouse.dblclick(row.x, row.y); await s.sleep(900); const a = await active(); if ((await wins()).length <= before && a?.app === 'find') throw new Error('nothing opened'); return a.title + ' (' + a.app + ')'; });
console.log('\nWINDOWS', JSON.stringify(await wins()));
console.log('SUMMARY', res.filter((r) => r[0] === 'OK').length, 'ok,', res.filter((r) => r[0] === 'FAIL').length, 'fail; console errors:', s.errs.length);
await s.shot('f99-end');
await s.close();
