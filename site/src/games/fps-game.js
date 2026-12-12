// The playable shell around fps-sim + fps-render: window, input, game loop, title / pause / card / win / lose
// screens (all drawn into the 320x200 framebuffer with the 5x7 font), sound and music through ctx.audio, settings.
// Episodes (slopcop.js, kill9.js) supply the level, the art and the personality.
//
//   launchFps(os, ctx, episode) → win          test hook: window['__' + episode.id]
import { createSim, EV, TYPE, ST } from './fps-sim.js';
import { createRenderer, W, H, VH } from './fps-render.js';
import { text, textCenter, textWidth, rect, frame, dim, tint, blit, blitScaled, wrap, num } from './pix.js';
import { gameMenubar, aboutBox, store, findProject, oneLiner, clock } from './shell.js';

const STEP = 1 / 60;

export function launchFps(os, ctx, ep) {
  const audio = ctx.audio || null; const cfg = store(os, ep.id); const h = os.h;
  const A = ep._art || (ep._art = ep.makeArt());
  const sim = createSim(ep, { difficulty: cfg.get('difficulty', 1), seed: 95 });
  const R = createRenderer(sim, {
    textures: ep.textures.map((n) => A.textures[n]), sprites: ep.sprites.map((n) => A.sprites[n]),
    fog: ep.fog, fogDist: ep.fogDist, jamb: ep.textures.indexOf(ep.jamb) + 1, spriteLight: ep.spriteLight,
    glowTex: Uint8Array.from([0, ...ep.textures.map((n) => ((ep.glowTextures || []).includes(n) ? 1 : 0))]),
  });
  const fb = R.fb; const ui = ep.ui; const p = sim.player;
  const sfx = ep.makeSfx(audio || { tone() {}, noise() {} });
  const works = ep.artifacts.map((id) => findProject(ctx, id)).filter(Boolean);
  const cards = works.map((w) => ({ name: w.name.toUpperCase(), meta: `${w.id}  ${String(w.type || '').toUpperCase()}`, lines: wrap(oneLiner(w, 190), 44), metrics: wrap(String(w.metrics || '').split(';')[0].trim().toUpperCase(), 44).slice(0, 2), open: `OPEN ${w.name.toUpperCase().slice(0, 42)}` }));

  const canvas = h('canvas', { class: 'fps-canvas', width: W, height: H });
  const g2 = canvas.getContext('2d'); const image = new ImageData(new Uint8ClampedArray(fb.buffer), W, H);
  const root = h('div', { class: 'fps-root' }, canvas);

  let win = null, raf = 0, last = 0, acc = 0, now = 0, state = 'title', stateT = 0, showMap = false, locked = false, fpsAvg = 60, cardIdx = -1, attractA = p.a, resultNew = false;
  const inp = { fwd: 0, strafe: 0, turn: 0, look: 0, fire: false, use: false };
  const keys = { up: false, down: false, left: false, right: false, sl: false, sr: false, fire: false, q: false, e: false, mouse: false };
  let eHeld = 0, useEdge = false, fireEdge = false, osActive = true, osVisible = true;
  const opt = { music: cfg.get('music', true), sfx: cfg.get('sfx', true), mouse: cfg.get('mouse', true), fps: cfg.get('showFps', false) };

  // --- menus (in-canvas) ---------------------------------------------------------------------------------------
  const menu = { items: [], sel: 0, x: 0, y: 0, w: 0, lh: 12 };
  function setMenu(items, y, sel = 0) { menu.items = items; menu.sel = Math.min(sel, items.length - 1); menu.y = y; let w = 0; for (const it of items) w = Math.max(w, textWidth(it.label)); menu.w = w + 28; menu.x = (W - menu.w) >> 1; }
  function drawMenu() {
    for (let i = 0; i < menu.items.length; i++) {
      const it = menu.items[i]; const y = menu.y + i * menu.lh; const on = i === menu.sel;
      if (on) { rect(fb, W, H, menu.x, y - 2, menu.w, 11, ui.sel); text(fb, W, H, '▶', menu.x + 3, y, ui.selText); }
      textCenter(fb, W, H, it.label, W >> 1, y, it.dim ? ui.dim : on ? ui.selText : ui.text, 1, on ? 0 : ui.shadow);
    }
  }
  const blip = (n) => { if (opt.sfx) sfx.ui?.(n); };
  function menuMove(d) { const n = menu.items.length; if (!n) return; menu.sel = (menu.sel + d + n) % n; blip(0); }
  function menuGo() { const it = menu.items[menu.sel]; if (it) { blip(1); it.act(); } }

  const diffLabel = () => `DIFFICULTY: ${ep.difficulties[sim.difficulty]}`;
  function titleMenu(sel = 0) {
    setMenu([
      { label: 'NEW GAME', act: () => newGame() },
      { label: 'HOW TO PLAY', act: () => go('help') },
      { label: diffLabel(), act: () => { setDifficulty((sim.difficulty + 1) % 3); titleMenu(2); } },
      { label: 'QUIT', act: () => win.close() },
    ], 106, sel);
  }
  function setDifficulty(d) { sim.difficulty = d; cfg.set('difficulty', d); }
  function go(s) {
    state = s; stateT = 0; keys.fire = keys.mouse = false; fireEdge = false;
    if (s === 'title') { sim.reset(); attractA = p.a; titleMenu(); const best = cfg.get('best', null); bestStr = best != null ? `BEST TIME ${clock(best)}   WINS ${cfg.get('wins', 0)}` : ep.strings.noBest; }
    else if (s === 'help') setMenu([{ label: 'BACK', act: () => go(sim.time > 0 && !sim.over ? 'pause' : 'title') }], 182);
    else if (s === 'pause') { setMenu([{ label: 'RESUME', act: () => resume() }, { label: 'HOW TO PLAY', act: () => go('help') }, { label: 'RESTART', act: () => newGame() }, { label: 'QUIT TO TITLE', act: () => go('title') }], 92); unlock(); }
    else if (s === 'dead') setMenu([{ label: 'TRY AGAIN', act: () => newGame() }, { label: 'QUIT TO TITLE', act: () => go('title') }], 120);
    else if (s === 'win') winMenu();
    else if (s === 'card') unlock();
    win?.setStatus?.(false);
  }
  function resume() { if (sim.over) return; state = 'play'; stateT = 0; last = 0; }
  function newGame() { clearKeys(); sim.reset(); showMap = false; state = 'play'; stateT = 0; last = 0; acc = 0; sim.say(ep.strings.start, 5); if (opt.sfx) sfx.start?.(); }
  function winMenu() {
    const items = [];
    works.forEach((w, i) => { if (sim.artifacts[i]) items.push({ label: cards[i].open, act: () => os.openProject(w.id) }); else items.push({ label: ep.strings.missing, dim: true, act: () => blip(2) }); });
    items.push({ label: 'PLAY AGAIN', act: () => newGame() }, { label: 'QUIT TO TITLE', act: () => go('title') });
    setMenu(items, 196 - items.length * 12, items.findIndex((it) => !it.dim));
  }
  function finish() {
    const t = sim.time; const best = cfg.get('best', null); resultNew = best == null || t < best;
    if (resultNew) cfg.set('best', Math.round(t * 10) / 10);
    cfg.set('wins', (cfg.get('wins', 0) | 0) + 1);
    const found = new Set(cfg.get('found', [])); works.forEach((w, i) => { if (sim.artifacts[i]) found.add(w.id); }); cfg.set('found', [...found]);
    clockStr = clock(t); go('win'); if (opt.sfx) sfx.win?.();
  }

  // --- input -------------------------------------------------------------------------------------------------------
  function setKey(code, down) {
    switch (code) {
      case 'KeyW': case 'ArrowUp': keys.up = down; return true;
      case 'KeyS': case 'ArrowDown': keys.down = down; return true;
      case 'ArrowLeft': keys.left = down; return true;
      case 'ArrowRight': keys.right = down; return true;
      case 'KeyA': keys.sl = down; return true;
      case 'KeyD': keys.sr = down; return true;
      case 'KeyQ': keys.q = down; return true;
      case 'KeyE': if (down && !keys.e) { useEdge = true; eHeld = 0; } keys.e = down; return true;
      case 'Space': case 'ControlLeft': case 'ControlRight': if (down && !keys.fire) fireEdge = true; keys.fire = down; return true;
      default: return false;
    }
  }
  function clearKeys() { for (const k in keys) keys[k] = false; useEdge = false; fireEdge = false; }
  function onKey(e) {
    if (e.altKey || e.metaKey) return;
    const c = e.code;
    if (c === 'F2') { e.preventDefault(); newGame(); return; }
    if (c === 'F1') { e.preventDefault(); if (state === 'play') go('pause'); go('help'); return; }
    if (state === 'play') {
      if (c === 'Escape' || c === 'KeyP' || c === 'Pause') { e.preventDefault(); go('pause'); return; }
      if (c === 'KeyM' || c === 'Tab') { e.preventDefault(); if (!e.repeat) { showMap = !showMap; blip(0); } return; }
      if (c === 'KeyF' || c === 'Enter') { e.preventDefault(); if (!e.repeat) useEdge = true; return; }
      if (setKey(c, true)) e.preventDefault();
      return;
    }
    if (state === 'card') { if (!e.repeat && stateT > 0.35 && (c === 'Space' || c === 'Enter' || c === 'Escape' || c === 'KeyE')) { e.preventDefault(); sim.card = -1; resume(); } else e.preventDefault(); return; }
    if (state === 'dying') { e.preventDefault(); return; }
    if (c === 'ArrowUp' || c === 'KeyW') { e.preventDefault(); menuMove(-1); }
    else if (c === 'ArrowDown' || c === 'KeyS') { e.preventDefault(); menuMove(1); }
    else if (c === 'Enter' || c === 'Space') { e.preventDefault(); if (!e.repeat) menuGo(); }
    else if (c === 'Escape' || c === 'KeyP') { e.preventDefault(); if (state === 'pause') resume(); else if (state === 'help') menuGo(); }
  }
  const onKeyUp = (e) => { setKey(e.code, false); };
  const toFb = (e) => { const r = os.localRect(canvas); const q = os.toLocal(e); return [((q.x - r.x) * W) / (r.w || 1), ((q.y - r.y) * H) / (r.h || 1)]; };
  const menuAt = (fx, fy) => { if (fx < menu.x || fx >= menu.x + menu.w) return -1; const i = Math.floor((fy - menu.y + 2) / menu.lh); return i >= 0 && i < menu.items.length ? i : -1; };
  function unlock() { if (document.pointerLockElement === canvas) document.exitPointerLock?.(); }
  canvas.addEventListener('pointermove', (e) => {
    if (state === 'play' || state === 'card' || state === 'dying') return;
    const [fx, fy] = toFb(e); const i = menuAt(fx, fy); if (i >= 0 && i !== menu.sel) { menu.sel = i; }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (state === 'play') {
      if (opt.mouse && !locked) { try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* not allowed here */ } }
      keys.mouse = true; return;
    }
    if (state === 'card') { if (stateT > 0.35) { sim.card = -1; resume(); } return; }
    if (state === 'dying') return;
    const [fx, fy] = toFb(e); const i = menuAt(fx, fy); if (i >= 0) { menu.sel = i; menuGo(); }
  });
  const onPointerUp = () => { keys.mouse = false; };
  const onMouseMove = (e) => { if (locked && state === 'play') inp.look += (e.movementX || 0) * 0.0032; };
  const onLock = () => { const was = locked; locked = document.pointerLockElement === canvas; if (was && !locked && state === 'play') go('pause'); };
  addEventListener('keyup', onKeyUp, true); addEventListener('pointerup', onPointerUp, true);
  document.addEventListener('mousemove', onMouseMove); document.addEventListener('pointerlockchange', onLock);

  // --- music ---------------------------------------------------------------------------------------------------------
  let nextT = 0, stepN = 0;
  function tickMusic() {
    const ac = audio?.ctx; if (!ac || ac.state !== 'running' || !opt.music || !ep.music || !osActive || !win.active || (state !== 'play' && state !== 'title')) { nextT = 0; return; }
    const t = ac.currentTime; if (nextT < t) nextT = t + 0.06;
    const dur = 60 / ep.music.bpm / 4; const vol = state === 'title' ? 0.6 : 1;
    while (nextT < t + 0.22) { ep.music.step(stepN++, nextT - t, audio, vol); nextT += dur; }
  }

  // --- frame -----------------------------------------------------------------------------------------------------------
  function events() {
    for (let i = 0; i < sim.eventCount; i++) {
      const t = sim.eventType(i), a = sim.eventArg(i);
      if (opt.sfx) { const f = sfx[t]; if (f) f(a); }
      if (t === EV.ARTIFACT) { cardIdx = a; state = 'card'; stateT = 0; unlock(); clearKeys(); }
    }
  }
  function simulate(dt) {
    acc += dt; let n = 0;
    while (acc >= STEP && n < 5 && state === 'play') {
      inp.fwd = (keys.up ? 1 : 0) - (keys.down ? 1 : 0); inp.strafe = (keys.sr ? 1 : 0) - (keys.sl ? 1 : 0);
      if (keys.e) eHeld += STEP;
      inp.turn = (keys.right || (keys.e && eHeld > 0.2) ? 1 : 0) - (keys.left || keys.q ? 1 : 0);
      inp.fire = fireEdge || keys.fire || (keys.mouse && (locked || !opt.mouse)); fireEdge = false; inp.use = useEdge; useEdge = false;
      sim.step(STEP, inp); inp.look = 0; events();
      if (sim.over === 'win') { finish(); break; }
      if (sim.over) { state = 'dying'; stateT = 0; unlock(); break; }
      acc -= STEP; n++;
    }
    if (n >= 5) acc = 0;
  }

  function panel(x, y, w, hh) { dim(fb, W, H, x + 3, y + 3, w, hh, 120); rect(fb, W, H, x, y, w, hh, ui.panel); frame(fb, W, H, x, y, w, hh, ui.edge); frame(fb, W, H, x + 2, y + 2, w - 4, hh - 4, ui.edge2); }
  function drawWeapon() {
    const fr = ep.weaponFrame(p, sim); const img = A.weapon[fr]; if (!img) return;
    const sway = Math.sin(p.bob) * 5 * p.moving, dip = Math.abs(Math.cos(p.bob)) * 4 * p.moving;
    blit(fb, W, VH, img, ((W - img.w) >> 1) + (ep.weaponX || 0) + sway, VH - (ep.weaponH || img.h) + dip + (p.dead ? stateT * 90 : 0));
  }
  function drawPlay(t, frozen) {
    R.pitch = (p.shake > 0 ? Math.sin(t * 70) * p.shake * 14 : 0) + Math.abs(Math.cos(p.bob)) * 2 * p.moving + (state === 'dying' ? -Math.min(60, stateT * 70) : 0);
    R.view(t);
    if (!frozen) {
      drawWeapon();
      const hit = p.lastHit > 0 ? ui.bad : ui.cross;
      rect(fb, W, H, 159, 82, 2, 1, hit); rect(fb, W, H, 159, 86, 2, 1, hit); rect(fb, W, H, 157, 84, 1, 1, hit); rect(fb, W, H, 162, 84, 1, 1, hit);
    }
    if (p.hurtT > 0) tint(fb, W, H, 0, 0, W, VH, ui.hurt, Math.min(150, p.hurtT * 380) | 0);
    else if (p.pickT > 0) tint(fb, W, H, 0, 0, W, VH, ui.pick, Math.min(90, p.pickT * 260) | 0);
    if (showMap && !frozen) R.automap(W - 100, 14, 96, 4, ep.mapColors);
    if (sim.msgT > 0 && sim.msg && !frozen) text(fb, W, H, sim.msg, 4, 4, ui.msg, 1, ui.shadow);
    ep.drawHud(fb, sim, A, t);
    if (opt.fps) num(fb, W, H, Math.round(fpsAvg), W - 3, showMap ? 114 : 14, ui.dim, 1, ui.shadow);
  }
  function drawTitle(t) {
    p.a = attractA + Math.sin(t * 0.17) * 1.1; R.pitch = 0; R.view(t);
    dim(fb, W, H, 0, 0, W, VH, 118);
    rect(fb, W, H, 0, VH, W, H - VH, ui.panel); rect(fb, W, H, 0, VH, W, 1, ui.edge);
    ep.drawLogo(fb, A, t);
    textCenter(fb, W, H, ep.strings.tagline, W >> 1, 84, ui.text, 1, ui.shadow);
    drawMenu();
    textCenter(fb, W, H, bestStr, W >> 1, 174, ui.dim);
    textCenter(fb, W, H, ep.strings.credit, W >> 1, 186, ui.accent);
  }
  function drawHelp() {
    rect(fb, W, H, 0, 0, W, H, ui.panel); frame(fb, W, H, 3, 3, W - 6, H - 6, ui.edge);
    textCenter(fb, W, H, 'HOW TO PLAY', W >> 1, 10, ui.accent, 2, ui.shadow);
    let y = 30; for (const l of ep.strings.help) { if (Array.isArray(l)) { text(fb, W, H, l[0], 16, y, ui.accent); text(fb, W, H, l[1], 112, y, ui.text); } else text(fb, W, H, l, 16, y, ui.dim); y += 9; }
    drawMenu();
  }
  function drawCard(t) {
    drawPlay(t, true); dim(fb, W, H, 0, 0, W, VH, 96);
    const c = cards[cardIdx]; if (!c) return;
    const hh = 74 + (c.lines.length + c.metrics.length) * 9; const y = Math.max(4, ((VH - hh) >> 1)) - Math.max(0, 10 - stateT * 60) | 0;
    panel(14, y, W - 28, hh);
    text(fb, W, H, ep.strings.cardHead, 24, y + 8, ui.accent); num(fb, W, H, sim.artifactTotal, W - 24, y + 8, ui.accent); text(fb, W, H, '/', W - 36, y + 8, ui.accent); num(fb, W, H, sim.artifacts.reduce(countTrue, 0), W - 36, y + 8, ui.accent);
    blitScaled(fb, W, H, A.sprites[ep.artifactSprites[cardIdx % ep.artifactSprites.length]], 18, y + 12, 40, 40);
    if (c.name.length > 20) text(fb, W, H, c.name.slice(0, 40), 60, y + 27, ui.text, 1, ui.shadow); else text(fb, W, H, c.name, 60, y + 22, ui.text, 2, ui.shadow); text(fb, W, H, c.meta.slice(0, 40), 60, y + 40, ui.dim);
    let ly = y + 54; for (const l of c.lines) { text(fb, W, H, l, 24, ly, ui.text); ly += 9; }
    for (const l of c.metrics) { text(fb, W, H, l, 24, ly, ui.accent); ly += 9; }
    if (stateT > 0.35 && ((t * 2) | 0) % 2 === 0) textCenter(fb, W, H, 'SPACE: BACK TO WORK', W >> 1, y + hh - 14, ui.text, 1, ui.shadow);
  }
  const countTrue = (n, v) => n + (v ? 1 : 0);
  function drawOverlay(title, sub, y, titleCol) {
    dim(fb, W, H, 0, 0, W, VH, 90);
    textCenter(fb, W, H, title, W >> 1, y, titleCol, 3, ui.shadow);
    if (sub) textCenter(fb, W, H, sub, W >> 1, y + 30, ui.text, 1, ui.shadow);
  }
  function drawWin() {
    rect(fb, W, H, 0, 0, W, H, ui.panel); frame(fb, W, H, 3, 3, W - 6, H - 6, ui.edge);
    textCenter(fb, W, H, ep.strings.winTitle, W >> 1, 10, ui.good, 3, ui.shadow);
    textCenter(fb, W, H, ep.strings.winSub, W >> 1, 38, ui.text);
    const x0 = 70, x1 = 250; let y = 50;
    text(fb, W, H, 'TIME', x0, y, ui.dim); text(fb, W, H, clockStr, x1 - textWidth(clockStr), y, resultNew ? ui.good : ui.text); if (resultNew) text(fb, W, H, 'NEW BEST', x1 + 6, y, ui.good); y += 10;
    text(fb, W, H, ep.strings.killsLabel, x0, y, ui.dim); num(fb, W, H, sim.killTotal, x1, y, ui.text); text(fb, W, H, '/', x1 - 6 * (sim.killTotal > 9 ? 3 : 2), y, ui.text); num(fb, W, H, p.kills, x1 - 6 * (sim.killTotal > 9 ? 3 : 2), y, ui.text); y += 10;
    text(fb, W, H, 'SECRETS', x0, y, ui.dim); num(fb, W, H, sim.secretTotal, x1, y, ui.text); text(fb, W, H, '/', x1 - 12, y, ui.text); num(fb, W, H, sim.secrets, x1 - 12, y, ui.text); y += 10;
    text(fb, W, H, ep.strings.artLabel, x0, y, ui.dim); num(fb, W, H, sim.artifactTotal, x1, y, ui.text); text(fb, W, H, '/', x1 - 12, y, ui.text); num(fb, W, H, sim.artifacts.reduce(countTrue, 0), x1 - 12, y, ui.text);
    for (let i = 0; i < works.length; i++) { // the shelf: what you carried out, and the gaps
      const sx = (W >> 1) - works.length * 20 + i * 40 + 8, sy = 91 + (sim.artifacts[i] ? Math.round(Math.sin(now * 3 + i * 1.3) * 1.5) : 0);
      blitScaled(fb, W, H, A.sprites[ep.artifactSprites[i % ep.artifactSprites.length]], sx, sy, 24, 24);
      if (!sim.artifacts[i]) { tint(fb, W, H, sx, sy, 24, 24, ui.panel, 205); textCenter(fb, W, H, '?', sx + 12, sy + 9, ui.dim); }
    }
    textCenter(fb, W, H, ep.strings.winHint, W >> 1, menu.y - 14, ui.accent);
    drawMenu();
  }
  let clockStr = '0:00', bestStr = '';

  function frameFn(ts) {
    raf = requestAnimationFrame(frameFn);
    if (!last) last = ts; const dt = Math.min(0.1, (ts - last) / 1000); last = ts; now += dt; stateT += dt;
    if (dt > 0) fpsAvg += (1 / dt - fpsAvg) * 0.05;
    if (win.state === 'minimized' || !osVisible) return;
    tickMusic();
    switch (state) {
      case 'play': simulate(dt); if (state === 'play' || state === 'dying') drawPlay(now, false); else if (state === 'card') drawCard(now); else drawWin(); break;
      case 'dying': drawPlay(now, false); tint(fb, W, H, 0, 0, W, VH, ui.hurt, Math.min(170, 60 + stateT * 100) | 0); if (stateT > 1.3) { go('dead'); if (opt.sfx) sfx.lose?.(); } break;
      case 'card': drawCard(now); break;
      case 'pause': drawPlay(now, true); drawOverlay('PAUSED', ep.strings.pauseSub, 40, ui.accent); drawMenu(); break;
      case 'dead': drawPlay(now, true); tint(fb, W, H, 0, 0, W, VH, ui.hurt, 96); drawOverlay(sim.over === 'time' ? ep.strings.timeTitle : ep.strings.deadTitle, sim.over === 'time' ? ep.strings.timeSub : ep.strings.deadSub, 52, ui.bad); drawMenu(); break;
      case 'win': drawWin(); break;
      case 'help': drawHelp(); break;
      default: drawTitle(now);
    }
    g2.putImageData(image, 0, 0);
  }

  // --- window ----------------------------------------------------------------------------------------------------------
  const check = (label, k, key) => ({ label, checked: opt[k], action: () => { opt[k] = !opt[k]; cfg.set(key, opt[k]); if (k === 'mouse' && !opt[k]) unlock(); } });
  const menubar = gameMenubar(() => win, {
    name: ep.title, pauseKey: 'Esc',
    onNew: () => newGame(),
    onPause: () => { if (state === 'play') go('pause'); else if (state === 'pause') resume(); },
    paused: () => state === 'pause', canPause: () => state === 'play' || state === 'pause',
    extraGame: () => [{ label: '&Title Screen', action: () => go('title') }, { label: 'Toggle &Map', shortcut: 'M', disabled: state !== 'play', action: () => { showMap = !showMap; } }],
    options: () => [
      check('&Music', 'music', 'music'), check('&Sound Effects', 'sfx', 'sfx'), check('Mouse &Look (click the view)', 'mouse', 'mouse'), check('Show &Frame Rate', 'fps', 'showFps'),
      { separator: true },
      ...ep.difficulties.map((n, i) => ({ label: n.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()), radio: true, checked: sim.difficulty === i, action: () => { setDifficulty(i); if (state === 'title') titleMenu(menu.sel); } })),
      { separator: true },
      { label: '&Reset Best Time', disabled: cfg.get('best', null) == null, action: () => { cfg.set('best', null); cfg.set('wins', 0); } },
    ],
    onHelp: () => { if (state === 'play') go('pause'); go('help'); },
    onAbout: () => { if (state === 'play') go('pause'); aboutBox(os, ctx, win, { title: ep.title, icon: ep.icon, lines: ep.strings.about, projectId: ep.projectId }); },
  });
  const wa = os.workArea(); const scale = Math.max(1, Math.min(3, Math.floor(Math.min((wa.w - 10) / W, (wa.h - 46) / H))));
  win = os.wm.create({ title: ep.title, icon: ep.icon, appId: ep.id, width: W * scale + 8, height: H * scale + 44, minWidth: 240, minHeight: 200, className: 'fps-window', content: root, menubar, maximized: scale < 2 });
  if (win.state === 'normal') { const dw = win.w - win.body.clientWidth, dh = win.h - win.body.clientHeight; win.resize(W * scale + dw, H * scale + dh); if (win.x + win.w > wa.w || win.y + win.h > wa.h) win.center(); }
  const fit = () => { const bw = root.clientWidth, bh = root.clientHeight; if (!bw || !bh) return; const s = Math.min(bw / W, bh / H); canvas.style.width = Math.floor(W * s) + 'px'; canvas.style.height = Math.floor(H * s) + 'px'; };
  win.on('resize', fit); fit();
  win.on('key', onKey);
  win.el.querySelector('.w95-menubar')?.addEventListener('pointerdown', () => { if (state === 'play') go('pause'); }, true);
  win.on('blur', () => { clearKeys(); if (state === 'play') go('pause'); });
  const offActive = ctx.bus?.on?.('os:active', (on) => { osActive = on !== false; if (!on) { clearKeys(); if (state === 'play') go('pause'); } });
  const offVisible = ctx.bus?.on?.('os:visible', (v) => { osVisible = v !== false; last = 0; });
  const onVis = () => { if (document.hidden && state === 'play') go('pause'); };
  document.addEventListener('visibilitychange', onVis);
  win.on('close', () => {
    cancelAnimationFrame(raf); unlock(); offActive?.(); offVisible?.();
    removeEventListener('keyup', onKeyUp, true); removeEventListener('pointerup', onPointerUp, true);
    document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('pointerlockchange', onLock); document.removeEventListener('visibilitychange', onVis);
    if (window['__' + ep.id]?.win === win) delete window['__' + ep.id];
  });

  go('title');
  raf = requestAnimationFrame(frameFn);

  // test hook (devtools/shot.mjs --eval "__slopcop.start()")
  window['__' + ep.id] = {
    win, sim, R, EV, TYPE, ST,
    get state() { return state; }, get fps() { return Math.round(fpsAvg); },
    start: () => newGame(), go, resume,
    teleport: (x, y, a) => sim.teleport(x, y, a),
    key: (code, down = true) => setKey(code, down),
    step(n = 60, input = {}) { const i = { fwd: 0, strafe: 0, turn: 0, look: 0, fire: false, use: false, ...input }; for (let k = 0; k < n && !sim.over; k++) { sim.step(STEP, i); i.use = false; events(); } if (sim.over === 'win' && state !== 'win') finish(); else if (sim.over && state === 'play') { state = 'dying'; stateT = 0; } return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), hp: Math.round(p.hp), ammo: p.ammo, over: sim.over, state }; },
    god: (on = true) => { sim.god = on; }, give: () => { p.ammo = 99; p.keys = 9; p.hp = 100; },
    card: (i = 0) => { sim.artifacts[i] = true; cardIdx = i; state = 'card'; stateT = 1; },
    win: () => { sim.over = 'win'; finish(); }, lose: () => { sim.hurtPlayer(1e6); state = 'dying'; stateT = 0; },
    map: (on = true) => { showMap = on; },
  };
  return win;
}
