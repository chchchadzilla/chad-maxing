// BUGSWEEPER — an original bug-clearing puzzle for Chadows 95. Reveal every clean line of the codebase without
// stepping on a bug; numbers count the bugs next door; plant a SHIP IT flag where you are sure one lives.
// All art is drawn in code (tiles, beetles, flags, the rubber duck, the dot-matrix counters). No assets.
import { store, oneLiner, aboutBox, helpBox, gameMenubar, clock } from './shell.js';
import { canvasText } from './pix.js';

const SIZES = [
  { id: 'intern', name: 'Intern', label: '&Intern  (9 x 9, 10 bugs)', w: 9, h: 9, n: 10 },
  { id: 'senior', name: 'Senior', label: '&Senior  (16 x 16, 40 bugs)', w: 16, h: 16, n: 40 },
  { id: 'staff', name: 'Staff', label: 'S&taff  (30 x 16, 99 bugs)', w: 30, h: 16, n: 99 },
];
const HIDDEN = 0, OPEN = 1, FLAG = 2, MARK = 3;
const NUM = ['', '#2f6fd0', '#2f8f4a', '#c23a2e', '#6a3fd0', '#a3541e', '#1f8fa8', '#2a2430', '#8d8a80'];
const PROJECT = 'CK-059';

// --- art -----------------------------------------------------------------------------------------------------------
function makeTiles(c) {
  const mk = (draw) => { const cv = document.createElement('canvas'); cv.width = cv.height = c; const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; draw(g); return cv; };
  const u = c / 20; const R = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(Math.round(x * u), Math.round(y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u))); };
  const E = (g, x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x * u, y * u, rx * u, ry * u, 0, 0, 6.3); g.fill(); };
  const L = (g, pts, w, col) => { g.strokeStyle = col; g.lineWidth = Math.max(1, w * u); g.lineCap = 'round'; g.beginPath(); g.moveTo(pts[0] * u, pts[1] * u); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] * u, pts[i + 1] * u); g.stroke(); };
  const hidden = (g, down) => {
    R(g, 0, 0, 20, 20, '#33406a');
    if (down) { R(g, 1, 1, 19, 19, '#4a5a8c'); R(g, 1, 1, 19, 1, '#33406a'); return; }
    R(g, 0, 0, 19, 19, '#8a9bd0'); R(g, 1, 1, 18, 18, '#33406a'); R(g, 1, 1, 17, 17, '#6276b4'); R(g, 2, 2, 15, 1, '#7c90cc'); R(g, 2, 2, 1, 15, '#7c90cc');
    R(g, 5, 9, 2, 2, '#5568a4'); R(g, 9, 9, 2, 2, '#5568a4'); R(g, 13, 9, 2, 2, '#5568a4');
  };
  const open = (g, bg = '#f3ead6') => { R(g, 0, 0, 20, 20, '#c9bc9c'); R(g, 1, 1, 19, 19, bg); };
  const bug = (g) => {
    for (const s of [-1, 1]) for (const [y0, y1] of [[7, 4], [11, 11], [14, 17]]) L(g, [10 + s * 3, y0 + 1, 10 + s * 7.5, y1], 1.2, '#17131c');
    L(g, [8.5, 4, 6.5, 1.5], 1, '#17131c'); L(g, [11.5, 4, 13.5, 1.5], 1, '#17131c');
    E(g, 10, 5.5, 3.2, 2.6, '#17131c'); E(g, 10, 11.5, 5, 6, '#8f241c'); E(g, 10, 11, 4.6, 5.6, '#e0483a'); R(g, 9.5, 6, 1, 11, '#8f241c');
    E(g, 7.6, 9.5, 1.1, 1.1, '#17131c'); E(g, 12.4, 9.5, 1.1, 1.1, '#17131c'); E(g, 7.4, 13.5, 1, 1, '#17131c'); E(g, 12.6, 13.5, 1, 1, '#17131c');
    E(g, 8.8, 5, 0.8, 0.8, '#ffffff'); E(g, 11.2, 5, 0.8, 0.8, '#ffffff'); E(g, 7.6, 8, 1.4, 0.9, '#ff9a8a');
  };
  const flag = (g) => {
    R(g, 6, 3, 1.5, 14, '#3c2616'); R(g, 4, 16, 6, 2, '#3c2616');
    g.fillStyle = '#1e6a34'; g.beginPath(); g.moveTo(7.5 * u, 3 * u); g.lineTo(17.5 * u, 6.5 * u); g.lineTo(7.5 * u, 11 * u); g.closePath(); g.fill();
    g.fillStyle = '#3fb65c'; g.beginPath(); g.moveTo(7.5 * u, 3.6 * u); g.lineTo(16 * u, 6.5 * u); g.lineTo(7.5 * u, 10 * u); g.closePath(); g.fill();
    L(g, [9, 6.8, 10.3, 8.2, 12.6, 5.4], 1.1, '#ffffff');
  };
  const T = { hidden: mk((g) => hidden(g, false)), down: mk((g) => hidden(g, true)), open: mk((g) => open(g)), nums: [] };
  for (let n = 1; n <= 8; n++) T.nums[n] = mk((g) => { open(g); const s = Math.max(1, Math.floor(c / 10)); canvasText(g, String(n), Math.round((c - 5 * s) / 2) + 1, Math.round((c - 7 * s) / 2) + 1, NUM[n], s); });
  T.bug = mk((g) => { open(g); bug(g); });
  T.boom = mk((g) => { open(g, '#ffb02e'); for (let i = 0; i < 8; i++) { const a = i * 0.785; L(g, [10 + Math.cos(a) * 6, 10 + Math.sin(a) * 6, 10 + Math.cos(a) * 9.5, 10 + Math.sin(a) * 9.5], 1.6, '#c23a2e'); } bug(g); });
  T.flag = mk((g) => { hidden(g, false); flag(g); });
  T.mark = mk((g) => { hidden(g, false); const s = Math.max(1, Math.floor(c / 10)); canvasText(g, '?', Math.round((c - 5 * s) / 2), Math.round((c - 7 * s) / 2), '#ffd23c', s); });
  T.wrong = mk((g) => { open(g); flag(g); L(g, [3, 3, 17, 17], 1.8, '#c23a2e'); L(g, [17, 3, 3, 17], 1.8, '#c23a2e'); });
  T.squashed = mk((g) => { open(g, '#dfeecf'); bug(g); L(g, [5, 12, 9, 16, 16, 6], 2, '#1e6a34'); });
  return T;
}

/** The status face: an original rubber duck. mood: idle | down | win | lose */
function drawDuck(g, mood) {
  g.clearRect(0, 0, 26, 26); g.imageSmoothingEnabled = false;
  const E = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 6.3); g.fill(); };
  const L = (pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
  E(13, 14, 11.5, 11, '#7a5a08'); E(13, 14, 10.5, 10, '#ffd23c'); E(9.5, 9.5, 4.5, 3, '#ffe98a');
  L([13, 3.5, 12, 1], 1.4, '#ffd23c'); L([14.5, 4, 16, 1.5], 1.4, '#ffd23c');
  if (mood === 'lose') { for (const x of [8.5, 17.5]) { L([x - 2, 10, x + 2, 14], 1.5, '#17131c'); L([x + 2, 10, x - 2, 14], 1.5, '#17131c'); } }
  else if (mood === 'win') { L([6, 12.5, 8.5, 10.5, 11, 12.5], 1.5, '#17131c'); L([15, 12.5, 17.5, 10.5, 20, 12.5], 1.5, '#17131c'); }
  else { const r = mood === 'down' ? 2.6 : 2; E(8.5, 12, r, r + 0.3, '#17131c'); E(17.5, 12, r, r + 0.3, '#17131c'); E(9.1, 11.2, 0.8, 0.8, '#ffffff'); E(18.1, 11.2, 0.8, 0.8, '#ffffff'); }
  if (mood === 'down') { E(13, 19, 3.6, 3.4, '#b85a10'); E(13, 19, 2.2, 2, '#5a1a0a'); }
  else if (mood === 'lose') { E(13, 19.5, 5.5, 2.4, '#b85a10'); E(13, 19, 5, 1.8, '#ff8a1e'); L([8.5, 19.2, 17.5, 19.2], 0.8, '#b85a10'); E(21, 6, 1.2, 2, '#7fc4ff'); }
  else { E(13, 18.5, 6, mood === 'win' ? 3.4 : 2.6, '#b85a10'); E(13, 18, 5.4, mood === 'win' ? 2.8 : 2, '#ff8a1e'); if (mood === 'win') E(13, 19.2, 3.4, 1.6, '#8f241c'); else L([8, 18.4, 18, 18.4], 0.8, '#b85a10'); }
  if (mood === 'win') { g.fillStyle = '#c23a2e'; g.beginPath(); g.moveTo(13, -1); g.lineTo(18, 6); g.lineTo(8, 6); g.closePath(); g.fill(); L([8, 6, 18, 6], 1.4, '#ffffff'); E(13, 0, 1.4, 1.4, '#ffffff'); }
}

/** Three-digit dot-matrix counter. */
function drawCounter(cv, n, label) {
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  g.fillStyle = '#1c120c'; g.fillRect(0, 0, cv.width, cv.height);
  const s = String(Math.max(-99, Math.min(999, n | 0))).padStart(3, n < 0 ? ' ' : '0');
  canvasText(g, '888', 4, 11, '#3a2410', 3); canvasText(g, s, 4, 11, '#ffb02e', 3);
  g.fillStyle = '#1c120c'; for (let x = 6; x < cv.width; x += 3) g.fillRect(x, 10, 1, 23); for (let y = 13; y < 33; y += 3) g.fillRect(0, y, cv.width, 1);
  canvasText(g, label, 4, 2, '#a3783c', 1);
}

export function launchBugsweeper(os, ctx) {
  const h = os.h; const cfg = store(os, 'bugsweep'); const audio = ctx.audio;
  let size = SIZES.find((s) => s.id === cfg.get('size', 'intern')) || SIZES[0];
  let marks = cfg.get('marks', false), sound = cfg.get('sound', true);
  let W = 0, H = 0, N = 0, bug = null, adj = null, st = null;
  let phase = 'ready', paused = false, flags = 0, opened = 0, time = 0, t0 = 0, boom = -1, cur = 0, showCur = false, press = -1, cell = 20, tiles = null, timer = 0, win = null;

  const tone = (o) => { if (sound) audio?.tone?.(o); }; const noise = (o) => { if (sound) audio?.noise?.(o); };
  const sClick = () => tone({ freq: 520, type: 'square', dur: 0.03, vol: 0.05 });
  const sOpen = (n) => tone({ freq: 380 + Math.min(n, 12) * 30, type: 'triangle', dur: 0.06, vol: 0.09 });
  const sFlag = (on) => { tone({ freq: on ? 700 : 420, type: 'square', dur: 0.04, vol: 0.06 }); tone({ freq: on ? 940 : 300, type: 'square', dur: 0.05, vol: 0.06, at: 0.04 }); };
  const sBoom = () => { noise({ dur: 0.5, vol: 0.3, filter: 'lowpass', freq: 900, slide: -700 }); tone({ freq: 140, type: 'sawtooth', dur: 0.5, vol: 0.2, slide: -100 }); };
  const sWin = () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: i === 4 ? 0.5 : 0.11, vol: 0.13, at: i * 0.1 }));

  const count = h('canvas', { class: 'bs-counter', width: 61, height: 36 }), clockCv = h('canvas', { class: 'bs-counter', width: 61, height: 36 });
  const duckCv = h('canvas', { width: 26, height: 26 }); const duckG = duckCv.getContext('2d');
  const duck = h('button', { class: 'w95-btn bs-duck', title: 'New game (F2)', onclick: () => newGame() }, duckCv);
  const board = h('canvas', { class: 'bs-board' }); const bg = board.getContext('2d');
  const veil = h('div', { class: 'bs-veil', hidden: true }, h('b', { text: 'PAUSED' }), h('span', { text: 'No peeking at the codebase.' }));
  const root = h('div', { class: 'bs-root' }, h('div', { class: 'bs-top w95-inset' }, count, duck, clockCv), h('div', { class: 'bs-field w95-inset' }, board, veil));

  let mood = '';
  const setMood = (m) => { if (m !== mood) { mood = m; drawDuck(duckG, m); } };
  const hud = () => { drawCounter(count, size.n - flags, 'BUGS'); drawCounter(clockCv, Math.min(999, Math.floor(time)), 'SECS'); };
  const status = () => {
    const best = cfg.get('best', {})[size.id];
    win?.setStatus(phase === 'won' ? `Clean build in ${Math.floor(time)} s.` : phase === 'lost' ? 'You shipped a bug. The duck saw everything.' : `${size.name}: ${size.w} x ${size.h}, ${size.n} bugs.` + (best != null ? `  Best ${best} s.` : ''));
  };

  function drawCell(i) {
    const x = (i % W) * cell, y = ((i / W) | 0) * cell; const s = st[i]; let t;
    if (phase === 'lost' && bug[i] && s !== FLAG) t = i === boom ? tiles.boom : tiles.bug;
    else if (phase === 'lost' && s === FLAG && !bug[i]) t = tiles.wrong;
    else if (phase === 'won' && bug[i]) t = tiles.squashed;
    else if (s === OPEN) t = adj[i] ? tiles.nums[adj[i]] : tiles.open;
    else if (s === FLAG) t = tiles.flag;
    else if (s === MARK) t = tiles.mark;
    else t = i === press ? tiles.down : tiles.hidden;
    bg.drawImage(t, x, y);
    if (showCur && i === cur && (phase === 'ready' || phase === 'play')) { bg.strokeStyle = '#ffd23c'; bg.lineWidth = 2; bg.strokeRect(x + 2, y + 2, cell - 4, cell - 4); }
  }
  const draw = () => { for (let i = 0; i < N; i++) drawCell(i); };
  const around = (i, fn) => { const x = i % W, y = (i / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) fn(ny * W + nx); } };

  function layout() {
    const wa = os.workArea();
    cell = Math.max(14, Math.min(24, Math.floor((wa.w - 40) / W), Math.floor((wa.h - 150) / H)));
    tiles = makeTiles(cell); board.width = W * cell; board.height = H * cell; board.style.width = W * cell + 'px'; board.style.height = H * cell + 'px';
    if (win && win.state === 'normal') {
      const dw = root.offsetWidth - win.body.clientWidth, dh = root.offsetHeight - win.body.clientHeight;
      if (dw || dh) win.resize(win.w + dw, win.h + dh);
      if (win.x + win.w > wa.w || win.y + win.h > wa.h || win.x < 0) win.center();
    }
  }
  function newGame(sz) {
    if (sz && sz !== size) { size = sz; cfg.set('size', size.id); }
    const resize = W !== size.w || H !== size.h;
    W = size.w; H = size.h; N = W * H; bug = new Uint8Array(N); adj = new Uint8Array(N); st = new Uint8Array(N);
    phase = 'ready'; paused = false; flags = 0; opened = 0; time = 0; boom = -1; press = -1; cur = Math.min(cur, N - 1); veil.hidden = true;
    if (resize || !tiles) layout();
    setMood('idle'); hud(); draw(); status();
  }
  function plant(safe) {
    const banned = new Set([safe]); around(safe, (j) => banned.add(j));
    const free = []; for (let i = 0; i < N; i++) if (!banned.has(i)) free.push(i);
    for (let k = 0; k < size.n; k++) { const r = k + Math.floor(Math.random() * (free.length - k)); const t = free[k]; free[k] = free[r]; free[r] = t; bug[free[k]] = 1; }
    for (let i = 0; i < N; i++) { let n = 0; around(i, (j) => { n += bug[j]; }); adj[i] = n; }
    phase = 'play'; t0 = performance.now();
  }
  function flood(i) {
    const stack = [i]; let n = 0;
    while (stack.length) { const c = stack.pop(); if (st[c] === OPEN || st[c] === FLAG) continue; st[c] = OPEN; opened++; n++; if (!adj[c]) around(c, (j) => { if (st[j] !== OPEN && st[j] !== FLAG && !bug[j]) stack.push(j); }); }
    return n;
  }
  function lose(i) { boom = i; phase = 'lost'; setMood('lose'); sBoom(); draw(); status(); }
  function checkWin() {
    if (opened !== N - size.n) return;
    phase = 'won'; time = (performance.now() - t0) / 1000; flags = size.n; setMood('win'); hud(); draw(); sWin();
    const secs = Math.floor(time); const best = { ...cfg.get('best', {}) }; const record = best[size.id] == null || secs < best[size.id];
    if (record) { best[size.id] = secs; cfg.set('best', best); }
    cfg.set('wins', (cfg.get('wins', 0) | 0) + 1); status();
    reward(secs, record);
  }
  function reveal(i) {
    if (phase === 'ready') plant(i);
    if (phase !== 'play' || paused) return;
    if (st[i] === OPEN) { chord(i); return; }
    if (st[i] === FLAG) return;
    if (bug[i]) { lose(i); return; }
    sOpen(flood(i)); draw(); checkWin();
  }
  function chord(i) {
    if (phase !== 'play' || st[i] !== OPEN || !adj[i]) return;
    let f = 0; around(i, (j) => { if (st[j] === FLAG) f++; }); if (f !== adj[i]) { sClick(); return; }
    let hit = -1, n = 0; around(i, (j) => { if (st[j] === FLAG || st[j] === OPEN) return; if (bug[j]) hit = j; else n += flood(j); });
    if (hit >= 0) { lose(hit); return; }
    if (n) { sOpen(n); draw(); checkWin(); }
  }
  function toggleFlag(i) {
    if (phase !== 'play' && phase !== 'ready') return; if (paused || st[i] === OPEN) return;
    if (st[i] === HIDDEN) { st[i] = FLAG; flags++; sFlag(true); } else if (st[i] === FLAG) { st[i] = marks ? MARK : HIDDEN; flags--; sFlag(false); } else st[i] = HIDDEN;
    hud(); drawCell(i);
  }
  function setPaused(on) {
    if (phase !== 'play' || on === paused) return;
    paused = on; if (on) time = (performance.now() - t0) / 1000; else t0 = performance.now() - time * 1000;
    veil.hidden = !on;
  }

  function reward(secs, record) {
    const list = ctx.PROJECTS || []; const p = list[Math.floor(Math.random() * list.length)];
    const content = h('div', { class: 'gm-about' },
      h('p', { text: `Clean build: ${size.name}, ${secs} seconds${record ? '. That is a new best.' : '.'}` }),
      h('p', { text: 'No bugs shipped. As a reward, here is a random thing Chad actually built:' }),
      p ? h('div', { class: 'gm-about-work w95-inset' }, h('img', { class: 'w95-icon', alt: '', width: 32, height: 32, src: os.icons.project(p, 32) }),
        h('div', {}, h('b', { text: `${p.id}  ${p.name}` }), h('span', { text: oneLiner(p, 170) }), p.metrics ? h('i', { text: p.metrics }) : null)) : null);
    os.dialog.box({ title: 'Bugsweeper - Clean Build', icon: 'bugsweep', content, width: 400, parent: win, buttons: p ? ['Open the Work', 'Play Again', 'Close'] : ['Play Again', 'Close'], defaultButton: 0, sound: 'tada' })
      .then((r) => { if (r === 'Open the Work' && p) os.openProject(p.id); else if (r === 'Play Again') newGame(); });
  }
  function bestTimes() {
    const best = cfg.get('best', {});
    const content = h('div', { class: 'gm-help' }, h('table', {}, SIZES.map((s) => h('tr', {}, h('th', { text: s.name }), h('td', { text: best[s.id] != null ? `${best[s.id]} seconds` : 'no clean build yet' })))),
      h('p', { text: `Clean builds so far: ${cfg.get('wins', 0) | 0}` }));
    os.dialog.box({ title: 'Bugsweeper - Best Times', icon: 'bugsweep', content, width: 300, parent: win, buttons: ['OK', 'Reset'], defaultButton: 0 }).then((r) => { if (r === 'Reset') { cfg.set('best', {}); cfg.set('wins', 0); status(); } });
  }

  // --- pointer -----------------------------------------------------------------------------------------------------
  const cellAt = (e) => { const r = os.localRect(board), q = os.toLocal(e); const x = Math.floor(((q.x - r.x) / (r.w || 1)) * W), y = Math.floor(((q.y - r.y) / (r.h || 1)) * H); return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x; };
  const setPress = (i) => { if (i === press) return; const old = press; press = i; if (old >= 0) drawCell(old); if (i >= 0) drawCell(i); };
  let btn = -1;
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  board.addEventListener('pointerdown', (e) => {
    if (paused || (phase !== 'play' && phase !== 'ready')) return;
    const i = cellAt(e); if (i < 0) return; e.preventDefault(); showCur = false; cur = i;
    try { board.setPointerCapture(e.pointerId); } catch { /* fine */ }
    if (e.button === 2) { btn = -1; toggleFlag(i); draw(); return; }
    btn = e.button === 1 || e.buttons === 3 ? 1 : 0;
    if (st[i] === HIDDEN || st[i] === MARK) setPress(i);
    setMood('down');
  });
  board.addEventListener('pointermove', (e) => { if (btn < 0 || press < 0) return; const i = cellAt(e); setPress(i >= 0 && (st[i] === HIDDEN || st[i] === MARK) ? i : -1); });
  const release = (e) => {
    if (btn < 0) return; const b = btn; btn = -1; setPress(-1);
    if (phase === 'play' || phase === 'ready') setMood('idle');
    const i = cellAt(e); if (i < 0) return;
    if (b === 1) chord(i); else reveal(i);
  };
  board.addEventListener('pointerup', release);
  board.addEventListener('pointercancel', () => { btn = -1; setPress(-1); if (phase === 'play' || phase === 'ready') setMood('idle'); });

  // --- keys --------------------------------------------------------------------------------------------------------
  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const c = e.code; let used = true;
    if (c === 'F2') newGame(); else if (c === 'F1') help(); else if (c === 'KeyP' || c === 'Pause') setPaused(!paused);
    else if (paused || (phase !== 'play' && phase !== 'ready')) used = c === 'Space' || c.startsWith('Arrow');
    else if (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown') {
      let x = cur % W, y = (cur / W) | 0; if (c === 'ArrowLeft') x = (x + W - 1) % W; else if (c === 'ArrowRight') x = (x + 1) % W; else if (c === 'ArrowUp') y = (y + H - 1) % H; else y = (y + 1) % H;
      cur = y * W + x; showCur = true; draw();
    } else if (c === 'Space' || c === 'Enter') { showCur = true; if (!e.repeat) reveal(cur); draw(); }
    else if (c === 'KeyF') { showCur = true; if (!e.repeat) toggleFlag(cur); draw(); }
    else used = false;
    if (used) e.preventDefault();
  }

  const help = () => helpBox(os, win, 'Bugsweeper', [
    ['Left click', 'Open a tile. A number is how many of its eight neighbours are bugs.'],
    ['Right click', 'Plant a SHIP IT flag where you are sure a bug lives.'],
    ['Click a number', 'If its flags add up, the rest of its neighbours open at once. (Both buttons or middle click also work.)'],
    ['Keyboard', 'Arrows move, Space opens, F flags, P pauses, F2 starts over.'],
    'Your first click is always safe. Open every clean tile to win; win to be shown something Chad built.',
  ], 'The codebase has bugs in it. Find all the lines that do not.');

  const menubar = gameMenubar(() => win, {
    name: 'Bugsweeper', onNew: () => newGame(), onPause: () => setPaused(!paused), paused: () => paused, canPause: () => phase === 'play',
    extraGame: () => [...SIZES.map((s) => ({ label: s.label, radio: true, checked: s === size, action: () => newGame(s) })), { separator: true }, { label: '&Best Times...', action: bestTimes }],
    options: () => [
      { label: '&Sound', checked: sound, action: () => { sound = !sound; cfg.set('sound', sound); } },
      { label: '&Question Marks (?)', checked: marks, action: () => { marks = !marks; cfg.set('marks', marks); } },
    ],
    onHelp: help,
    onAbout: () => aboutBox(os, ctx, win, { title: 'Bugsweeper', icon: 'bugsweep', projectId: PROJECT, lines: [
      'Bugsweeper. An original Chadsoft puzzle about the only honest way to find bugs: slowly, by counting.',
      'In real life Chad lets the tests do it. This blueprint ships guarded by a few hundred of them:'] }),
  });

  win = os.wm.create({ title: 'Bugsweeper', icon: 'bugsweep', appId: 'bugsweep', width: 240, height: 320, resizable: false, className: 'bs-window', content: root, menubar, statusbar: ' ' });
  newGame();
  win.on('key', onKey);
  win.on('blur', () => { btn = -1; setPress(-1); if (phase === 'play') setPaused(true); });
  const offActive = ctx.bus?.on?.('os:active', (on) => { if (!on && phase === 'play') setPaused(true); });   // the visitor leaned back from the PC
  timer = setInterval(() => { if (phase === 'play' && !paused) { const t = (performance.now() - t0) / 1000; if (Math.floor(t) !== Math.floor(time)) { time = t; drawCounter(clockCv, Math.min(999, Math.floor(time)), 'SECS'); } else time = t; } }, 200);
  win.on('close', () => { clearInterval(timer); offActive?.(); if (window.__bugsweep?.win === win) delete window.__bugsweep; });

  // test hook
  window.__bugsweep = {
    win, get state() { return { phase, paused, flags, opened, size: size.id, time: Math.floor(time), cell }; },
    newGame: (id) => newGame(SIZES.find((s) => s.id === id) || size), reveal: (x, y) => reveal(y * W + x), flag: (x, y) => { toggleFlag(y * W + x); draw(); }, chord: (x, y) => chord(y * W + x),
    bugs: () => Array.from(bug), pause: (on = true) => setPaused(on),
    solve(leave = 0) { if (phase === 'ready') reveal(0); let left = leave; for (let i = 0; i < N && phase === 'play'; i++) if (!bug[i] && st[i] !== OPEN) { if (left > 0) { left--; continue; } reveal(i); } return phase; },
    boom() { if (phase === 'ready') reveal(0); const i = bug.indexOf(1); reveal(i); return phase; },
  };
  return win;
}
