// Fine near-plane scan, real wheel scrolling, station nav, keyboard scrolling. node qa/journey/nav.mjs
import path from 'node:path';
import { launch, logger, ready, setP, SNAP, NEAR, SHOTS, BASE } from './lib.mjs';
const log = logger('nav');
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }); log.attach(page, 'nav');
await page.goto(`${BASE}?go&noos`, { waitUntil: 'load' }); await ready(page, 3000);
const st = () => page.evaluate(() => ({ p: +window.__office.state.p.toFixed(4), y: Math.round(scrollY), max: document.documentElement.scrollHeight - innerHeight, station: window.__office.state.station, nav: document.querySelector('.stations button.on')?.dataset.station, hash: location.hash, door: +window.__office.room.shell.door.pivot.rotation.y.toFixed(3), arm: window.__office.room.shell.arm.root.visible, shades: +window.__office.room.windows.openness.toFixed(2), tv: window.__office.state.tvOn, stopped: window.__scroll.lenis.isStopped }));

// --- A. fine near scan ---------------------------------------------------
if (!process.argv.includes('skipnear')) {
  let worst = [];
  for (let i = 0; i <= 400; i++) { const p = i / 400; await setP(page, p, 90); const n = await page.evaluate(NEAR, 13); if (n.min < 0.3) worst.push(`p=${p.toFixed(4)} near=${n.min} ${n.name} @${n.at}`); }
  console.log('NEARSCAN (<0.30m):', worst.length ? '\n' + worst.join('\n') : 'none');
  await setP(page, 0, 1500);
}

// --- B. wheel ------------------------------------------------------------
await page.mouse.move(720, 450);
console.log('START', JSON.stringify(await st()));
// single notch: sample p per frame for 1.6 s
const series = async (dy) => { await page.evaluate(() => { window.__ps = []; const t0 = performance.now(); const f = () => { window.__ps.push([Math.round(performance.now() - t0), +window.__office.state.p.toFixed(5), Math.round(scrollY)]); if (performance.now() - t0 < 1800) requestAnimationFrame(f); }; requestAnimationFrame(f); }); await page.mouse.wheel(0, dy); await page.waitForTimeout(1900); return page.evaluate(() => window.__ps); };
for (const dy of [100, 120, 1200]) {
  const s = await series(dy); const ps = s.map((x) => x[1]); let nonMono = 0, maxStep = 0; for (let i = 1; i < ps.length; i++) { if (ps[i] < ps[i - 1] - 1e-6) nonMono++; maxStep = Math.max(maxStep, ps[i] - ps[i - 1]); }
  const end = s[s.length - 1]; const settle = s.find((x) => Math.abs(x[1] - end[1]) < 0.0005);
  console.log(`WHEEL dy=${dy}: frames=${s.length} p ${ps[0]}→${end[1]} (Δy=${end[2] - s[0][2]}px) nonMonotonic=${nonMono} maxFrameStep=${maxStep.toFixed(5)} settle≈${settle?.[0]}ms`);
}
// small notches to the bottom
let t0 = Date.now(), n = 0, last = -1, stuck = 0; const stationSeq = [];
while (n < 1500) { await page.mouse.wheel(0, 240); await page.waitForTimeout(40); n++; if (n % 10 === 0) { const s = await st(); if (stationSeq[stationSeq.length - 1] !== `${s.station}/${s.nav}`) stationSeq.push(`${s.station}/${s.nav}`); if (s.y === last) stuck++; else stuck = 0; last = s.y; if (s.y >= s.max - 1 || stuck > 8) break; } }
await page.waitForTimeout(2500);
console.log(`DOWN small notches: ${n} wheels, ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(await st()), 'stations:', stationSeq.join(' > '));
await page.screenshot({ path: path.join(SHOTS, 'journey-wheel-bottom.png') });
// back up with large deltas
t0 = Date.now(); n = 0; last = -1; stuck = 0; const seq2 = [];
while (n < 400) { await page.mouse.wheel(0, -1500); await page.waitForTimeout(60); n++; if (n % 4 === 0) { const s = await st(); if (seq2[seq2.length - 1] !== `${s.station}/${s.nav}`) seq2.push(`${s.station}/${s.nav}`); if (s.y === last) stuck++; else stuck = 0; last = s.y; if (s.y <= 0 || stuck > 8) break; } }
await page.waitForTimeout(3000);
console.log(`UP large: ${n} wheels, ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(await st()), 'stations:', seq2.join(' > '));
await page.screenshot({ path: path.join(SHOTS, 'journey-wheel-top-again.png') });
// violent: a huge fling down then immediately up
await page.mouse.wheel(0, 30000); await page.waitForTimeout(150); await page.mouse.wheel(0, -30000); await page.waitForTimeout(4000);
console.log('FLING down+up', JSON.stringify(await st()));
// wheel over HUD elements (brand, nav) still scrolls?
await page.mouse.move(120, 40); await page.mouse.wheel(0, 600); await page.waitForTimeout(1500); console.log('WHEEL over brand', JSON.stringify(await st()));
await page.mouse.move(1415, 450); await page.mouse.wheel(0, 600); await page.waitForTimeout(1500); console.log('WHEEL over nav', JSON.stringify(await st()));
await page.mouse.move(720, 450);

// --- C. keyboard scrolling -----------------------------------------------
for (const k of ['End', 'Home', 'PageDown', 'Space', 'ArrowDown']) { await page.keyboard.press(k); await page.waitForTimeout(2200); const s = await st(); console.log(`KEY ${k}:`, s.p, s.station, 'y=' + s.y); }
await setP(page, 0, 1200);

// --- D. station nav, scrambled -------------------------------------------
const stations = await page.evaluate(() => window.__office.L.STATIONS.map((s) => ({ id: s.id, p: s.p })));
const order = ['tv', 'door', 'computer', 'whiteboard', 'desk', 'room', 'computer', 'door', 'desk', 'tv', 'whiteboard', 'room'];
for (const id of order) {
  const box = await page.locator(`.stations button[data-station="${id}"]`).boundingBox();
  const tA = Date.now();
  await page.mouse.click(box.x + box.width - 8, box.y + box.height / 2);
  let s; for (let i = 0; i < 60; i++) { await page.waitForTimeout(100); s = await st(); const tgt = stations.find((x) => x.id === id).p; if (Math.abs(s.p - tgt) < 0.0015) break; }
  const tgt = stations.find((x) => x.id === id).p;
  console.log(`NAV ${id}: p=${s.p} (target ${tgt}) station=${s.station} nav=${s.nav} t=${Date.now() - tA}ms box=${Math.round(box.width)}x${Math.round(box.height)} hash="${s.hash}" door=${s.door} tv=${s.tv} ${Math.abs(s.p - tgt) < 0.003 && s.station === id && s.nav === id ? 'OK' : '<<< FAIL'}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(SHOTS, 'journey-frames', `nav-${id}.png`) });
}
// click during a goTo (interrupt) and wheel during a goTo
await page.locator('.stations button[data-station="door"]').click(); await page.waitForTimeout(300);
await page.locator('.stations button[data-station="computer"]').click(); await page.waitForTimeout(500);
await page.mouse.move(720, 450); await page.mouse.wheel(0, -200); await page.waitForTimeout(4500);
console.log('INTERRUPT goTo with wheel:', JSON.stringify(await st()));
// brand link
await page.locator('.brand-name').click(); await page.waitForTimeout(3500); console.log('BRAND click:', JSON.stringify(await st()));
// deep-link hashes
for (const h of ['#whiteboard', '#tv', '#desk', '#computer', '#top']) { const p2 = await browser.newPage({ viewport: { width: 1440, height: 900 } }); log.attach(p2, 'hash' + h); await p2.goto(`${BASE}?go&noos${h}`, { waitUntil: 'load' }); await ready(p2, 1800); console.log(`HASH ${h}:`, JSON.stringify(await p2.evaluate(() => ({ p: +window.__office.state.p.toFixed(3), station: window.__office.state.station, tv: window.__office.state.tvOn, shades: +window.__office.room.windows.openness.toFixed(2), door: +window.__office.room.shell.door.pivot.rotation.y.toFixed(2) })))); await p2.screenshot({ path: path.join(SHOTS, 'journey-frames', `hash-${h.slice(1)}.png`) }); await p2.close(); }
console.log('CONSOLE', JSON.stringify(log.summary(), null, 1));
await browser.close();
