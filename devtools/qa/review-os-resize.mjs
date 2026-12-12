import { openOs } from './review-os-lib.mjs';
const s = await openOs('');
const P = s.page;
const log = (k, v) => console.log(k, typeof v === 'string' ? v : JSON.stringify(v));
await s.ev(`(__os.launch('notepad'),1)`); await s.sleep(400);
await s.ev(`(__os.wm.active.setBounds(200,100,400,300),1)`); await s.sleep(100);
for (const d of ['se', 'e', 's', 'n', 'w', 'nw']) {
  const info = await P.evaluate((d) => { const e = document.querySelector('.w95-window.active .w95-rs-' + d); const r = e.getBoundingClientRect(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2; const hit = document.elementFromPoint(cx, cy); return { r: [r.x, r.y, r.width, r.height].map(Math.round), cx, cy, hit: hit && hit.className, cs: getComputedStyle(e).cursor }; }, d);
  await P.mouse.move(info.cx, info.cy); await P.mouse.down(); await P.mouse.move(info.cx - 60, info.cy - 60, { steps: 6 }); await P.mouse.up(); await s.sleep(150);
  log('rs ' + d, { info, b: await s.ev(`__os.wm.active.bounds`) });
}
// minimum
{ const e = await P.evaluate(() => { const r = document.querySelector('.w95-window.active .w95-rs-se').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await P.mouse.move(e.x, e.y); await P.mouse.down(); await P.mouse.move(e.x - 400, e.y - 400, { steps: 8 }); await P.mouse.move(e.x - 1500, e.y - 1500, { steps: 8 }); await P.mouse.up(); await s.sleep(200);
  log('min', await s.ev(`__os.wm.active.bounds`)); await s.shot('rs-min-notepad'); }
// drag fully left, then try to drag back from each visible pixel column of the title bar
await s.ev(`(__os.wm.active.setBounds(200,100,400,300),1)`);
{ const t = await P.evaluate(() => { const r = document.querySelector('.w95-window.active .w95-title-text').getBoundingClientRect(); return { x: r.x + 30, y: r.y + 5 }; });
  await P.mouse.move(t.x, t.y); await P.mouse.down(); await P.mouse.move(t.x - 300, t.y, { steps: 5 }); await P.mouse.move(t.x - 3000, t.y, { steps: 5 }); await P.mouse.up(); await s.sleep(200);
  const b = await s.ev(`__os.wm.active.bounds`); log('parked left', b);
  const strip = await P.evaluate(() => { const root = document.querySelector('.os-root').getBoundingClientRect(); const tb = document.querySelector('.w95-window.active .w95-titlebar').getBoundingClientRect(); const out = []; for (let x = Math.ceil(root.left); x < tb.right; x += 2) { const h = document.elementFromPoint(x, tb.top + tb.height / 2); out.push(h ? (h.className || h.tagName) : null); } return { rootLeft: root.left, tbRight: tb.right, classes: out }; });
  log('visible strip', strip);
  await s.shot('rs-parked-left');
  // attempt drag from each x
  let moved = false;
  for (let x = Math.ceil(strip.rootLeft) + 1; x < strip.tbRight; x += 3) { const y = await P.evaluate(() => { const tb = document.querySelector('.w95-window.active .w95-titlebar').getBoundingClientRect(); return tb.top + tb.height / 2; }); await P.mouse.move(x, y); await P.mouse.down(); await P.mouse.move(x + 100, y, { steps: 4 }); await P.mouse.up(); await s.sleep(80); const nb = await s.ev(`__os.wm.active && __os.wm.active.bounds`); if (!nb) { log('window gone at x', x); break; } if (nb.x !== b.x) { moved = true; log('dragged back from x', { x, nb }); break; } }
  log('could drag back', moved); log('wins', await s.wins());
}
// bottom park
await s.ev(`(__os.wm.closeAll(), __os.launch('notepad'), 1)`); await s.sleep(300);
{ const t = await P.evaluate(() => { const r = document.querySelector('.w95-window.active .w95-title-text').getBoundingClientRect(); return { x: r.x + 30, y: r.y + 5 }; });
  await P.mouse.move(t.x, t.y); await P.mouse.down(); await P.mouse.move(t.x, t.y + 300, { steps: 5 }); await P.mouse.move(t.x + 2000, t.y + 3000, { steps: 5 }); await P.mouse.up(); await s.sleep(200);
  log('parked bottom-right', await s.ev(`__os.wm.active.bounds`)); await s.shot('rs-parked-br'); }
log('errs', s.errs);
await s.close();
