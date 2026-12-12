// Real touch gestures (CDP) on a phone viewport: does a swipe-to-scroll click what is under the finger? does hover stick?
import { open } from './review-room-lib.mjs';
const size = process.argv[2] === 'land' ? [844, 390] : [390, 844];
const s = await open('?go&noos', { size, mobile: true, dsf: 2 });
const pg = s.page;
const cdp = await s.context.newCDPSession(pg);
await pg.evaluate(() => {
  window.__ev = []; window.__clicks = [];
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(t, (e) => window.__ev.push(t.replace('pointer', '') + '@' + Math.round(e.clientX) + ',' + Math.round(e.clientY)), true);
  window.__office.bus.on('interact', (id) => window.__clicks.push(id));
});
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
async function swipe(x, y0, y1, steps = 12, gap = 16) {
  await touch('touchStart', x, y0);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x, y0 + ((y1 - y0) * i) / steps); await s.sleep(gap); }
  await touch('touchEnd', x, y1);
}
const report = async (label) => {
  const r = await pg.evaluate(() => { const o = { ev: window.__ev.join(' '), clicks: window.__clicks.slice(), hovered: window.__interact.hoveredId, tip: document.getElementById('tooltip').classList.contains('on') ? document.getElementById('tooltip').textContent : '', p: +window.__office.state.p.toFixed(3), y: Math.round(scrollY), toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent) }; window.__ev = []; window.__clicks = []; return o; });
  console.log(label, JSON.stringify(r));
};
const cx = Math.round(size[0] / 2), cy = Math.round(size[1] / 2);
// 1. at the door: swipe up starting on the door leaf
await report('initial');
await swipe(cx, cy + 150, cy - 150); await s.sleep(1800);
await report('swipe#1 on door (300px)');
await s.shot('touch-after-swipe1-' + size[0]);
// 2. short swipe (finger barely moves: slow start)
await swipe(cx, cy + 40, cy - 40, 6, 30); await s.sleep(1800);
await report('swipe#2 short (80px)');
// 3. go to the room, swipe starting on the window glass / shades area
await s.p(0.235, 2500); await pg.evaluate(() => { window.__ev = []; window.__clicks = []; });
const before = await s.snap();
await swipe(cx, cy - 60, cy - 320); await s.sleep(2500);
await report('swipe#3 in room (upper half)');
const after = await s.snap();
console.log('room swipe changed:', Object.keys(before).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${before[k]} -> ${after[k]}`).join(' | '));
await s.shot('touch-after-swipe3-' + size[0]);
// 4. several swipes through the room: what gets clicked along the way, and does a tooltip/outline linger?
for (let i = 0; i < 6; i++) { await swipe(cx + (i % 2 ? 60 : -60), cy + 200, cy - 200); await s.sleep(1500); await report('walk swipe ' + i); }
await s.shot('touch-walk-end-' + size[0]);
// 5. plain tap, then leave the finger off: does the hover stay?
await s.p(0.235, 2500); await pg.evaluate(() => { window.__ev = []; window.__clicks = []; });
const at = await s.at('light-switch');
console.log('light-switch at', JSON.stringify(at));
await pg.touchscreen.tap(cx, cy); await s.sleep(1500);
await report('tap centre');
await s.shot('touch-after-tap-' + size[0]);
console.log('ERRS', JSON.stringify(s.errs));
await s.close();
