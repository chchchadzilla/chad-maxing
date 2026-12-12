import { openOs } from './review-os-lib.mjs';
const s = await openOs('');
const P = s.page;
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
const reset = async () => { await s.ev(`(__os.menu.close(), __os.wm.closeAll(), 1)`); await s.sleep(150); };
const texts = () => P.evaluate(() => [...document.querySelectorAll('.w95-msgbox')].map((e) => e.querySelector('.w95-title-text').textContent + ': ' + (e.querySelector('.w95-dialog-text')?.textContent || '') + ' [' + [...e.querySelectorAll('.w95-btn')].map((b) => b.textContent).join('|') + ']'));

// E. protected folders through kit.recycle / fs
for (const p of ['C:\\Projects', 'C:\\My Documents', 'C:\\Chadows', 'C:\\Chadows\\Desktop', 'C:\\Recycled', 'C:\\Chadows\\Desktop\\My Projects', 'C:\\Chadows\\Desktop\\README FIRST.txt', 'C:\\Chadows\\Start Menu', 'C:\\Program Files']) {
  const ex = await s.ev(`__os.fs.exists(${JSON.stringify(p)})`);
  if (!ex) { log('E ' + p, 'n/a'); continue; }
  const r = await s.ev(`__os.files.recycle([${JSON.stringify(p)}], { ask: false }).then(() => 'resolved', (e) => 'rejected ' + e.message)`); await s.sleep(300);
  const d = await texts();
  log('E ' + p, { r, dialog: d.map((x) => x.slice(0, 140)), stillThere: await s.ev(`__os.fs.exists(${JSON.stringify(p)})`) });
  for (const _ of d) { await s.key('Enter'); await s.sleep(120); }
}
log('E bin', await s.ev(`__os.fs.list('C:\\\\Recycled').map(e => e.name)`));
log('E desktop icons', await P.evaluate(() => [...document.querySelectorAll('.os-icon')].map((e) => e.textContent.trim())));
// restore everything in the bin through Recycle Bin UI
await s.ev(`(__os.launch('recycle'),1)`); await s.sleep(500);
await s.key('Control+a'); await s.sleep(100);
await s.click('.w95-menubar-item', '^File$'); await s.sleep(150); await s.click('.os-menus .w95-menu-item', '^Restore'); await s.sleep(500);
log('E restore', { d: await texts(), bin: await s.ev(`__os.fs.list('C:\\\\Recycled').map(e => e.name)`), desk: await s.ev(`__os.fs.list('C:\\\\Chadows\\\\Desktop').map(e => e.name)`) });
for (const _ of await texts()) { await s.key('Enter'); await s.sleep(120); }
await reset();

// D. journal overflow: paint saves
await s.ev(`(__os.fs.mkdir('C:\\\\My Documents\\\\Art'), __os.fs.write('C:\\\\My Documents\\\\Art\\\\notes.txt', 'first note'), 1)`);
await s.ev(`(__os.launch('paint'),1)`); await s.sleep(700);
const sizes = [];
for (let i = 0; i < 4; i++) {
  // draw noise so PNG is large
  await s.ev(`(() => { const c = __os.wm.windows.find(w => w.appId === 'paint').canvas; const g = c.getContext('2d'); const im = g.getImageData(0, 0, c.width, c.height); for (let k = 0; k < im.data.length; k += 4) { im.data[k] = Math.random() * 255; im.data[k+1] = Math.random() * 255; im.data[k+2] = Math.random() * 255; im.data[k+3] = 255; } g.putImageData(im, 0, 0); return [c.width, c.height]; })()`);
  await s.key('Control+Shift+s'); await s.sleep(300);
  let w = await s.wins();
  if (!w.some((x) => x.title === 'Save As')) { await s.click('.w95-menubar-item', '^File$'); await s.sleep(150); await s.click('.os-menus .w95-menu-item', '^Save As'); await s.sleep(400); }
  await P.keyboard.press('Control+a'); await P.keyboard.insertText('C:\\My Documents\\Art\\noise' + i + '.bmp'); await s.key('Enter'); await s.sleep(500);
  const d = await texts(); for (const _ of d) { await s.key('Enter'); await s.sleep(150); }
  sizes.push({ i, d: d.map((x) => x.slice(0, 100)), jlen: await s.ev(`(localStorage.getItem('chadows95.fs.v1')||'').length`), jn: await s.ev(`JSON.parse(localStorage.getItem('chadows95.fs.v1')||'[]').length`), status: await P.evaluate(() => document.querySelector('.w95-window.active .w95-statusbar')?.textContent.slice(0, 120)) });
}
for (const z of sizes) log('D save', z);
log('D journal ops', await s.ev(`JSON.parse(localStorage.getItem('chadows95.fs.v1')||'[]').map(r => Object.values(r).filter(v => typeof v === 'string').map(v => v.slice(0, 50)).join(' '))`));
const before = await s.ev(`__os.fs.exists('C:\\\\My Documents\\\\Art') ? __os.fs.list('C:\\\\My Documents\\\\Art').map(e => e.name) : null`);
const ctx = s.context; await s.page.close();
const s2 = await openOs('', { context: ctx });
log('D after reload', { before, after: await s2.ev(`__os.fs.exists('C:\\\\My Documents\\\\Art') ? __os.fs.list('C:\\\\My Documents\\\\Art').map(e => e.name) : null`), docs: await s2.ev(`__os.fs.list('C:\\\\My Documents').map(e => e.name)`), errs: s2.errs });
await s.browser.close();
