import { openOs } from './lead-os-lib.mjs';
const s = await openOs('');
await s.ev(`__os.run('notepad')`); await s.sleep(600);
await s.click('.w95-window.active textarea', null); await s.type('x');
await s.click('.w95-window.active .w95-menubar-item', '^File$'); await s.click('.os-menus *', '^Save As'); await s.sleep(600);
await s.shot('b1');
console.log(await s.ev(`(() => { const out = []; for (const [x, y] of [[262, 418], [258, 414], [266, 420], [270, 418]]) { const els = document.elementsFromPoint(x, y).slice(0, 5).map((e) => e.tagName + '.' + (typeof e.className === 'string' ? e.className : '') + '#' + e.id); out.push(els.join(' < ')); } return out.join('\\n'); })()`));
console.log(await s.ev(`JSON.stringify([...__os.wm.windows].map((w) => { const r = w.el.getBoundingClientRect(); return [w.title, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }))`));
await s.close();
