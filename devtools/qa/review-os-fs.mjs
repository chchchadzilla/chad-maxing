import { openOs } from './review-os-lib.mjs';
let s = await openOs('');
let P = s.page;
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
const reset = async () => { await s.ev(`(__os.menu.close(), __os.wm.closeAll(), 1)`); await s.sleep(150); };
const texts = () => P.evaluate(() => [...document.querySelectorAll('.w95-msgbox')].map((e) => e.querySelector('.w95-title-text').textContent + ': ' + (e.querySelector('.w95-dialog-text')?.textContent || '') + ' [' + [...e.querySelectorAll('.w95-btn')].map((b) => b.textContent).join('|') + ']'));
const deskSpot = async () => P.evaluate(() => { const r = document.querySelector('.os-icons').getBoundingClientRect(); return { x: r.left + r.width * 0.6, y: r.top + r.height * 0.5 }; });

// A. desktop: New Folder -> delete, twice
for (let i = 0; i < 2; i++) {
  const p = await deskSpot(); await P.mouse.click(p.x, p.y, { button: 'right' }); await s.sleep(250);
  await s.click('.os-menus .w95-menu-item', '^New$'); await s.sleep(450);
  await s.click('.os-menus .w95-menu-item', '^Folder$'); await s.sleep(300);
  await s.key('Enter'); await s.sleep(250);
  log('A' + i + ' desk', await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name)`));
  await s.click('.os-icon', '^New Folder$'); await s.sleep(150);
  await s.key('Delete'); await s.sleep(300); log('A' + i + ' confirm', await texts());
  await s.key('Enter'); await s.sleep(400);
  log('A' + i + ' after', { dialogs: await texts(), desk: await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name)`), bin: await s.ev(`__os.fs.list('C:\\\\Recycled').map(e => e.name)`) });
  if ((await texts()).length) { await s.shot('fs-A-second-delete'); await s.key('Enter'); await s.sleep(200); }
}
// A2. two text docs with same name deleted in turn
for (let i = 0; i < 2; i++) {
  await s.ev(`(__os.fs.write('C:\\\\Chadows\\\\Desktop\\\\note.txt', 'version ${i}'), 1)`); await s.sleep(250);
  await s.click('.os-icon', '^note\\.txt$'); await s.key('Delete'); await s.sleep(300); await s.key('Enter'); await s.sleep(300);
}
log('A2 bin', await s.ev(`__os.fs.list('C:\\\\Recycled').map(e => e.name + '=' + (e.type === 'file' ? __os.fs.read(e.path) : 'dir'))`));
await s.ev(`(__os.fs.list('C:\\\\Chadows\\\\Desktop').filter(e => /New Folder/.test(e.name)).forEach(e => __os.fs.rm(e.path, {recursive:true})), 1)`);

// B. desktop rename a file to the name of an existing folder / to ".."
await s.ev(`(__os.fs.mkdir('C:\\\\Chadows\\\\Desktop\\\\Stuff'), __os.fs.write('C:\\\\Chadows\\\\Desktop\\\\todo.txt', 'x'), 1)`); await s.sleep(300);
await s.click('.os-icon', '^todo\\.txt$'); await s.key('F2'); await s.sleep(200);
await P.keyboard.press('Control+a'); await s.type('Stuff'); await s.key('Enter'); await s.sleep(400);
log('B rename->Stuff', { dialogs: await texts(), desk: await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name)`), stuff: await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop\\\\Stuff').map(e => e.name)`) });
for (const d of await texts()) { await s.key('Enter'); await s.sleep(150); }
await s.ev(`(__os.fs.write('C:\\\\Chadows\\\\Desktop\\\\up.txt', 'x'), 1)`); await s.sleep(300);
await s.click('.os-icon', '^up\\.txt$'); await s.key('F2'); await s.sleep(200);
await P.keyboard.press('Control+a'); await s.type('..'); await s.key('Enter'); await s.sleep(400);
log('B rename->..', { dialogs: await texts(), desk: await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name)`), chadows: await s.ev(`__os.fs.list('C:\\\\Chadows').filter(e => e.type==='file').map(e => e.name)`) });
for (const d of await texts()) { await s.key('Enter'); await s.sleep(150); }
// case-only rename in Explorer via F2
await s.ev(`(__os.fs.write('C:\\\\My Documents\\\\casetest.txt', 'x'), __os.launch('explorer', { path: 'C:\\\\My Documents\\\\casetest.txt' }), 1)`); await s.sleep(600);
await s.key('F2'); await s.sleep(200); await P.keyboard.press('Control+a'); await s.type('CaseTest.txt'); await s.key('Enter'); await s.sleep(400);
log('B2 case rename', { dialogs: await texts(), names: await s.ev(`__os.fs.list('C:\\\\My Documents').map(e => e.name).filter(n => /case/i.test(n))`) });
await reset();

// D/E. long + odd names through Explorer rename
const odd = ['A'.repeat(255) + '.txt', 'B'.repeat(251) + '.txt', 'W'.repeat(120) + ' ' + 'M'.repeat(100) + '.txt', 'a&b.txt', "it's 100% real.txt", '.env', 'résumé (2) — final.txt', '😀 party.txt', 'tab\there.txt', '<b>bold</b>.txt', 'what?.txt', 'trailing.', '   lead.txt', 'CON', 'x'.repeat(300)];
const res = [];
for (const name of odd) {
  await s.ev(`(__os.fs.exists('C:\\\\My Documents\\\\seed.txt') || __os.fs.write('C:\\\\My Documents\\\\seed.txt', 'seed'), __os.wm.closeAll(), __os.launch('explorer', { path: 'C:\\\\My Documents\\\\seed.txt' }), 1)`); await s.sleep(500);
  await s.key('F2'); await s.sleep(150); await P.keyboard.press('Control+a');
  await P.keyboard.insertText(name); await s.key('Enter'); await s.sleep(350);
  const d = await texts();
  res.push({ name: name.length > 40 ? name.slice(0, 20) + '…(' + name.length + ')' : name, dialog: d.map((t) => t.slice(0, 160)), exists: await s.ev(`__os.fs.exists(${JSON.stringify('C:\\My Documents\\' + name)})`), seedLeft: await s.ev(`__os.fs.exists('C:\\\\My Documents\\\\seed.txt')`) });
  for (const _ of d) { await s.key('Enter'); await s.sleep(120); }
}
for (const r of res) log('E', r);
await s.ev(`(__os.wm.closeAll(), __os.launch('explorer', { path: 'C:\\\\My Documents' }), 1)`); await s.sleep(600); await s.shot('fs-E-explorer-large');
await s.ev(`(__os.wm.active.view.setView('details'), 1)`); await s.sleep(300); await s.shot('fs-E-explorer-details');
log('E layout', await P.evaluate(() => { const w = document.querySelector('.w95-window.active'); const v = w.querySelector('.fv'); return { fvScrollW: v.scrollWidth, fvClientW: v.clientWidth, widest: Math.max(...[...v.querySelectorAll('.fv-item')].map((e) => e.offsetWidth)) }; }));
// open the 255-char file in notepad: title + taskbar + properties
const long = 'A'.repeat(255) + '.txt';
if (await s.ev(`__os.fs.exists(${JSON.stringify('C:\\My Documents\\' + long)})`)) {
  await s.ev(`(__os.wm.closeAll(), __os.open(${JSON.stringify('C:\\My Documents\\' + long)}), 1)`); await s.sleep(500); await s.shot('fs-E-notepad-long');
  await s.ev(`(__os.files.properties(${JSON.stringify('C:\\My Documents\\' + long)}), 1)`); await s.sleep(500);
  log('E props size', await s.ev(`(() => { const w = __os.wm.active; return { title: w.title.length, b: w.bounds, screen: [__os.width, __os.height] }; })()`)); await s.shot('fs-E-props-long');
  await reset();
  await s.ev(`(__os.fs.cp(${JSON.stringify('C:\\My Documents\\' + long)}, 'C:\\\\Chadows\\\\Desktop'), 1)`); await s.sleep(400); await s.shot('fs-E-desktop-long');
  // delete prompt with long name
  await s.ev(`(__os.launch('explorer', { path: ${JSON.stringify('C:\\My Documents\\' + long)} }), 1)`); await s.sleep(500); await s.key('Delete'); await s.sleep(400);
  log('E delete-dialog size', await s.ev(`(() => { const w = __os.wm.active; return { b: w.bounds, screen: [__os.width, __os.height], btnVisible: (() => { const b = w.el.querySelector('.w95-btn'); const r = __os.localRect(b); return r.x >= 0 && r.x + r.w <= __os.width && r.y + r.h <= __os.height; })() }; })()`)); await s.shot('fs-E-delete-long'); await s.key('Escape');
}
await reset();
// Start > Documents with a&b.txt
await P.keyboard.press('Control+Escape'); await s.sleep(300); await s.key('d'); await s.sleep(500);
log('E docs menu', await P.evaluate(() => [...document.querySelectorAll('.os-menus .w95-menu')].pop() && [...[...document.querySelectorAll('.os-menus .w95-menu')].pop().querySelectorAll('.w95-menu-label')].map((e) => e.innerHTML.slice(0, 60))));
await s.shot('fs-E-docs-menu'); await s.key('Escape'); await s.key('Escape'); await s.key('Escape');

// F. delete the folder an Explorer window is showing; Notepad with a file inside saves afterwards
await s.ev(`(__os.fs.mkdir('C:\\\\My Documents\\\\T1\\\\T2', { recursive: true }), __os.fs.write('C:\\\\My Documents\\\\T1\\\\T2\\\\deep.txt', 'deep'), __os.launch('explorer', { path: 'C:\\\\My Documents\\\\T1\\\\T2' }), __os.open('C:\\\\My Documents\\\\T1\\\\T2\\\\deep.txt'), 1)`); await s.sleep(600);
const eF = s.errs.length;
await s.ev(`__os.files.recycle(['C:\\\\My Documents\\\\T1'], { ask: false })`); await s.sleep(500);
log('F after delete', { wins: (await s.wins()).map((w) => w.title), errs: s.errs.slice(eF) });
await s.ev(`(__os.wm.windows.find(w => w.appId === 'notepad').focus(), 1)`); await s.sleep(200);
await s.type(' edited'); await s.key('Control+s'); await s.sleep(500);
log('F save after parent deleted', { dialogs: await texts(), wins: (await s.wins()).map((w) => w.title), errs: s.errs.slice(eF) });
await s.shot('fs-F-save-deleted'); for (const _ of await texts()) { await s.key('Enter'); await s.sleep(150); }
await reset();

// G. persistence
const before = await s.ev(`({ docs: __os.fs.list('C:\\\\My Documents').map(e => e.name.slice(0,30)), desk: __os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name.slice(0,30)), bin: __os.fs.list('C:\\\\Recycled').map(e => e.name.slice(0,30)), jlen: (localStorage.getItem('chadows95.fs.v1')||'').length, idx: Object.keys(__os.settings.get('recycle.index', {})) })`);
log('G before', before);
const ctx = s.context; await s.page.close();
const s2 = await openOs('', { context: ctx }); 
const after = await s2.ev(`({ docs: __os.fs.list('C:\\\\My Documents').map(e => e.name.slice(0,30)), desk: __os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name.slice(0,30)), bin: __os.fs.list('C:\\\\Recycled').map(e => e.name.slice(0,30)), jlen: (localStorage.getItem('chadows95.fs.v1')||'').length })`);
log('G after reload', after);
log('G same', JSON.stringify(before.docs) === JSON.stringify(after.docs) && JSON.stringify(before.desk) === JSON.stringify(after.desk) && JSON.stringify(before.bin) === JSON.stringify(after.bin));
log('ERRS', [...s.errs, ...s2.errs]);
await s.browser.close();
