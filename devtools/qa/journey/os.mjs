// OS-on-monitor transition audit. node qa/journey/os.mjs [WxH] [mobile]
import path from 'node:path'; import fs from 'node:fs';
import { launch, logger, ready, setP, SHOTS, BASE, contactSheets } from './lib.mjs';
const [W, H] = (process.argv[2] || '1440x900').split('x').map(Number); const mobile = process.argv[3] === 'mobile';
const tag = `os-${W}`; const log = logger(tag);
const browser = await launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
const page = await context.newPage(); log.attach(page, tag);
await page.goto(`${BASE}?go&osapps=core`, { waitUntil: 'load' }); await ready(page, 3000);
const dir = path.join(SHOTS, 'journey-frames'); fs.mkdirSync(dir, { recursive: true });

// corner error between the projected CRT quad and the CSS-transformed OS root, sampled inside rAF (in sync with the engine frame)
const MEASURE = () => new Promise((res) => requestAnimationFrame(() => {
  const o = window.__office, L = o.osLink, cam = o.engine.camera, THREE = o.THREE;
  const root = o.os.root, cs = getComputedStyle(root);
  const out = { p: +o.state.p.toFixed(4), vis: cs.visibility, pe: cs.pointerEvents, osState: o.os.state, active: document.body.classList.contains('os-active'), standupHidden: document.getElementById('btn-standup').hidden, scale: +(L.scale || 0).toFixed(3), w: L.w, h: L.h };
  if (cs.visibility === 'hidden') return res(out);
  cam.updateMatrixWorld(true); L.mesh.updateWorldMatrix(true, false);
  const v = new THREE.Vector3(); const want = L.corners.map(([x, y]) => { v.set(x, y, 0).applyMatrix4(L.mesh.matrixWorld).project(cam); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]; });
  const m = new DOMMatrix(cs.transform);
  const got = [[0, 0], [L.w, 0], [0, L.h], [L.w, L.h]].map(([x, y]) => { const q = m.transformPoint(new DOMPoint(x, y, 0, 1)); return [q.x / q.w, q.y / q.w]; });
  out.err = +Math.max(...want.map((w, i) => Math.hypot(w[0] - got[i][0], w[1] - got[i][1]))).toFixed(2);
  out.quad = got.map((q) => q.map((n) => Math.round(n)));
  const xs = got.map((q) => q[0]), ys = got.map((q) => q[1]);
  out.crop = { left: Math.round(Math.max(0, -Math.min(...xs))), right: Math.round(Math.max(0, Math.max(...xs) - innerWidth)), top: Math.round(Math.max(0, -Math.min(...ys))), bottom: Math.round(Math.max(0, Math.max(...ys) - innerHeight)) };
  res(out);
}));

// A. 0.78 -> 1.0 in 0.01 steps
const items = [];
for (let i = 78; i <= 100; i++) {
  const p = i / 100; await setP(page, p, i === 85 ? 7500 : 800);   // let the boot finish once after PC_BOOT
  const m = await page.evaluate(MEASURE);
  const file = path.join(dir, `${tag}-${String(i).padStart(3, '0')}.png`); await page.screenshot({ path: file });
  items.push({ file, label: `${tag} p=${p.toFixed(2)} ${m.osState} vis=${m.vis} err=${m.err}px crop=${JSON.stringify(m.crop || {})}` });
  console.log(`STEP p=${p.toFixed(2)} vis=${m.vis} state=${m.osState} active=${m.active} pe=${m.pe} standupHidden=${m.standupHidden} err=${m.err}px scale=${m.scale} crop=${JSON.stringify(m.crop)} quad=${JSON.stringify(m.quad)}`);
}
const sheets = await contactSheets(browser, items, path.join(SHOTS, `journey-${tag}`), H > W ? { cols: 6, rows: 1, cw: 330, ch: Math.round(330 * H / W) } : { cols: 3, rows: 2, cw: 720, ch: Math.round(720 * H / W) });
console.log('SHEETS', sheets.join('\n'));

if (!mobile) {
  // B. pointer parallax at three progress points, four corners; per-frame error
  for (const p of [0.85, 0.9, 0.95]) {
    await setP(page, p, 900);
    for (const [x, y] of [[8, 8], [W - 8, 8], [8, H - 8], [W - 8, H - 8]]) {
      await page.evaluate((M) => { window.__errs = []; window.__stop = false; const fn = new Function('return (' + M + ')')(); const loop = async () => { while (!window.__stop) { const r = await fn(); window.__errs.push(r.err); } }; loop(); }, MEASURE.toString());
      await page.mouse.move(x, y, { steps: 6 }); await page.waitForTimeout(1300);
      const errs = await page.evaluate(() => { window.__stop = true; return window.__errs; });
      const m = await page.evaluate(MEASURE);
      console.log(`PARALLAX p=${p} mouse=${x},${y}: frames=${errs.length} maxErr=${Math.max(...errs.filter((e) => e != null)).toFixed(2)}px settledErr=${m.err}px crop=${JSON.stringify(m.crop)}`);
      await page.screenshot({ path: path.join(dir, `${tag}-parallax-${Math.round(p * 100)}-${x < 100 ? 'L' : 'R'}${y < 100 ? 'T' : 'B'}.png`) });
    }
  }
  await page.mouse.move(W / 2, H / 2);

  // E. not clickable / focusable before interactive
  for (const p of [0.5, 0.9, 0.94]) {
    await setP(page, p, 1200);
    const r = await page.evaluate(() => { const b = document.querySelector('.os-root .w95-start'); const rc = b?.getBoundingClientRect(); const at = rc ? document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2) : null; return { rect: rc ? [Math.round(rc.left), Math.round(rc.top), Math.round(rc.width), Math.round(rc.height)] : null, hitInsideOs: !!at?.closest?.('.os-root'), focusables: [...document.querySelectorAll('.os-root button, .os-root input, .os-root [tabindex], .os-root a[href], .os-root textarea, .os-root select')].filter((e) => e.tabIndex >= 0 && !e.disabled && e.offsetParent !== null).length, vis: getComputedStyle(document.querySelector('.os-root')).visibility }; });
    if (r.rect && r.rect[0] >= 0 && r.rect[1] < H) await page.mouse.click(r.rect[0] + r.rect[2] / 2, r.rect[1] + r.rect[3] / 2);
    await page.waitForTimeout(300);
    const menuOpen = await page.evaluate(() => !!window.__os?.menu?.isOpen);
    await page.evaluate(() => document.activeElement?.blur?.());
    let entered = null;
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); const inOs = await page.evaluate(() => { const a = document.activeElement; return a && a.closest?.('.os-root') ? (a.className || a.tagName).toString().slice(0, 60) : null; }); if (inOs) { entered = `after ${i + 1} tabs -> ${inOs}`; break; } }
    console.log(`PRE-INTERACTIVE p=${p}: osVis=${r.vis} startRect=${JSON.stringify(r.rect)} hitInsideOs=${r.hitInsideOs} startMenuOpenedByClick=${menuOpen} tabbableInOs=${r.focusables} tabEnteredOs=${entered}`);
    await page.evaluate(() => { document.activeElement?.blur?.(); window.__os?.menu?.close?.(); });
  }

  // C. wheel over the OS at interactive progress
  await setP(page, 0.99, 1500);
  let m = await page.evaluate(MEASURE); console.log('AT 0.99', JSON.stringify(m));
  const y0 = await page.evaluate(() => scrollY);
  await page.mouse.move(W / 2, H / 2); await page.mouse.wheel(0, -600); await page.waitForTimeout(900); const y1 = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 600); await page.waitForTimeout(900); const y2 = await page.evaluate(() => scrollY);
  console.log(`WHEEL over OS at 0.99: scrollY ${y0} -> ${y1} (up) -> ${y2} (down)  ${y0 === y1 && y1 === y2 ? 'OK page did not scroll' : '<<< PAGE SCROLLED'}`);
  // wheel outside the OS quad (left margin)
  await page.mouse.move(6, H / 2); await page.mouse.wheel(0, -300); await page.waitForTimeout(1200); const y3 = await page.evaluate(() => scrollY); const st3 = await page.evaluate(MEASURE);
  console.log(`WHEEL beside OS (x=6): scrollY ${y2} -> ${y3}, p=${st3.p} active=${st3.active}`);
  await setP(page, 0.99, 1200);
  // keys
  await page.keyboard.press('PageUp'); await page.waitForTimeout(700); const y4 = await page.evaluate(() => scrollY); await page.keyboard.press('Home'); await page.waitForTimeout(700); const y5 = await page.evaluate(() => scrollY);
  console.log(`KEYS at 0.99: PageUp -> ${y4}, Home -> ${y5} (start ${Math.round(0.99 * 10800)})`);
  await setP(page, 0.99, 1200);
  // real click on Start
  const sb = await page.locator('.os-root .w95-start').boundingBox();
  console.log('START BUTTON box', JSON.stringify(sb));
  if (sb) { await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2); await page.waitForTimeout(500); console.log('START menu open after click:', await page.evaluate(() => !!window.__os?.menu?.isOpen)); await page.screenshot({ path: path.join(SHOTS, `journey-${tag}-startmenu.png`) }); await page.keyboard.press('Escape'); }
  // D. Stand up
  const su = await page.locator('#btn-standup').boundingBox(); console.log('STANDUP box', JSON.stringify(su));
  const topEl = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.className || e.tagName) : null; }, [su.x + su.width / 2, su.y + su.height / 2]);
  await page.mouse.click(su.x + su.width / 2, su.y + su.height / 2); await page.waitForTimeout(2600);
  m = await page.evaluate(MEASURE); console.log(`STANDUP click (top element there: ${topEl}): p=${m.p} active=${m.active} standupHidden=${m.standupHidden} station=${await page.evaluate(() => window.__office.state.station)}`);
  await page.mouse.move(W / 2, H / 2); await page.mouse.wheel(0, -500); await page.waitForTimeout(1500); const m2 = await page.evaluate(MEASURE); console.log(`after standup, wheel up over the monitor: p=${m2.p} ${m2.p < m.p - 0.01 ? 'OK scrolls' : '<<< STUCK'}`);
  await page.mouse.wheel(0, 900); await page.waitForTimeout(1500); const m3 = await page.evaluate(MEASURE); console.log(`then wheel down: p=${m3.p}`);
  // shut down state at door: does the PC stay on when back at the door?
  await setP(page, 0, 1500); console.log('BACK AT DOOR', JSON.stringify(await page.evaluate(() => ({ pcOn: window.__office.state.pcOn, os: window.__os.state, vis: getComputedStyle(window.__os.root).visibility }))));
} else {
  // mobile: tap/scroll behaviour at the computer
  await setP(page, 0.99, 1500);
  let m = await page.evaluate(MEASURE); console.log('MOBILE AT 0.99', JSON.stringify(m));
  await page.screenshot({ path: path.join(SHOTS, `journey-${tag}-at099.png`) });
  const client = await context.newCDPSession(page);
  const swipe = async (x, y0, y1) => { await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] }); for (let i = 1; i <= 8; i++) { await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + (y1 - y0) * i / 8 }] }); await page.waitForTimeout(16); } await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(1500); };
  const a = await page.evaluate(() => scrollY); await swipe(W / 2, H * 0.4, H * 0.75); const b = await page.evaluate(() => scrollY);
  console.log(`MOBILE swipe-down over OS at 0.99: scrollY ${a} -> ${b}`);
  const su = await page.locator('#btn-standup').boundingBox(); console.log('MOBILE STANDUP box', JSON.stringify(su));
  if (su) { await page.touchscreen.tap(su.x + su.width / 2, su.y + su.height / 2); await page.waitForTimeout(2600); m = await page.evaluate(MEASURE); console.log(`MOBILE STANDUP tap: p=${m.p} active=${m.active}`); }
}
console.log('CONSOLE', JSON.stringify(log.summary(), null, 1));
await browser.close();
