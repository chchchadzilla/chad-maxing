// Where on a phone does a vertical swipe fail to scroll (because an interactive with onDrag/onDown swallows it)?
import { open } from './review-room-lib.mjs';
const size = process.argv[2] === 'land' ? [844, 390] : [390, 844];
const s = await open('?go&noos', { size, mobile: true, dsf: 2 });
const pg = s.page;
const cdp = await s.context.newCDPSession(pg);
await s.tod(13);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
async function swipe(x, y0, y1, steps = 10, gap = 16) {
  await touch('touchStart', x, y0);
  for (let i = 1; i <= steps; i++) { await touch('touchMove', x, y0 + ((y1 - y0) * i) / steps); await s.sleep(gap); }
  await touch('touchEnd', x, y1);
}
const [W, H] = size;
for (const p of [0.235, 0.365, 0.57, 0.77, 0.88]) {
  const rows = [];
  for (const fy of [0.2, 0.35, 0.5, 0.65, 0.8]) {
    let row = '';
    for (const fx of [0.2, 0.5, 0.8]) {
      await s.p(p, p === 0.57 ? 3500 : 1500);
      const x = Math.round(W * fx), y = Math.round(H * fy);
      const under = await pg.evaluate(([x, y]) => { const o = window.__office; const rc = new o.THREE.Raycaster(); rc.layers.enableAll(); rc.setFromCamera(new o.THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), o.camera); const el = document.elementFromPoint(x, y); return el && el.closest('[data-ui]') ? 'UI' : ''; }, [x, y]);
      const y0 = await pg.evaluate(() => scrollY);
      const d = Math.min(120, y - 10);
      await swipe(x, y, y - d); await s.sleep(700);
      const y1 = await pg.evaluate(() => scrollY);
      const hov = await pg.evaluate(() => window.__interact.hoveredId);
      row += `  [${fx},${fy}] ${y1 - y0 > 20 ? 'scrolls' : 'STUCK(' + (hov || under || '?') + ')'}`;
    }
    rows.push(row);
  }
  console.log(`p=${p} ${W}x${H}\n` + rows.join('\n'));
}
console.log('ERRS', JSON.stringify(s.errs));
await s.close();
