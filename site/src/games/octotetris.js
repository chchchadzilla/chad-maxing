// OCTOTETRIS — Chad's design (CK-104), playable. The board is a truncated-square tiling: octagons on a grid with
// a small square in every gap. Pieces enter from all four edges in turn (north, east, south, west), travel toward
// the centre and come to rest on the centre axis or on whatever is already there. A full row, a full column or
// either long diagonal clears; clear on several axes at once and the score multiplies by the square of the axes.
// Everything is drawn in code.
import { store, aboutBox, helpBox, gameMenubar } from './shell.js';
import { canvasText } from './pix.js';

const N = 11, MID = 5, P = 28, OX = 12, OY = 12, CW = 474, CH = N * P + OY * 2;
const CUT = P / (2 + Math.SQRT2);
const DIRS = [[0, 1], [-1, 0], [0, -1], [1, 0]];                     // travel vector for a piece entering from N, E, S, W
const EDGE = ['NORTH', 'EAST', 'SOUTH', 'WEST'];
const SHAPES = [
  [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [0, 1], [0, 2], [1, 2]],
  [[1, 0], [1, 1], [1, 2], [0, 2]], [[1, 0], [2, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1], [2, 1]], [[0, 0], [1, 0], [0, 1]],
];
const COLORS = [['#3fd0e6', '#a8f0fa', '#1f8fa8'], ['#ffd23c', '#fff2a8', '#c8960c'], ['#b06af0', '#dcbcff', '#7438b8'], ['#ff8a3c', '#ffc89a', '#c2561a'],
  ['#4a8af0', '#a8c8ff', '#2a56b8'], ['#7be03c', '#c8f8a0', '#3f9a1c'], ['#ff5aa8', '#ffb0d4', '#c2307a'], ['#f0f0e6', '#ffffff', '#a8a898']];
const CORE = 9, PROJECT = 'CK-104';

function octPath(g, x, y, s, inset) {
  const k = CUT * (s / P), a = inset, b = s - inset, ka = k + inset * 0.42, kb = s - k - inset * 0.42;
  g.beginPath(); g.moveTo(x + ka, y + a); g.lineTo(x + kb, y + a); g.lineTo(x + b, y + ka); g.lineTo(x + b, y + kb); g.lineTo(x + kb, y + b); g.lineTo(x + ka, y + b); g.lineTo(x + a, y + kb); g.lineTo(x + a, y + ka); g.closePath();
}
function makeTiles() {
  const mk = (draw) => { const c = document.createElement('canvas'); c.width = c.height = P * 2; const g = c.getContext('2d'); g.scale(2, 2); draw(g); return c; };
  const gem = ([main, light, dark]) => mk((g) => {
    octPath(g, 0, 0, P, 1); g.fillStyle = dark; g.fill();
    octPath(g, 0, 0, P, 3.2); g.fillStyle = main; g.fill();
    g.save(); octPath(g, 0, 0, P, 3.2); g.clip(); g.fillStyle = light; g.beginPath(); g.moveTo(0, 0); g.lineTo(P, 0); g.lineTo(P * 0.62, P * 0.3); g.lineTo(P * 0.3, P * 0.62); g.lineTo(0, P); g.closePath(); g.globalAlpha = 0.55; g.fill(); g.restore();
    octPath(g, 0, 0, P, 7.5); g.fillStyle = main; g.fill(); g.fillStyle = '#ffffff'; g.globalAlpha = 0.7; g.fillRect(8, 8, 4, 2); g.fillRect(8, 8, 2, 4); g.globalAlpha = 1;
  });
  return {
    gems: COLORS.map(gem),
    empty: mk((g) => { octPath(g, 0, 0, P, 1.5); g.fillStyle = '#141d38'; g.fill(); g.strokeStyle = '#26335c'; g.lineWidth = 1; g.stroke(); }),
    axis: mk((g) => { octPath(g, 0, 0, P, 1.5); g.fillStyle = '#1c2a52'; g.fill(); g.strokeStyle = '#3a4c86'; g.lineWidth = 1; g.stroke(); }),
    diag: mk((g) => { octPath(g, 0, 0, P, 1.5); g.fillStyle = '#18233f'; g.fill(); g.strokeStyle = '#4a3a7a'; g.lineWidth = 1; g.stroke(); }),
    ghost: mk((g) => { octPath(g, 0, 0, P, 3); g.strokeStyle = '#ffffff'; g.globalAlpha = 0.55; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.stroke(); }),
    flash: mk((g) => { octPath(g, 0, 0, P, 1); g.fillStyle = '#ffffff'; g.fill(); }),
    core: mk((g) => { octPath(g, 0, 0, P, 1); g.fillStyle = '#8a5a08'; g.fill(); octPath(g, 0, 0, P, 3.2); g.fillStyle = '#ffd23c'; g.fill(); octPath(g, 0, 0, P, 7); g.fillStyle = '#fff6c8'; g.fill(); octPath(g, 0, 0, P, 10.5); g.fillStyle = '#ffd23c'; g.fill(); }),
  };
}

export function launchOctoTetris(os, ctx) {
  const h = os.h, cfg = store(os, 'octotet'), audio = ctx.audio;
  let sound = cfg.get('sound', true), ghostOn = cfg.get('ghost', true);
  const tone = (o) => { if (sound) audio?.tone?.(o); }, noise = (o) => { if (sound) audio?.noise?.(o); };
  const grid = new Uint8Array(N * N), marks = new Uint8Array(N * N);
  const cur = { sx: new Int8Array(4), sy: new Int8Array(4), n: 0, x: 0, y: 0, dir: 0, col: 0, w: 0, hh: 0 };
  const tmpx = new Int8Array(4), tmpy = new Int8Array(4);
  const next = { shape: 0, dir: 0 };
  let phase = 'title', score = 0, best = cfg.get('best', 0) | 0, lines = 0, level = 1, turn = 0, fallT = 0, lockT = 0, lockMoves = 0, clearT = 0, chain = 1, msgA = '', msgB = '', msgT = 0, last = 0, raf = 0, win = null, t = 0, ghostD = 0, bestNew = false;
  const tiles = makeTiles();

  const canvas = h('canvas', { class: 'ot-canvas', width: CW * 2, height: CH * 2 }); const g = canvas.getContext('2d');
  const overlay = h('div', { class: 'ot-overlay' });
  const root = h('div', { class: 'ot-root' }, canvas, overlay);

  // --- rules ---------------------------------------------------------------------------------------------------------
  const inAxis = (dir, x, y) => (dir === 0 ? y <= MID : dir === 1 ? x >= MID : dir === 2 ? y >= MID : x <= MID);
  function fits(px, py, sx, sy, n, dir) {
    for (let i = 0; i < n; i++) { const x = px + sx[i], y = py + sy[i]; if (x < 0 || y < 0 || x >= N || y >= N || grid[y * N + x] || !inAxis(dir, x, y)) return false; }
    return true;
  }
  function loadShape(shape, rot) {
    const s = SHAPES[shape]; cur.n = s.length; let minx = 99, miny = 99, maxx = -99, maxy = -99;
    for (let i = 0; i < s.length; i++) { let x = s[i][0], y = s[i][1]; for (let r = 0; r < rot; r++) { const q = x; x = -y; y = q; } cur.sx[i] = x; cur.sy[i] = y; minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); }
    for (let i = 0; i < s.length; i++) { cur.sx[i] -= minx; cur.sy[i] -= miny; }
    cur.w = maxx - minx + 1; cur.hh = maxy - miny + 1; cur.col = shape;
  }
  function spawn() {
    loadShape(next.shape, next.dir); cur.dir = next.dir;
    // start near the middle of the entry edge; if that spot is taken, try the rest of the edge before giving up
    const vert = cur.dir === 0 || cur.dir === 2, span = vert ? N - cur.w : N - cur.hh, first = Math.max(0, Math.min(span, MID - ((vert ? cur.w : cur.hh) >> 1) + ((Math.random() * 5) | 0) - 2));
    turn++; next.shape = (Math.random() * SHAPES.length) | 0; next.dir = turn % 4;
    fallT = 0; lockT = 0; lockMoves = 0;
    let ok = false;
    for (let k = 0; k <= span * 2 && !ok; k++) {
      const pos = first + (k % 2 ? (k + 1) >> 1 : -(k >> 1)); if (pos < 0 || pos > span) continue;
      cur.x = vert ? pos : cur.dir === 1 ? N - cur.w : 0; cur.y = vert ? (cur.dir === 0 ? 0 : N - cur.hh) : pos;
      ok = fits(cur.x, cur.y, cur.sx, cur.sy, cur.n, cur.dir);
    }
    if (!ok) { gameOver(); return; }
    phase = 'play';
  }
  function tryMove(dx, dy) { if (!fits(cur.x + dx, cur.y + dy, cur.sx, cur.sy, cur.n, cur.dir)) return false; cur.x += dx; cur.y += dy; return true; }
  function nudge() { if (lockT > 0 && lockMoves < 10) { lockT = 0.001; lockMoves++; } }
  function shift(d) { const v = DIRS[cur.dir]; if (tryMove(v[1] ? d : 0, v[0] ? d : 0)) { tone({ freq: 330, type: 'square', dur: 0.02, vol: 0.04 }); nudge(); } }
  function rotate() {
    let w = 0, hh = 0; for (let i = 0; i < cur.n; i++) { tmpx[i] = -cur.sy[i]; tmpy[i] = cur.sx[i]; }
    let minx = 99, miny = 99; for (let i = 0; i < cur.n; i++) { minx = Math.min(minx, tmpx[i]); miny = Math.min(miny, tmpy[i]); }
    for (let i = 0; i < cur.n; i++) { tmpx[i] -= minx; tmpy[i] -= miny; w = Math.max(w, tmpx[i] + 1); hh = Math.max(hh, tmpy[i] + 1); }
    const bx = cur.x + ((cur.w - w) >> 1), by = cur.y + ((cur.hh - hh) >> 1), v = DIRS[cur.dir];
    for (const [kx, ky] of [[0, 0], [v[1], v[0]], [-v[1], -v[0]], [-v[0], -v[1]], [2 * v[1], 2 * v[0]], [-2 * v[1], -2 * v[0]]]) {
      if (fits(bx + kx, by + ky, tmpx, tmpy, cur.n, cur.dir)) { cur.sx.set(tmpx); cur.sy.set(tmpy); cur.x = bx + kx; cur.y = by + ky; cur.w = w; cur.hh = hh; tone({ freq: 520, type: 'triangle', dur: 0.04, vol: 0.07 }); nudge(); return true; }
    }
    return false;
  }
  function soft() { const v = DIRS[cur.dir]; if (tryMove(v[0], v[1])) { fallT = 0; score += 1; return true; } return false; }
  function hard() { const v = DIRS[cur.dir]; let n = 0; while (tryMove(v[0], v[1])) n++; score += n * 2; lock(); }
  function lock() {
    for (let i = 0; i < cur.n; i++) grid[(cur.y + cur.sy[i]) * N + cur.x + cur.sx[i]] = cur.col + 1;
    tone({ freq: 110, type: 'triangle', dur: 0.09, vol: 0.2, slide: -40 }); noise({ dur: 0.04, vol: 0.08, freq: 900 });
    chain = 1; if (!findClears()) spawn();
  }
  const full = (x0, y0, dx, dy) => { for (let i = 0; i < N; i++) if (!grid[(y0 + dy * i) * N + x0 + dx * i]) return false; return true; };
  const mark = (x0, y0, dx, dy) => { for (let i = 0; i < N; i++) marks[(y0 + dy * i) * N + x0 + dx * i] = 1; };
  let pend = { rows: [], cols: [] };
  function findClears() {
    marks.fill(0); pend.rows.length = 0; pend.cols.length = 0; let n = 0, axes = 0, any = false;
    for (let r = 0; r < N; r++) if (full(0, r, 1, 0)) { mark(0, r, 1, 0); pend.rows.push(r); n++; any = true; } if (any) axes++;
    any = false; for (let c = 0; c < N; c++) if (full(c, 0, 0, 1)) { mark(c, 0, 0, 1); pend.cols.push(c); n++; any = true; } if (any) axes++;
    if (full(0, 0, 1, 1)) { mark(0, 0, 1, 1); n++; axes++; } if (full(N - 1, 0, -1, 1)) { mark(N - 1, 0, -1, 1); n++; axes++; }
    if (!n) return false;
    let charged = 0; for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const i = y * N + x; if (grid[i] && grid[i + 1] && grid[i + N] && grid[i + N + 1] && (marks[i] || marks[i + 1] || marks[i + N] || marks[i + N + 1])) charged++; }
    const pts = (100 * n * axes * axes * chain + charged * 25) * level; score += pts; lines += n; level = 1 + ((lines / 6) | 0);
    msgA = `${n} LINE${n > 1 ? 'S' : ''}, ${axes} AX${axes > 1 ? 'ES' : 'IS'}: X${axes * axes}`; msgB = `${chain > 1 ? `CHAIN X${chain}  ` : ''}+${pts}`; msgT = 3;
    phase = 'clear'; clearT = 0.38;
    [523, 659, 784, 1047, 1319, 1568].slice(0, 2 + axes + Math.min(n, 2)).forEach((f, i) => tone({ freq: f * (chain > 1 ? 1.12 : 1), type: 'triangle', dur: 0.12, vol: 0.12, at: i * 0.06 }));
    return true;
  }
  function applyClears() {
    for (let i = 0; i < N * N; i++) if (marks[i] && grid[i] !== CORE) grid[i] = 0;
    const mv = (to, from) => { if (grid[to] !== CORE && grid[from] !== CORE) { grid[to] = grid[from]; grid[from] = 0; } };
    const rows = pend.rows, cols = pend.cols;
    for (const r of rows) if (r < MID) for (let y = r; y > 0; y--) for (let x = 0; x < N; x++) mv(y * N + x, (y - 1) * N + x);
    for (let k = rows.length - 1; k >= 0; k--) { const r = rows[k]; if (r > MID) for (let y = r; y < N - 1; y++) for (let x = 0; x < N; x++) mv(y * N + x, (y + 1) * N + x); }
    for (const c of cols) if (c < MID) for (let x = c; x > 0; x--) for (let y = 0; y < N; y++) mv(y * N + x, y * N + x - 1);
    for (let k = cols.length - 1; k >= 0; k--) { const c = cols[k]; if (c > MID) for (let x = c; x < N - 1; x++) for (let y = 0; y < N; y++) mv(y * N + x, y * N + x + 1); }
    marks.fill(0); chain++;
    if (!findClears()) spawn();
  }
  function newGame() {
    grid.fill(0); marks.fill(0); grid[MID * N + MID] = CORE; score = 0; lines = 0; level = 1; turn = 0; msgT = 0; bestNew = false;
    next.shape = (Math.random() * SHAPES.length) | 0; next.dir = 0; overlay.hidden = true; last = 0; spawn();
  }
  function gameOver() {
    phase = 'over'; bestNew = score > best; if (bestNew) { best = score; cfg.set('best', best); }
    [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.25, vol: 0.1, at: i * 0.16 }));
    show('over');
  }
  function setPaused(on) { if (on && phase === 'play') { phase = 'pause'; show('pause'); } else if (!on && phase === 'pause') { phase = 'play'; overlay.hidden = true; last = 0; } }

  // --- overlay screens (title with the rules, pause, game over) ----------------------------------------------------
  function show(kind) {
    overlay.hidden = false; overlay.replaceChildren();
    const btn = (label, fn, def) => h('button', { class: 'w95-btn' + (def ? ' default' : ''), onclick: fn }, label);
    if (kind === 'title') overlay.append(h('div', { class: 'ot-card' },
      h('h2', { text: 'OCTOTETRIS' }), h('p', { class: 'ot-sub', text: 'Four edges. Four axes. One octagon too many.' }),
      h('ul', {},
        h('li', { text: 'Pieces enter from the north, east, south and west edges, in that order, and travel toward the centre.' }),
        h('li', { text: 'A piece stops on the centre axis (the lighter cross) or on whatever is already in its way.' }),
        h('li', { text: 'Fill a whole row, a whole column, or either long diagonal to clear it. The gold core counts as filled.' }),
        h('li', { text: 'Clear on several axes at once and the score multiplies: 1 axis x1, 2 axes x4, 3 axes x9, all 4 x16.' }),
        h('li', { text: 'Arrow toward the centre: faster. Arrow away from it: rotate. The other two: slide. Space: slam. P: pause.' })),
      h('div', { class: 'ot-row' }, btn('Start', () => newGame(), true), h('span', { text: best ? `Best: ${best}` : 'No score yet. Low bar.' }))));
    else if (kind === 'pause') overlay.append(h('div', { class: 'ot-card small' }, h('h2', { text: 'PAUSED' }), h('p', { text: 'The octagons are holding still. Unusual for them.' }), h('div', { class: 'ot-row' }, btn('Resume', () => setPaused(false), true))));
    else overlay.append(h('div', { class: 'ot-card small' }, h('h2', { text: 'GAME OVER' }),
      h('p', { text: `Score ${score}. ${lines} line${lines === 1 ? '' : 's'}, level ${level}.${bestNew ? ' New best.' : ` Best ${best}.`}` }),
      h('p', { text: 'An edge filled up. In the real engine this is where the maths gets smug.' }),
      h('div', { class: 'ot-row' }, btn('Play Again', () => newGame(), true), btn('Open the Work', () => os.openProject(PROJECT)))));
  }

  // --- drawing ---------------------------------------------------------------------------------------------------------
  const cellX = (x) => OX + x * P, cellY = (y) => OY + y * P;
  const put = (img, x, y) => g.drawImage(img, cellX(x), cellY(y), P, P);
  function arrow(dir, lit) {
    const v = DIRS[dir]; const cx = OX + (N * P) / 2 - v[0] * (N * P / 2 + 5), cy = OY + (N * P) / 2 - v[1] * (N * P / 2 + 5);
    g.fillStyle = lit ? '#ffd23c' : '#34446e'; g.beginPath();
    g.moveTo(cx + v[0] * 5, cy + v[1] * 5); g.lineTo(cx - v[0] * 3 + v[1] * 8, cy - v[1] * 3 + v[0] * 8); g.lineTo(cx - v[0] * 3 - v[1] * 8, cy - v[1] * 3 - v[0] * 8); g.closePath(); g.fill();
  }
  function label(s, x, y, col, sc = 1) { canvasText(g, s, x, y, col, sc); }
  const cache = { score: -1, scoreS: '', best: -1, bestS: '', lines: -1, linesS: '', level: -1, levelS: '' };
  const str = (k, v) => { if (cache[k] !== v) { cache[k] = v; cache[k + 'S'] = String(v); } return cache[k + 'S']; };
  function draw() {
    g.setTransform(2, 0, 0, 2, 0, 0); g.imageSmoothingEnabled = true;
    g.fillStyle = '#0c1226'; g.fillRect(0, 0, CW, CH);
    g.fillStyle = '#080c1a'; g.fillRect(OX - 6, OY - 6, N * P + 12, N * P + 12); g.strokeStyle = '#2a3a6a'; g.lineWidth = 1; g.strokeRect(OX - 5.5, OY - 5.5, N * P + 11, N * P + 11);
    const flash = phase === 'clear' && ((clearT * 16) | 0) % 2 === 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, v = grid[i];
      if (v === CORE) { put(tiles.core, x, y); continue; }
      if (v) put(marks[i] && flash ? tiles.flash : tiles.gems[v - 1], x, y);
      else put(x === MID || y === MID ? tiles.axis : x === y || x + y === N - 1 ? tiles.diag : tiles.empty, x, y);
    }
    // the small squares in the gaps: charged (gold) when all four octagons around one are filled
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
      const i = y * N + x, on = grid[i] && grid[i + 1] && grid[i + N] && grid[i + N + 1]; const cx = cellX(x + 1), cy = cellY(y + 1), d = CUT - 1.6;
      g.fillStyle = on ? '#ffd23c' : '#1a2444'; g.beginPath(); g.moveTo(cx, cy - d); g.lineTo(cx + d, cy); g.lineTo(cx, cy + d); g.lineTo(cx - d, cy); g.closePath(); g.fill();
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 3); g.globalAlpha = 0.25 + pulse * 0.3; g.strokeStyle = '#fff6c8'; g.lineWidth = 2; octPath(g, cellX(MID), cellY(MID), P, -1 - pulse * 2); g.stroke(); g.globalAlpha = 1;
    if (phase === 'play' || phase === 'pause') {
      if (ghostOn && ghostD > 0) { const v = DIRS[cur.dir]; for (let i = 0; i < cur.n; i++) put(tiles.ghost, cur.x + cur.sx[i] + v[0] * ghostD, cur.y + cur.sy[i] + v[1] * ghostD); }
      for (let i = 0; i < cur.n; i++) put(tiles.gems[cur.col], cur.x + cur.sx[i], cur.y + cur.sy[i]);
    }
    for (let d = 0; d < 4; d++) arrow(d, (phase === 'play' || phase === 'pause') && d === cur.dir);
    // side panel
    const sx = OX * 2 + N * P + 8; g.imageSmoothingEnabled = false;
    label('OCTOTETRIS', sx, 12, '#ffd23c', 2); label('CK-104', sx, 30, '#5a6ea8');
    label('SCORE', sx, 48, '#5a6ea8'); label(str('score', score), sx, 58, '#f0f0e6', 2);
    label('BEST', sx, 80, '#5a6ea8'); label(str('best', Math.max(best, score)), sx, 90, score > best && score > 0 ? '#7be03c' : '#a8b4d8', 2);
    label('LINES', sx, 112, '#5a6ea8'); label(str('lines', lines), sx, 122, '#f0f0e6', 2); label('LEVEL', sx + 62, 112, '#5a6ea8'); label(str('level', level), sx + 62, 122, '#f0f0e6', 2);
    label('NEXT, FROM THE', sx, 146, '#5a6ea8'); label(EDGE[next.dir], sx, 156, '#ffd23c', 2);
    g.fillStyle = '#080c1a'; g.fillRect(sx, 176, 108, 74); g.strokeStyle = '#2a3a6a'; g.strokeRect(sx + 0.5, 176.5, 107, 73);
    if (phase !== 'title') { const s = SHAPES[next.shape]; let w = 0, hh = 0; for (let k = 0; k < s.length; k++) { w = Math.max(w, s[k][0] + 1); hh = Math.max(hh, s[k][1] + 1); } const q = 16, bx = sx + 54 - (w * q) / 2, by = 213 - (hh * q) / 2; g.imageSmoothingEnabled = true; for (let k = 0; k < s.length; k++) g.drawImage(tiles.gems[next.shape], bx + s[k][0] * q, by + s[k][1] * q, q, q); g.imageSmoothingEnabled = false; }
    label('NOW, FROM THE', sx, 262, '#5a6ea8'); label(phase === 'title' ? '----' : EDGE[cur.dir], sx, 272, '#f0f0e6', 2);
    if (msgT > 0) { label(msgA, sx, 296, '#7be03c'); label(msgB, sx, 306, '#7be03c'); }
    else { label('ROW COLUMN DIAGONAL', sx, 296, '#34446e'); label('SEVERAL AT ONCE: X4+', sx, 306, '#34446e'); }
  }

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    if (!last) last = ts; const dt = Math.min(0.1, (ts - last) / 1000); last = ts; t += dt; if (msgT > 0) msgT -= dt;
    if (win.state === 'minimized' || !osVisible) return;
    if (phase === 'play') step(dt);
    else if (phase === 'clear') { clearT -= dt; if (clearT <= 0) applyClears(); }
    draw();
  }
  function step(dt) {
    const v = DIRS[cur.dir]; const interval = Math.max(0.1, 0.8 * Math.pow(0.86, level - 1));
    fallT += dt;
    if (fallT >= interval) { fallT = 0; tryMove(v[0], v[1]); }
    ghostD = 0; while (fits(cur.x + v[0] * (ghostD + 1), cur.y + v[1] * (ghostD + 1), cur.sx, cur.sy, cur.n, cur.dir)) ghostD++;
    if (ghostD === 0) { lockT += dt; if (lockT > 0.45) lock(); } else lockT = 0;
  }

  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const c = e.code;
    if (c === 'F2') { e.preventDefault(); newGame(); return; }
    if (c === 'F1') { e.preventDefault(); help(); return; }
    if (c === 'KeyP' || c === 'Pause' || c === 'Escape') { e.preventDefault(); if (phase === 'play') setPaused(true); else if (phase === 'pause') setPaused(false); return; }
    if (phase !== 'play') { if (c.startsWith('Arrow') || c === 'Space') e.preventDefault(); return; }   // Enter falls through to the overlay's default button
    const v = DIRS[cur.dir]; let ax = 0, ay = 0;
    if (c === 'ArrowLeft') ax = -1; else if (c === 'ArrowRight') ax = 1; else if (c === 'ArrowUp') ay = -1; else if (c === 'ArrowDown') ay = 1;
    if (ax || ay) { e.preventDefault(); if (ax === v[0] && ay === v[1]) soft(); else if (ax === -v[0] && ay === -v[1]) { if (!e.repeat) rotate(); } else shift(ax || ay); return; }
    if (c === 'Space') { e.preventDefault(); if (!e.repeat) hard(); } else if (c === 'KeyX' || c === 'KeyZ' || c === 'KeyR') { e.preventDefault(); if (!e.repeat) rotate(); }
  }
  const help = () => { if (phase === 'play') setPaused(true); return helpBox(os, win, 'OctoTetris', [
    ['Entry', 'Pieces enter from the north, east, south and west edges in turn. The yellow arrow marks the live edge.'],
    ['Resting', 'A piece travels toward the centre and stops on the centre axis or on anything already placed.'],
    ['Clearing', 'A full row, column or long diagonal clears. Cells further out slide one step toward the centre.'],
    ['Scoring', '100 per line, times the square of how many axes cleared at once, times the level. Gold squares add a bonus.'],
    ['Arrows', 'Toward the centre: faster. Away: rotate. The other two: slide.'],
    ['Space', 'Slam the piece home.'], ['P / Esc', 'Pause.'], ['F2', 'New game.'],
  ], 'Octagons on a truncated-square tiling, from four directions. It made sense at the time.'); };

  const menubar = gameMenubar(() => win, {
    name: 'OctoTetris', onNew: () => newGame(), onPause: () => setPaused(phase === 'play'), paused: () => phase === 'pause', canPause: () => phase === 'play' || phase === 'pause',
    extraGame: () => [{ label: '&Rules (Title Screen)', action: () => { phase = 'title'; show('title'); } }],
    options: () => [
      { label: '&Sound', checked: sound, action: () => { sound = !sound; cfg.set('sound', sound); } },
      { label: '&Ghost Piece', checked: ghostOn, action: () => { ghostOn = !ghostOn; cfg.set('ghost', ghostOn); } },
      { separator: true },
      { label: '&Reset Best Score', disabled: !best, action: () => { best = 0; cfg.set('best', 0); if (phase === 'title') show('title'); } },
    ],
    onHelp: help,
    onAbout: () => { if (phase === 'play') setPaused(true); aboutBox(os, ctx, win, { title: 'OctoTetris', icon: 'octotet', projectId: PROJECT, lines: [
      'OctoTetris for Chadows 95. A playable cut of a design Chad actually built: octagons, four entry edges, four clearing axes.',
      'The original is a web game engine. This one is the same idea, squeezed into a window from 1995:'] }); },
  });
  win = os.wm.create({ title: 'OctoTetris', icon: 'octotet', appId: 'octotet', width: CW + 12, height: CH + 50, resizable: false, className: 'ot-window', content: root, menubar });
  if (win.state === 'normal') { const dw = root.offsetWidth - win.body.clientWidth, dh = root.offsetHeight - win.body.clientHeight; if (dw || dh) win.resize(win.w + dw, win.h + dh); const wa = os.workArea(); if (win.x + win.w > wa.w || win.y + win.h > wa.h) win.center(); }
  grid[MID * N + MID] = CORE; show('title');
  win.on('key', onKey);
  win.on('blur', () => setPaused(true));
  let osVisible = true; const offVisible = ctx.bus?.on?.('os:visible', (v) => { osVisible = v !== false; last = 0; });
  const offActive = ctx.bus?.on?.('os:active', (on) => { if (!on) setPaused(true); });   // the visitor leaned back from the PC
  win.on('close', () => { cancelAnimationFrame(raf); offVisible?.(); offActive?.(); if (window.__octotet?.win === win) delete window.__octotet; });
  raf = requestAnimationFrame(frame);

  // test hook
  window.__octotet = {
    win, get state() { return { phase, score, best, lines, level, turn, dir: cur.dir, x: cur.x, y: cur.y, ghostD }; },
    start: () => newGame(), pause: (on = true) => setPaused(on), hard: () => { if (phase === 'play') hard(); }, rotate: () => rotate(), shift: (d) => shift(d), soft: () => soft(),
    grid: () => Array.from(grid), set: (x, y, v = 1) => { grid[y * N + x] = v; }, check: () => { chain = 1; return findClears(); },
    settle: () => { if (phase === 'clear') { clearT = 0; applyClears(); } return phase; },
    fillRow(r, gap = -1) { for (let x = 0; x < N; x++) if (x !== gap && !grid[r * N + x]) grid[r * N + x] = 1 + (x % 7); }, fillCol(c, gap = -1) { for (let y = 0; y < N; y++) if (y !== gap && !grid[y * N + c]) grid[y * N + c] = 1 + (y % 7); },
    fillDiag(anti, gap = -1) { for (let i = 0; i < N; i++) { const x = anti ? N - 1 - i : i; if (i !== gap && !grid[i * N + x]) grid[i * N + x] = 1 + (i % 7); } },
    over: () => gameOver(),
  };
  return win;
}
