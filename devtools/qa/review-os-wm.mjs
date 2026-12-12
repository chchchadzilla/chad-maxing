import { openOs } from './review-os-lib.mjs';
const s = await openOs('');
const P = s.page;
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
const reset = async () => { await s.ev(`(__os.menu.close(), __os.wm.closeAll(), 1)`); await s.sleep(150); };
const rectOf = (sel) => P.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);

// 1. Alt+F4 with no window, keys on empty desktop
await s.key('Alt+F4'); await s.key('Escape'); await s.key('Enter'); await s.key('Delete'); await s.key('F2'); await s.key('Escape');
log('1 altf4-empty wins', await s.wins());

// 2. menu label escaping for names containing '&'
await s.ev(`(__os.launch('browser'),1)`); await s.sleep(500);
await s.click('.w95-menubar-item', '^Favorites$'); await s.sleep(200);
log('2 fav menu rows', await P.evaluate(() => [...document.querySelectorAll('.os-menus .w95-menu-item .w95-menu-label')].map((e) => e.innerHTML).filter((t) => /<u>|&amp;/.test(t)).slice(0, 12)));
await s.key('Escape'); await reset();
await s.ev(`(__os.launch('project'),1)`); await s.sleep(500);
await s.click('.w95-menubar-item', '^Go$'); await s.sleep(150);
await s.click('.w95-menu-item', '^Categories'); await s.sleep(450);
log('2 cat menu rows', await P.evaluate(() => [...document.querySelectorAll('.os-menus .w95-menu-item .w95-menu-label')].map((e) => e.innerHTML).filter((t) => /Flagship|Browser|Security/.test(t))));
await s.key('Escape'); await s.key('Escape'); await reset();

// 3. Notepad dirty: close -> prompt; then taskbar context menu Close again -> duplicate prompts?
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(400);
await s.type('hello world');
await s.click('.w95-window.active .w95-tb-close', null); await s.sleep(300);
log('3a after X', await s.wins());
await s.click('.w95-task', 'Notepad', { button: 'right' }); await s.sleep(200);
log('3b sys menu', await P.evaluate(() => [...document.querySelectorAll('.os-menus .w95-menu-item')].map((e) => e.textContent + (e.classList.contains('disabled') ? ' [dis]' : ''))));
await s.click('.os-menus .w95-menu-item', '^Close'); await s.sleep(300);
log('3c after taskbar Close', await s.wins());
await s.shot('wm-3-double-prompt');
// answer the top prompt "No" -> what happens to the other?
const e3 = s.errs.length;
await s.key('n'); await s.sleep(300);
log('3d after N', await s.wins());
await s.key('n'); await s.sleep(300);
log('3e after N', { wins: await s.wins(), errs: s.errs.slice(e3) });
await reset();

// 4. File dialog owner closed via End Task / taskbar close while dialog is open
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(400);
await s.key('Control+o'); await s.sleep(500);
log('4a open dialog', await s.wins());
const e4 = s.errs.length;
await s.ev(`(__os.wm.windows.find(w => w.appId === 'notepad').close(), 1)`); await s.sleep(400);
log('4b owner closed', { wins: await s.wins(), errs: s.errs.slice(e4), active: await s.ev(`__os.wm.active && __os.wm.active.title`), shields: await P.evaluate(() => document.querySelectorAll('.w95-shield, .w95-sysshield').length) });
await reset();

// 5. Dirty notepad -> Save As dialog -> close owner by force (Close Program > End Task)
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(400);
await s.type('abc'); await s.key('Control+s'); await s.sleep(500);
log('5a save dialog', await s.wins());
await P.keyboard.press('Control+Alt+Delete'); await s.sleep(400);
log('5b taskman', await s.wins());
await s.click('.w95-btn', '^End Task$'); await s.sleep(400);
log('5c after end task', { wins: await s.wins(), errs: s.errs.slice(e4) });
await s.key('Escape'); await reset();

// 6. Ctrl+Alt+Del twice = restart; with dirty notepad
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(300); await s.type('dirty');
await P.keyboard.press('Control+Alt+Delete'); await s.sleep(300);
await P.keyboard.press('Control+Alt+Delete'); await s.sleep(600);
log('6 after 2x CAD', { state: await s.ev(`__os.state`), wins: await s.wins() });
await s.shot('wm-6-cad-twice');
// resolve whatever is up
for (let i = 0; i < 3; i++) { const w = await s.wins(); if (w.some((x) => /Notepad$/.test(x.title) === false && x.modal)) { await s.key('n'); await s.sleep(300); } }
await s.sleep(500);
log('6b', { state: await s.ev(`__os.state`), wins: await s.wins() });
await P.waitForFunction(() => window.__os.state === 'desktop', null, { timeout: 30000 }).catch(() => log('6c', 'never returned to desktop'));
await s.sleep(1500); log('6d', { state: await s.ev(`__os.state`), wins: await s.wins() }); await reset();

// 7. 20 windows
const e7 = s.errs.length;
for (let i = 0; i < 20; i++) await s.ev(`(__os.launch('notepad'),1)`);
await s.sleep(500);
log('7 tasks', await P.evaluate(() => { const t = [...document.querySelectorAll('.w95-task')].map((b) => Math.round(b.getBoundingClientRect().width)); const tb = document.querySelector('.w95-tasks').getBoundingClientRect(); const tray = document.querySelector('.w95-tray').getBoundingClientRect(); const last = document.querySelector('.w95-task:last-child').getBoundingClientRect(); return { n: t.length, widths: [...new Set(t)], lastRight: Math.round(last.right), trayLeft: Math.round(tray.left), overflow: last.right > tray.left + 1, tbH: Math.round(tb.height) }; }));
await s.shot('wm-7-twenty');
await s.ev(`(__os.wm.cascade(),1)`); await s.sleep(200); await s.ev(`(__os.wm.tile('v'),1)`); await s.sleep(200);
log('7 tile widths', await s.ev(`[...new Set(__os.wm.windows.map(w => w.w))]`));
await s.shot('wm-7-tile');
await s.ev(`(__os.wm.tile('h'),1)`); await s.sleep(200);
log('7 tileh', await s.ev(`__os.wm.windows.map(w => [w.y, w.h]).slice(0,22)`));
await s.shot('wm-7-tileh');
await s.ev(`(__os.wm.minimizeAll(),1)`); await s.sleep(300);
log('7 after minimizeAll', { active: await s.ev(`__os.wm.active && __os.wm.active.title`), errs: s.errs.slice(e7) });
await reset();

// 8. drag window off-screen in every direction
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(300);
for (const [dx, dy, name] of [[-3000, 0, 'left'], [3000, 0, 'right'], [0, 3000, 'down'], [0, -3000, 'up']]) {
  const t = await rectOf('.w95-window.active .w95-title-text');
  await P.mouse.move(t.x + 30, t.y + 5); await P.mouse.down(); await P.mouse.move(t.x + 30 + dx / 2, t.y + 5 + dy / 2, { steps: 4 }); await P.mouse.move(t.x + 30 + dx, t.y + 5 + dy, { steps: 4 }); await P.mouse.up(); await s.sleep(150);
  const b = await s.ev(`(() => { const w = __os.wm.active; const tb = w.el.querySelector('.w95-titlebar'); const r = __os.localRect(tb); const vis = Math.max(0, Math.min(r.x + r.w, __os.width) - Math.max(r.x, 0)); const wa = __os.workArea(); return { b: w.bounds, titleVisibleW: vis, titleY: r.y, waH: wa.h, grabbable: vis >= 20 && r.y >= 0 && r.y + 10 < wa.h }; })()`);
  log('8 drag ' + name, b);
}
await s.shot('wm-8-offscreen');
// 9. resize to minimum via se handle + via nw
{
  await s.ev(`(__os.wm.active.setBounds(200,100,400,300),1)`); await s.sleep(100);
  const r = await rectOf('.w95-window.active .w95-rs-se');
  await P.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await P.mouse.down(); await P.mouse.move(r.x - 1500, r.y - 1500, { steps: 5 }); await P.mouse.up(); await s.sleep(150);
  log('9 min size', await s.ev(`__os.wm.active.bounds`)); await s.shot('wm-9-min');
}
await reset();
// 9b min-size for every app: resize each to 1x1 through API and check for content overflow beyond window
for (const id of ['explorer', 'project', 'paint', 'browser', 'media', 'imageview', 'find', 'terminal', 'slopcop', 'bugsweep', 'calc', 'controlpanel']) {
  await s.ev(`(__os.launch('${id}'),1)`); await s.sleep(400);
  const r = await rectOf('.w95-window.active .w95-rs-se');
  if (!r) { log('9b ' + id, 'not resizable'); await reset(); continue; }
  await P.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await P.mouse.down(); await P.mouse.move(r.x - 900, r.y - 900, { steps: 5 }); await P.mouse.up(); await s.sleep(350);
  log('9b ' + id, await s.ev(`(() => { const w = __os.wm.active; const b = w.body; return { b: w.bounds, bodyScroll: [b.scrollWidth - b.clientWidth, b.scrollHeight - b.clientHeight] }; })()`));
  await s.shot('wm-9b-' + id);
  await reset();
}

// 10. maximize/minimize/restore sequences
await s.ev(`(__os.launch('explorer'),1)`); await s.sleep(400);
const seq = [];
const st = () => s.ev(`(() => { const w = __os.wm.windows.find(w => w.appId === 'explorer'); return w.state + ' ' + JSON.stringify(w.bounds) + ' active=' + w.active; })()`);
await s.dbl('.w95-window.active .w95-title-text', null); seq.push('dbl:' + await st());
await s.click('.w95-window.active .w95-tb-min', null); await s.sleep(300); seq.push('min:' + await st());
await s.click('.w95-task', null); await s.sleep(300); seq.push('task:' + await st());
await s.click('.w95-task', null); await s.sleep(300); seq.push('task2:' + await st());
await s.click('.w95-task', null, { button: 'right' }); await s.sleep(200); await s.click('.os-menus .w95-menu-item', '^Restore'); await s.sleep(300); seq.push('ctxRestore:' + await st());
await s.click('.w95-task', null, { button: 'right' }); await s.sleep(200); seq.push('menu:' + await P.evaluate(() => [...document.querySelectorAll('.os-menus .w95-menu-item')].map((e) => e.textContent + (e.classList.contains('disabled') ? '[dis]' : '')).join(',')));
await s.click('.os-menus .w95-menu-item', '^Restore'); await s.sleep(300); seq.push('ctxRestore2:' + await st());
await s.ev(`(__os.setResolution(640,480),1)`); await s.sleep(300); seq.push('res640:' + await st());
await s.ev(`(__os.setResolution(1024,768),1)`); await s.sleep(300); seq.push('res1024:' + await st());
await s.ev(`(__os.wm.active && __os.wm.active.restore(), __os.wm.windows[0].setBounds(700,500,300,220), 1)`); await s.sleep(100);
await s.ev(`(__os.setResolution(640,480),1)`); await s.sleep(300); seq.push('res640 normal:' + await st());
await s.ev(`(__os.setResolution(800,600),1)`); await s.sleep(300);
log('10', seq);
await reset();
log('ERRS total', s.errs);
await s.close();
