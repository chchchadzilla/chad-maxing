import { openOs } from './review-os-lib.mjs';
const s = await openOs('?scale=1');
const P = s.page;
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
for (const id of ['notepad', 'paint', 'terminal']) {
  await s.ev(`(__os.wm.closeAll(), __os.launch('${id}'), 1)`); await s.sleep(500);
  const map = await P.evaluate(() => {
    const out = {};
    for (const d of ['se', 'sw', 'ne', 'nw']) {
      const e = document.querySelector('.w95-window.active .w95-rs-' + d); const r = e.getBoundingClientRect(); let own = 0, total = 0; const other = {};
      for (let y = Math.ceil(r.top); y < r.bottom; y++) for (let x = Math.ceil(r.left); x < r.right; x++) { total++; const h = document.elementFromPoint(x + 0.5, y + 0.5); if (h === e) own++; else { const k = (h && (h.className || h.tagName)) || 'null'; other[k] = (other[k] || 0) + 1; } }
      out[d] = { size: [Math.round(r.width), Math.round(r.height)], ownPx: own, total, coveredBy: other };
    }
    const grip = document.querySelector('.w95-window.active .w95-statusbar.grip'); out.hasGrip = !!grip && !grip.hidden; out.gripCursor = grip ? getComputedStyle(grip).cursor : null; out.gripAfter = grip ? getComputedStyle(grip, '::after').content : null;
    return out;
  });
  log(id, map);
  // real attempt: grab the visible grip glyph 6px inside the corner
  const b0 = await s.ev(`__os.wm.active.bounds`);
  const c = await P.evaluate(() => { const r = document.querySelector('.w95-window.active').getBoundingClientRect(); return { x: r.right - 8, y: r.bottom - 8 }; });
  await P.mouse.move(c.x, c.y); await P.mouse.down(); await P.mouse.move(c.x + 40, c.y + 30, { steps: 5 }); await P.mouse.up(); await s.sleep(150);
  log(id + ' drag at corner-8px', { b0, b1: await s.ev(`__os.wm.active.bounds`) });
  const c2 = await P.evaluate(() => { const r = document.querySelector('.w95-window.active').getBoundingClientRect(); return { x: r.right - 2, y: r.bottom - 2 }; });
  await P.mouse.move(c2.x, c2.y); await P.mouse.down(); await P.mouse.move(c2.x + 40, c2.y + 30, { steps: 5 }); await P.mouse.up(); await s.sleep(150);
  log(id + ' drag at corner-2px', { b1: await s.ev(`__os.wm.active.bounds`) });
}
await P.screenshot({ path: 'shots/review/rs-grip.png', clip: await P.evaluate(() => { const r = document.querySelector('.w95-window.active').getBoundingClientRect(); return { x: r.right - 60, y: r.bottom - 40, width: 70, height: 50 }; }) });
await s.close();
