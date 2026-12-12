// Real pointer session at the whiteboard station. usage: node qa/wb-real.mjs <tag> [w h]
import { open } from './wb-lib.mjs';
const tag = process.argv[2] || 'real';
const W = Number(process.argv[3] || 1440), H = Number(process.argv[4] || 900);
const s = await open({ url: '?go&noos&p=0.365', size: [W, H] });
const { page, shot, ev } = s;
const log = (...a) => console.log(...a);
await ev(() => { localStorage.removeItem('office.wb.strokes.A'); localStorage.removeItem('office.wb.strokes.B'); });
await s.load();
await page.mouse.move(W / 2, H / 2); await page.waitForTimeout(900);
const wb = () => ev(() => { const w = __office.room.whiteboard; return { side: w.state.side, tool: w.state.tool, hover: w.state.hover, flipping: w.state.flipping, strokes: w.state.strokes, hov: __interact.hoveredId, cursor: document.body.style.cursor, modal: __ui.modalOpen, scrollY: Math.round(scrollY), yaw: +__scroll.rig.yaw.toFixed(4), dragYaw: __scroll.rig.dragYaw }; });
const scr = (id) => ev((i) => __office.room.whiteboard.test.screenOf(i), id);
const part = (n) => ev((i) => __office.room.whiteboard.test.screenOfPart(i), n);
// chase a sticky: the camera parallaxes under the pointer, so re-aim a few times like a person would
async function aim(id, tries = 4) {
  for (let i = 0; i < tries; i++) { const p = await scr(id); await page.mouse.move(p[0], p[1], { steps: 6 }); await page.waitForTimeout(i === tries - 1 ? 60 : 220); }
}

// 1. hover sweep ---------------------------------------------------------------------------------
const ids = await ev(() => __office.room.whiteboard.test.ids());
log('side A ids', ids.length);
let ok = 0; const bad = [];
// record hover changes per frame while the pointer rests
await ev(() => { window.__hv = []; let last; __office.engine.onUpdate(() => { const h = __office.room.whiteboard.state.hover; if (h !== last) { last = h; window.__hv.push([Math.round(performance.now()), h]); } }); });
for (let i = 0; i < ids.length; i += 4) {
  const id = ids[i];
  const p = await scr(id);
  await page.mouse.move(p[0], p[1], { steps: 8 });     // ONE move, like a hand: then hold still
  await ev(() => { window.__hv.length = 0; });
  await page.waitForTimeout(900);
  const st = await wb(); const changes = await ev(() => window.__hv.slice());
  if (st.hover === id && changes.length <= 1) ok++; else bad.push([id, st.hover, changes.map((c) => c[1]).join('>')]);
}
log('HOVER one-shot move then rest: stable', ok, 'of', Math.ceil(ids.length / 4), 'drifted', JSON.stringify(bad));
await aim(ids[20]); await page.waitForTimeout(700);
log('state hovering', ids[20], JSON.stringify(await wb()));
await shot(`wb-${tag}-hover-mid.png`);
// corners
for (const id of [ids[0], ids[ids.length - 1]]) { await aim(id); await page.waitForTimeout(600); await shot(`wb-${tag}-hover-${id}.png`); }

// 2. click several stickies --------------------------------------------------------------------------
for (const id of [ids[3], ids[30], ids[68]]) {
  await aim(id); await page.waitForTimeout(350);
  const p = await ev(() => [__office.room.whiteboard.state.hover]);
  await page.mouse.down(); await page.mouse.up();
  await page.waitForTimeout(700);
  const title = await ev(() => document.querySelector('.project-card .pc-stamp span')?.textContent || null);
  log('CLICK', id, 'hover-before', p[0], 'dossier', title, title === id ? 'OK' : 'MISMATCH');
  if (id === ids[30]) await shot(`wb-${tag}-dossier.png`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  log('  after close', JSON.stringify(await wb()));
}

// 3. markers: pick each by real click ---------------------------------------------------------------
for (const name of ['black', 'red', 'blue', 'green']) {
  const p = await part(name);
  await page.mouse.move(p[0], p[1], { steps: 6 }); await page.waitForTimeout(500);
  const p2 = await part(name); await page.mouse.move(p2[0], p2[1], { steps: 3 }); await page.waitForTimeout(350);
  const tip = await ev(() => { const t = document.getElementById('tooltip'); return { on: t.classList.contains('on'), text: t.textContent, hov: __interact.hoveredId, cursor: document.body.style.cursor, hl: __office.engine.passes.hover.enabled }; });
  if (name === 'red') await shot(`wb-${tag}-marker-hover.png`);
  await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(650);
  const st = await wb();
  log('MARKER', name, 'tooltip', JSON.stringify(tip), '-> tool', st.tool, st.tool === name ? 'OK' : 'FAIL');
}
await shot(`wb-${tag}-marker-green-held.png`);

// 4. draw: long fast stroke, slow curve ---------------------------------------------------------------
const y0 = await ev(() => scrollY);
const rig0 = await ev(() => ({ dy: __scroll.rig.dragYaw, dp: __scroll.rig.dragPitch }));
const fx = (u) => Math.round(W * u), fy = (v) => Math.round(H * v);
// fast: 3 steps across the board (big gaps between samples)
await page.mouse.move(fx(0.26), fy(0.5)); await page.waitForTimeout(300);
await page.mouse.down();
await page.mouse.move(fx(0.5), fy(0.35), { steps: 2 }); await page.mouse.move(fx(0.74), fy(0.62), { steps: 2 }); await page.mouse.move(fx(0.3), fy(0.72), { steps: 3 });
await page.mouse.up(); await page.waitForTimeout(400);
log('DRAW fast', JSON.stringify(await wb()));
// slow curve in red: a circle, 90 small steps
{ const p = await part('red'); await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(400); const p2 = await part('red'); await page.mouse.move(p2[0], p2[1]); await page.waitForTimeout(200); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(500); }
const cx = fx(0.55), cy = fy(0.55), R = Math.round(H * 0.16);
await page.mouse.move(cx + R, cy); await page.waitForTimeout(300); await page.mouse.down();
for (let i = 1; i <= 90; i++) { const a = (i / 90) * Math.PI * 2.1; await page.mouse.move(cx + Math.cos(a) * R, cy + Math.sin(a) * R); if (i % 6 === 0) await page.waitForTimeout(16); }
await page.mouse.up(); await page.waitForTimeout(500);
// blue zigzag, very fast single jumps
{ const p = await part('blue'); await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(400); const p2 = await part('blue'); await page.mouse.move(p2[0], p2[1]); await page.waitForTimeout(200); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(500); }
await page.mouse.move(fx(0.3), fy(0.3)); await page.waitForTimeout(200); await page.mouse.down();
for (let i = 1; i <= 8; i++) await page.mouse.move(fx(0.3 + i * 0.05), fy(i % 2 ? 0.42 : 0.3));
await page.mouse.up(); await page.waitForTimeout(500);
const st4 = await wb(); const rig1 = await ev(() => ({ dy: __scroll.rig.dragYaw, dp: __scroll.rig.dragPitch }));
log('DRAW 3 strokes', JSON.stringify(st4), 'scroll moved', (await ev(() => scrollY)) - y0, 'look-drag', JSON.stringify(rig0), JSON.stringify(rig1));
await page.mouse.move(fx(0.5), fy(0.1)); await page.waitForTimeout(500);
await shot(`wb-${tag}-drawn.png`);
// wheel while a stroke is held must not scroll
await page.mouse.move(fx(0.4), fy(0.6)); await page.mouse.down(); await page.mouse.move(fx(0.45), fy(0.62), { steps: 3 });
const yA = await ev(() => scrollY); await page.mouse.wheel(0, 400); await page.waitForTimeout(400); const yB = await ev(() => scrollY);
await page.mouse.move(fx(0.5), fy(0.66), { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(300);
log('WHEEL during stroke: scroll delta', yB - yA);

// 5. erase by drag, then double-click wipe --------------------------------------------------------------
{ const p = await part('eraser'); await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(450); const p2 = await part('eraser'); await page.mouse.move(p2[0], p2[1]); await page.waitForTimeout(250);
  const tip = await ev(() => document.getElementById('tooltip').textContent);
  await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(700); log('ERASER tooltip', tip, JSON.stringify(await wb())); }
await page.mouse.move(cx - R - 30, cy - 20); await page.waitForTimeout(250); await page.mouse.down();
await page.mouse.move(cx + R + 30, cy + 20, { steps: 14 }); await page.mouse.up(); await page.waitForTimeout(400);
await page.mouse.move(fx(0.5), fy(0.1)); await page.waitForTimeout(400);
await shot(`wb-${tag}-erased.png`);
log('ERASE drag', JSON.stringify(await wb()));
// double-click the eraser's spot on the tray (the eraser itself is in hand)
{ const p = await ev(() => { const o = __office.room.whiteboard.group.getObjectByName('wb-eraser-pad'); const v = new __office.THREE.Vector3(); o.getWorldPosition(v); v.project(__office.engine.camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; });
  await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(500);
  const p2 = await ev(() => { const o = __office.room.whiteboard.group.getObjectByName('wb-eraser-pad'); const v = new __office.THREE.Vector3(); o.getWorldPosition(v); v.project(__office.engine.camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; });
  await page.mouse.move(p2[0], p2[1]); await page.waitForTimeout(250);
  log('eraser pad hovered', JSON.stringify(await wb()));
  await page.mouse.dblclick(p2[0], p2[1], { delay: 40 }); await page.waitForTimeout(600);
  await shot(`wb-${tag}-wiping.png`);
  await page.waitForTimeout(1800); log('WIPE dblclick', JSON.stringify(await wb())); }

// 6. draw something to persist, flip by real click on the knob -------------------------------------------
{ const p = await part('black'); await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(450); const p2 = await part('black'); await page.mouse.move(p2[0], p2[1]); await page.waitForTimeout(250); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(500); }
await page.mouse.move(fx(0.3), fy(0.8)); await page.mouse.down(); await page.mouse.move(fx(0.6), fy(0.82), { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(300);
await page.mouse.move(fx(0.35), fy(0.86)); await page.mouse.down(); await page.mouse.move(fx(0.65), fy(0.84), { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(300);
log('A strokes before flip', JSON.stringify((await wb()).strokes));
for (let i = 0; i < 3; i++) { const p = await part('knob'); await page.mouse.move(p[0], p[1], { steps: 5 }); await page.waitForTimeout(350); }
const tipK = await ev(() => ({ t: document.getElementById('tooltip').textContent, hov: __interact.hoveredId }));
await shot(`wb-${tag}-knob-hover.png`);
await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(450);
await shot(`wb-${tag}-flipping.png`);
// rapid clicks during the flip
await page.mouse.down(); await page.mouse.up(); await page.mouse.down(); await page.mouse.up();
await page.waitForTimeout(4200);
log('FLIP knob', JSON.stringify(tipK), JSON.stringify(await wb()));
await page.mouse.move(fx(0.5), fy(0.08)); await page.waitForTimeout(600);
await shot(`wb-${tag}-sideB.png`);

// 7. side B: hover, click, draw, erase ------------------------------------------------------------------
const idsB = await ev(() => __office.room.whiteboard.test.ids());
log('side B ids', idsB.length);
let okB = 0; const badB = [];
for (let i = 0; i < idsB.length; i += 3) {
  const p = await scr(idsB[i]); await page.mouse.move(p[0], p[1], { steps: 8 }); await ev(() => { window.__hv.length = 0; }); await page.waitForTimeout(900);
  const st = await wb(); const ch = await ev(() => window.__hv.slice());
  if (st.hover === idsB[i] && ch.length <= 1) okB++; else badB.push([idsB[i], st.hover, ch.map((c) => c[1]).join('>')]);
}
log('HOVER B stable', okB, 'of', Math.ceil(idsB.length / 3), JSON.stringify(badB));
await aim(idsB[7]); await page.waitForTimeout(700); await shot(`wb-${tag}-B-hover.png`);
await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(700);
log('CLICK B', idsB[7], await ev(() => document.querySelector('.project-card .pc-stamp span')?.textContent || null));
await page.keyboard.press('Escape'); await page.waitForTimeout(500);
log('B tool still', JSON.stringify(await wb()));
await page.mouse.move(fx(0.3), fy(0.45)); await page.mouse.down(); await page.mouse.move(fx(0.7), fy(0.5), { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(400);
log('B drawn', JSON.stringify((await wb()).strokes));
await page.mouse.move(fx(0.5), fy(0.08)); await page.waitForTimeout(500);
await shot(`wb-${tag}-B-drawn.png`);

// 8. reload: strokes persist per side --------------------------------------------------------------------
const before = (await wb()).strokes;
await s.load('?go&noos&p=0.365');
await page.mouse.move(W / 2, H / 8); await page.waitForTimeout(600);
const after = (await wb()).strokes;
log('PERSIST before', JSON.stringify(before), 'after reload', JSON.stringify(after), before.A === after.A && before.B === after.B ? 'OK' : 'FAIL');
await shot(`wb-${tag}-reload-A.png`);
await ev(() => { localStorage.removeItem('office.wb.strokes.A'); localStorage.removeItem('office.wb.strokes.B'); });
log('ERRS', s.errs.length, JSON.stringify(s.errs.slice(0, 5)));
await s.close();
