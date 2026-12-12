import { openOs } from './review-os-lib.mjs';
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(2); }, 100000);
const s = await openOs('');
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
// protected folders: direct fs calls (no dialogs)
log('E', await s.ev(`['C:\\\\Projects','C:\\\\My Documents','C:\\\\Chadows','C:\\\\Recycled','C:\\\\Program Files'].map(p => { try { __os.fs.mv(p, 'C:\\\\Recycled\\\\x'); return p + ' MOVED'; } catch (e) { return p + ' ' + (e.code || e.message); } })`));
// journal overflow with paint-sized payloads (paint.js caps one picture at ~330k chars)
const r = await s.ev(`(() => { const fs = __os.fs; const out = [];
  fs.mkdir('C:\\\\My Documents\\\\Art'); fs.write('C:\\\\My Documents\\\\Art\\\\notes.txt', 'first note');
  for (let i = 0; i < 3; i++) { fs.write('C:\\\\My Documents\\\\Art\\\\pic' + i + '.bmp', '', { meta: { url: 'data:image/jpeg;base64,' + 'A'.repeat(170000), paint: true } }); const j = localStorage.getItem('chadows95.fs.v1') || ''; out.push({ i, jlen: j.length, ops: JSON.parse(j || '[]').length }); }
  return { out, live: fs.list('C:\\\\My Documents\\\\Art').map(e => e.name) }; })()`);
log('D before reload', r);
const ctx = s.context; await s.page.close();
const s2 = await openOs('', { context: ctx });
log('D after reload', await s2.ev(`({ art: __os.fs.exists('C:\\\\My Documents\\\\Art') ? __os.fs.list('C:\\\\My Documents\\\\Art').map(e => e.name) : 'FOLDER GONE', jlen: (localStorage.getItem('chadows95.fs.v1')||'').length })`));
log('errs', [...s.errs, ...s2.errs]);
await s.browser.close(); process.exit(0);
