// Real touch session (CDP touch events). usage: node qa/wb-touch.mjs <tag> <w> <h>
import { open } from './wb-lib.mjs';
const tag = process.argv[2] || 'touch';
const W = Number(process.argv[3] || 390), H = Number(process.argv[4] || 844);
const s = await open({ url: '?go&noos&p=0.365', size: [W, H], mobile: true, touch: true, dpr: 2 });
const { page, shot, ev } = s;
const log = (...a) => console.log(...a);
const cdp = await s.context.newCDPSession(page);
await ev(() => { localStorage.removeItem('office.wb.strokes.A'); localStorage.removeItem('office.wb.strokes.B'); });
await s.load();
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1, radiusX: 8, radiusY: 8, force: 1 }] });
async function swipe(x0, y0, x1, y1, steps = 12, hold = 16) {
  await touch('touchStart', x0, y0); await page.waitForTimeout(40);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await page.waitForTimeout(hold); }
  await touch('touchEnd', x1, y1); await page.waitForTimeout(60);
}
async function tap(x, y) { await touch('touchStart', x, y); await page.waitForTimeout(50); await touch('touchEnd', x, y); await page.waitForTimeout(80); }
const wb = () => ev(() => { const w = __office.room.whiteboard; return { side: w.state.side, tool: w.state.tool, hover: w.state.hover, strokes: w.state.strokes, hov: __interact.hoveredId, modal: __ui.modalOpen, y: Math.round(scrollY), p: +__office.state.p.toFixed(4), station: __office.state.station }; });
const scr = (id) => ev((i) => __office.room.whiteboard.test.screenOf(i), id);
const part = (n) => ev((i) => __office.room.whiteboard.test.screenOfPart(i), n);
const vis = (p) => p && p[0] > 4 && p[0] < W - 4 && p[1] > 4 && p[1] < H - 4;

await page.waitForTimeout(500);
await shot(`wb-${tag}-station.png`);
log('start', JSON.stringify(await wb()));
// which stickies are on screen at all?
const ids = await ev(() => __office.room.whiteboard.test.ids());
let on = 0; const onIds = [];
for (const id of ids) { const p = await scr(id); if (vis(p)) { on++; onIds.push(id); } }
log('stickies on screen', on, 'of', ids.length);
for (const n of ['black', 'red', 'blue', 'green', 'eraser', 'knob']) log(' part', n, JSON.stringify(await part(n)), vis(await part(n)) ? 'on screen' : 'OFF SCREEN');

// 1. finger with no marker: vertical swipe on the board scrolls the page
let a = await wb();
await swipe(W * 0.5, H * 0.55, W * 0.5, H * 0.35, 10);
await page.waitForTimeout(900);
let b = await wb();
log('SWIPE no tool: scrollY', a.y, '->', b.y, 'strokes', JSON.stringify(b.strokes), b.y !== a.y ? 'PAGE SCROLLED (ok)' : 'DID NOT SCROLL');
await ev(() => window.__setScroll(0.365)); await page.waitForTimeout(1200);

// 2. tap a sticky: dossier
const target = onIds[Math.floor(onIds.length / 2)];
{ const p = await scr(target); await tap(p[0], p[1]); await page.waitForTimeout(800);
  const t = await ev(() => document.querySelector('.project-card .pc-stamp span')?.textContent || null);
  log('TAP sticky', target, '-> dossier', t, t === target ? 'OK' : 'FAIL', JSON.stringify(await wb()));
  await shot(`wb-${tag}-dossier.png`);
  const x = await ev(() => { const r = document.querySelector('.project-card .card-x').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await tap(x[0], x[1]); await page.waitForTimeout(900);
  log('  after close', JSON.stringify(await wb()));
  await shot(`wb-${tag}-after-close.png`); }

// 3. tap a marker (if reachable), then a finger must draw and the page must not scroll
let picked = null;
for (const n of ['red', 'blue', 'green', 'black']) { const p = await part(n); if (vis(p)) { await tap(p[0], p[1]); await page.waitForTimeout(700); const st = await wb(); log('TAP marker', n, JSON.stringify(p), '-> tool', st.tool); if (st.tool === n) { picked = n; break; } } }
await shot(`wb-${tag}-marker.png`);
if (!picked) { log('no marker reachable by tap; selecting via API to continue'); await ev(() => __office.room.whiteboard.setTool('red')); await page.waitForTimeout(500); }
a = await wb();
await swipe(W * 0.3, H * 0.42, W * 0.7, H * 0.6, 14);       // diagonal
await swipe(W * 0.5, H * 0.38, W * 0.5, H * 0.62, 14);      // straight down: the direction the page scrolls in
await page.waitForTimeout(700);
b = await wb();
log('SWIPE with tool: scrollY', a.y, '->', b.y, 'strokes', JSON.stringify(a.strokes), '->', JSON.stringify(b.strokes), b.y === a.y && b.strokes.A === a.strokes.A + 2 ? 'DREW, NO SCROLL (ok)' : 'FAIL');
await shot(`wb-${tag}-drawn.png`);
// stroke length check: did the vertical stroke get cut by pointercancel?
log('stroke pts', JSON.stringify(await ev(() => (localStorage.getItem('office.wb.strokes.A') || '').split(';').map((q) => q.length))));
// 4. put the marker back; swipe scrolls again
await ev(() => __office.room.whiteboard.setTool(null)); await page.waitForTimeout(500);
a = await wb(); await swipe(W * 0.5, H * 0.6, W * 0.5, H * 0.4, 10); await page.waitForTimeout(900); b = await wb();
log('SWIPE after put-back: scrollY', a.y, '->', b.y, b.y !== a.y ? 'scrolls again (ok)' : 'STUCK');
await ev(() => { localStorage.removeItem('office.wb.strokes.A'); localStorage.removeItem('office.wb.strokes.B'); });
log('ERRS', s.errs.length, JSON.stringify(s.errs.slice(0, 5)));
await s.close();
