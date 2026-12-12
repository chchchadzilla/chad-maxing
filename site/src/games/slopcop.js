// SLOP COP 3D — episode data for the fps engine. An original first-person game themed on CK-019 (Slop Cop, the
// visual-QA referee skill that issues ship / fix / kill verdicts on AI-generated assets). You patrol the office
// after hours with the Verdict Stamp; the slop fights back. Every texture, sprite, sound and note is generated
// here in code. Level, enemies, names and art are original.
import { EV } from './fps-sim.js';
import { art, hex, rng, speckle, canvasText, text, textCenter, rect, frame, num, blit, blitScaled, textWidth } from './pix.js';
import { W, H, VH } from './fps-render.js';

const OUT = hex('#1a0f14');

// --- level ---------------------------------------------------------------------------------------------------------
// 32 columns. # wall (wears the wallpaper of the room it borders) · W window · P poster · C cubicle partition
// D door · L locked door · X secret door · E elevator (exit) · @ start
// h Sixfinger · b Lorem Blob · c Chartlatan · K The Deck (boss) · + coffee · i ink · k keycard · 1 2 3 artifacts
// u self-inking upgrade · d desk · p plant · w water cooler · r copier · t conference table · l floor lamp
const ROWS = [
  '################################',
  '###W##W##W##W##W####W##W##W#####',
  '###p+...........ip#p.......+p###',
  '###..d..d..d......#....tt....###',
  '###.......c...l...#.l..tt..l.###',
  '###...............D....tt.K..E##',
  '###..d..d..d..c...#.c..tt....###',
  '###..h............#..........###',
  '###.2.......b.....#pi..3....p###',
  '###p.....i.......p##############',
  '##############PL################',
  '###############..###############',
  '###############..#ri........r.##',
  '##d..Cd..Cd...#..#....b.......##',
  '##..hC...C.h..#..D.......rr..k##',
  '##...C.i.C....#..#....b....b..##',
  '##............#..#r..i......+.##',
  '##......h.....D..P##############',
  '##..........i.#..###############',
  '##CCCCC..CCCC.#..#w......p######',
  '##d...C..C..d.P..#..tt....#+ui##',
  '##.1..C..C.+..#..D..tt..+.X...##',
  '##..h......h..#..#.....b..#i.+##',
  '###############..#p......p######',
  '###############D################',
  '###########p........p###########',
  '##########P..........###########',
  '###########....@.....P##########',
  '###########.d......d.###########',
  '#############WWWWWW#############',
];

const level = {
  rows: ROWS, startAngle: -Math.PI / 2,
  base: { floor: 'carpet', ceil: 'ceil', wall: 'wall', light: 120 },
  zones: [
    { name: 'lobby', x0: 11, y0: 25, x1: 20, y1: 28, floor: 'tile', wall: 'wall', light: 120, lamps: { tex: 'ceilLight', every: [3, 2], at: [1, 1], glow: 80, r: 2.6 } },
    { name: 'hall', x0: 15, y0: 11, x1: 16, y1: 23, floor: 'carpet', wall: 'wall', light: 82, lamps: { tex: 'ceilLight', every: [2, 4], at: [0, 1], glow: 90, r: 2.4 } },
    { name: 'cubes', x0: 2, y0: 13, x1: 13, y1: 22, floor: 'carpet', wall: 'wall', light: 78, lamps: { tex: 'ceilLight', every: [4, 4], at: [1, 3], glow: 95, r: 2.8 } },
    { name: 'print', x0: 18, y0: 12, x1: 29, y1: 16, floor: 'lino', wall: 'printw', light: 135, lamps: { tex: 'ceilLight', every: [3, 2], at: [1, 1], glow: 80, r: 2.4 } },
    { name: 'break', x0: 18, y0: 19, x1: 25, y1: 23, floor: 'lino', wall: 'wall', light: 96, lamps: { tex: 'ceilLight', every: [4, 3], at: [2, 2], glow: 100, r: 3 } },
    { name: 'closet', x0: 27, y0: 20, x1: 29, y1: 22, floor: 'wood', wall: 'conf', light: 70, lamps: { tex: 'ceilLight', every: [3, 3], at: [1, 1], glow: 110, r: 2.4 } },
    { name: 'studio', x0: 3, y0: 2, x1: 17, y1: 9, floor: 'wood', wall: ['studio', 'studioA', 'studio', 'studioB', 'studioC'], light: 62, lamps: { tex: 'ceilLight', every: [5, 4], at: [2, 2], glow: 90, r: 2.6 } },
    { name: 'conf', x0: 19, y0: 2, x1: 28, y1: 8, floor: 'rug', wall: 'conf', light: 74, lamps: { tex: 'ceilLight', every: [4, 3], at: [1, 3], glow: 70, r: 2.4 } },
  ],
  legend: {
    W: { wall: 'window' }, P: { wall: ['poster1', 'poster2', 'poster3'] }, C: { wall: ['cubicle', 'cubicle2'] },
    D: { door: 'normal', tex: 'door' }, L: { door: 'locked', tex: 'locked' }, X: { door: 'secret', tex: 'secretp' }, E: { exit: true, wall: 'exit', glow: 70 },
    '@': { start: true },
    h: { thing: 'sixfinger' }, b: { thing: 'blob' }, c: { thing: 'chart' }, K: { thing: 'deck' },
    '+': { thing: 'coffee' }, i: { thing: 'ink' }, k: { thing: 'key' }, u: { thing: 'upgrade' },
    1: { thing: 'artA', id: 0 }, 2: { thing: 'artB', id: 1 }, 3: { thing: 'artC', id: 2 },
    d: { thing: 'desk' }, p: { thing: 'plant' }, w: { thing: 'cooler' }, r: { thing: 'copier' }, t: { thing: 'table' }, l: { thing: 'lamp' },
  },
};

const enemyFrames = (n) => ({ walk: [n + 'A', n + 'B'], attack: n + 'Atk', hurt: n + 'Hurt', die: [n + 'Die1', n + 'Die2'], dead: n + 'Dead' });
const kinds = {
  sixfinger: { type: 'enemy', hp: 20, speed: 2.5, radius: 0.28, sight: 8, pain: 0.7, animRate: 9, melee: { range: 0.95, dmg: [5, 9], windup: 0.28, cool: 0.75 }, frames: enemyFrames('hand'), deathFx: 'verdict' },
  blob: { type: 'enemy', hp: 32, speed: 1.15, radius: 0.32, sight: 9, pain: 0.45, animRate: 4, ranged: { proj: 'glyph', min: 1, max: 9, keep: 4, windup: 0.5, cool: 1.7, dmg: [7, 11], speed: 4.6 }, frames: enemyFrames('blob'), deathFx: 'verdict' },
  chart: { type: 'enemy', hp: 58, speed: 1.6, radius: 0.32, sight: 10, pain: 0.3, animRate: 6, melee: { range: 1, dmg: [9, 14], windup: 0.4, cool: 1 }, ranged: { proj: 'pie', min: 2.2, max: 10, windup: 0.55, cool: 2.2, dmg: [10, 15], speed: 5.6 }, frames: enemyFrames('chart'), deathFx: 'verdict' },
  deck: { type: 'enemy', hp: 260, speed: 1.25, radius: 0.42, scale: 1.55, sight: 9, pain: 0.08, deaf: true, bright: true, animRate: 5, melee: { range: 1.25, dmg: [14, 20], windup: 0.5, cool: 1.1 }, ranged: { proj: 'pie', min: 1.6, max: 12, windup: 0.6, cool: 1.9, dmg: [9, 13], speed: 5.2, n: 3, spread: 0.24 }, frames: enemyFrames('deck'), deathFx: 'verdict' },
  glyph: { type: 'proj', frames: ['glyph0', 'glyph1'], scale: 0.32, lift: 0.34 },
  pie: { type: 'proj', frames: ['pie0', 'pie1'], scale: 0.34, lift: 0.33 },
  coffee: { type: 'pickup', give: 'health', amount: 25, frames: ['coffee0', 'coffee1'], scale: 0.5, animRate: 3 },
  ink: { type: 'pickup', give: 'ammo', amount: 20, frames: ['ink'], scale: 0.46 },
  key: { type: 'pickup', give: 'key', frames: ['key0', 'key1'], scale: 0.5, lift: 0.12, animRate: 3 },
  upgrade: { type: 'pickup', give: 'upgrade', frames: ['upg0', 'upg1'], scale: 0.56, lift: 0.08, animRate: 4 },
  artA: { type: 'pickup', give: 'artifact', frames: ['artA0', 'artA1'], scale: 0.6, lift: 0.08, animRate: 4, bright: true },
  artB: { type: 'pickup', give: 'artifact', frames: ['artB0', 'artB1'], scale: 0.6, lift: 0.08, animRate: 4, bright: true },
  artC: { type: 'pickup', give: 'artifact', frames: ['artC0', 'artC1'], scale: 0.6, lift: 0.08, animRate: 4, bright: true },
  desk: { type: 'decor', frames: ['desk0', 'desk1'], block: true, scale: 0.92, animRate: 1.3 },
  plant: { type: 'decor', frames: ['plant'], block: true, scale: 0.9 },
  cooler: { type: 'decor', frames: ['cooler'], block: true, scale: 0.9 },
  copier: { type: 'decor', frames: ['copier0', 'copier1'], block: true, scale: 0.9, animRate: 0.8 },
  table: { type: 'decor', frames: ['table'], block: true, scale: 1 },
  lamp: { type: 'decor', frames: ['lamp'], block: false, scale: 0.95, glow: 120, glowR: 3, bright: true },
  splat: { type: 'fx', frames: ['splat0', 'splat1', 'splat2'], life: 0.28, scale: 0.5, lift: 0.28, bright: true },
  puff: { type: 'fx', frames: ['puff0', 'puff1', 'puff2'], life: 0.3, scale: 0.5, lift: 0.28 },
  verdict: { type: 'fx', frames: ['kill0', 'kill0', 'kill1'], life: 0.8, scale: 0.6, lift: 0.5, rise: 0.5, bright: true },
};

const textures = ['wall', 'window', 'poster1', 'poster2', 'poster3', 'secretp', 'cubicle', 'cubicle2', 'studio', 'studioA', 'studioB', 'studioC', 'conf', 'printw',
  'door', 'locked', 'jamb', 'exit', 'carpet', 'tile', 'wood', 'lino', 'rug', 'ceil', 'ceilLight'];
const sprites = [];
for (const n of ['hand', 'blob', 'chart', 'deck']) sprites.push(n + 'A', n + 'B', n + 'Atk', n + 'Hurt', n + 'Die1', n + 'Die2', n + 'Dead');
sprites.push('glyph0', 'glyph1', 'pie0', 'pie1', 'coffee0', 'coffee1', 'ink', 'key0', 'key1', 'upg0', 'upg1', 'artA0', 'artA1', 'artB0', 'artB1', 'artC0', 'artC1',
  'desk0', 'desk1', 'plant', 'cooler', 'copier0', 'copier1', 'table', 'lamp', 'splat0', 'splat1', 'splat2', 'puff0', 'puff1', 'puff2', 'kill0', 'kill1');

// --- art -----------------------------------------------------------------------------------------------------------
const ell = (g, x, y, rx, ry, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
const box = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
const line = (g, pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };

function makeArt() {
  const T = {}, S = {};
  const tex = (name, draw, bits = 5) => { T[name] = art(64, 64, draw, { bits }); return T[name]; };
  const spr = (name, draw) => { S[name] = art(64, 64, draw, { bits: 5, outline: OUT }); return S[name]; };
  const r = rng(1995);

  // ---- walls ----
  const ao = (g, k = 0.34) => { let q = g.createLinearGradient(0, 0, 0, 14); q.addColorStop(0, `rgba(20,10,24,${k})`); q.addColorStop(1, 'rgba(20,10,24,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 14); q = g.createLinearGradient(0, 50, 0, 64); q.addColorStop(0, 'rgba(20,10,24,0)'); q.addColorStop(1, `rgba(20,10,24,${k})`); g.fillStyle = q; g.fillRect(0, 50, 64, 14); };
  const wallBase = (g, top = '#e2cc98', topD = '#cfb67c', rail = '#6b4526', wood = '#9a6a3c', woodD = '#7c5230') => {
    box(g, 0, 0, 64, 64, top);
    for (let x = 0; x < 64; x += 8) box(g, x, 0, 1, 40, topD);
    speckle(g, r, 0, 0, 64, 40, [topD, '#ecd9a8'], 120); for (let x = 4; x < 64; x += 8) for (let y = 9; y < 36; y += 6) { box(g, x, y + ((x >> 3) % 2) * 3, 1, 2, '#c2a66a'); }
    box(g, 0, 38, 64, 3, rail); box(g, 0, 38, 64, 1, '#8a5e36');
    box(g, 0, 41, 64, 18, wood); speckle(g, r, 0, 41, 64, 18, [woodD, '#a87646'], 70);
    for (let x = 0; x < 64; x += 32) { box(g, x + 3, 44, 26, 12, woodD); box(g, x + 4, 45, 24, 10, wood); box(g, x + 4, 45, 24, 1, '#b5824e'); }
    box(g, 0, 59, 64, 5, '#4a2f1c'); box(g, 0, 59, 64, 1, '#6b4526');
    box(g, 0, 0, 64, 4, rail); box(g, 0, 4, 64, 1, '#8a5e36'); box(g, 0, 5, 64, 1, topD);
    ao(g);
  };
  tex('wall', (g) => wallBase(g));
  tex('window', (g) => {
    wallBase(g);
    box(g, 6, 4, 52, 32, '#3c2616'); const sky = g.createLinearGradient(0, 6, 0, 34); sky.addColorStop(0, '#0d1030'); sky.addColorStop(1, '#3a2456'); g.fillStyle = sky; g.fillRect(8, 6, 48, 28);
    speckle(g, r, 8, 6, 48, 12, ['#fff6d0', '#9fb0ff'], 9);
    const b = [[8, 22, 9], [17, 16, 8], [25, 24, 7], [32, 13, 10], [42, 20, 6], [48, 17, 8]];
    for (const [x, y, w] of b) { box(g, x, y, w, 34 - y, '#151226'); for (let yy = y + 2; yy < 33; yy += 3) for (let xx = x + 1; xx < x + w - 1; xx += 2) if (r() < 0.45) box(g, xx, yy, 1, 1, r() < 0.8 ? '#ffd76a' : '#7fe0ff'); }
    box(g, 31, 6, 2, 28, '#3c2616'); box(g, 8, 19, 48, 1, '#3c2616'); box(g, 5, 35, 54, 3, '#8a5e36');
  });
  const poster = (name, bg, bgD, word, mark, tilt = 0) => tex(name, (g) => {
    wallBase(g);
    g.save(); g.translate(32, 20); g.rotate(tilt);
    box(g, -17, -17, 34, 35, '#2b1a10'); box(g, -15, -15, 30, 31, bg); box(g, -15, 6, 30, 10, bgD);
    canvasText(g, word, -Math.floor((word.length * 6 - 1) / 2), 8, '#ffffff');
    g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
    if (mark === 'check') { g.moveTo(-8, -5); g.lineTo(-3, 1); g.lineTo(8, -11); } else if (mark === 'x') { g.moveTo(-7, -11); g.lineTo(7, 2); g.moveTo(7, -11); g.lineTo(-7, 2); } else { g.arc(0, -5, 6, 0.6, 5.2); g.moveTo(5, -9); g.lineTo(9, -13); }
    g.stroke(); g.restore();
    if (tilt) { box(g, 0, 0, 1, 64, '#b7a27a'); box(g, 63, 0, 1, 64, '#b7a27a'); box(g, 46, 4, 2, 2, '#55402a'); }
  });
  poster('poster1', '#2f8f4a', '#1e6a34', 'SHIP', 'check'); poster('poster2', '#d08a1e', '#a56a10', 'FIX', 'wrench'); poster('poster3', '#c23a2e', '#8f241c', 'KILL', 'x');
  poster('secretp', '#c23a2e', '#8f241c', 'KILL', 'x', 0.17);
  const cubicle = (name, notes) => tex(name, (g) => {
    box(g, 0, 0, 64, 64, '#74839a'); speckle(g, r, 0, 0, 64, 64, ['#687890', '#8291a8', '#6f7f96'], 700);
    for (let y = 6; y < 58; y += 4) for (let x = (y % 8 ? 2 : 0); x < 64; x += 4) box(g, x, y, 1, 1, '#5f6e86');
    box(g, 0, 0, 64, 5, '#c9ccd2'); box(g, 0, 4, 64, 1, '#868b96'); box(g, 0, 58, 64, 6, '#3d4350'); box(g, 0, 58, 64, 1, '#9aa0ac');
    box(g, 0, 0, 2, 64, '#aeb2ba'); box(g, 62, 0, 2, 64, '#868b96');
    if (notes) { box(g, 10, 14, 13, 13, '#ffe46a'); box(g, 10, 25, 13, 2, '#e0c13c'); box(g, 12, 17, 8, 1, '#8a7420'); box(g, 12, 20, 6, 1, '#8a7420'); box(g, 15, 13, 2, 2, '#d23a3a');
      box(g, 34, 22, 18, 22, '#f6f2e6'); for (let y = 26; y < 42; y += 3) box(g, 37, y, 10 + ((y * 7) % 4), 1, '#8d8a80'); box(g, 42, 21, 2, 2, '#3a6bd2'); box(g, 26, 38, 6, 6, '#ff9ad0'); }
    else { box(g, 22, 18, 20, 14, '#f6f2e6'); box(g, 24, 21, 16, 1, '#c23a2e'); box(g, 24, 24, 12, 1, '#8d8a80'); box(g, 24, 27, 14, 1, '#8d8a80'); box(g, 31, 17, 2, 2, '#2f8f4a'); }
  });
  cubicle('cubicle', true); cubicle('cubicle2', false);
  const studio = (name, pic) => tex(name, (g) => {
    wallBase(g, '#2f5d62', '#28525a', '#1f2f33', '#3d3a4a', '#322f3e');
    if (!pic) return;
    box(g, 14, 5, 36, 29, '#d9b45a'); box(g, 16, 7, 32, 25, '#f3ead6');
    if (pic === 'hand') { const sk = g.createLinearGradient(16, 7, 48, 32); sk.addColorStop(0, '#ff9ad0'); sk.addColorStop(1, '#7fe0ff'); g.fillStyle = sk; g.fillRect(16, 7, 32, 25); ell(g, 32, 25, 8, 6, '#f2a58e'); for (let i = 0; i < 6; i++) line(g, [25 + i * 2.8, 22, 22 + i * 4, 11 + Math.abs(i - 2.5) * 1.5], 2.4, '#f2a58e'); }
    else if (pic === 'text') { box(g, 16, 7, 32, 25, '#fbf7ea'); canvasText(g, 'LOERM', 18, 10, '#6a3fd0'); canvasText(g, 'ISPVM', 18, 20, '#c23a2e'); box(g, 18, 29, 22, 1, '#8d8a80'); }
    else { box(g, 16, 7, 32, 25, '#ffffff'); box(g, 19, 9, 1, 20, '#333'); box(g, 19, 28, 26, 1, '#333'); box(g, 22, 12, 4, 16, '#ff3fa4'); box(g, 28, 22, 4, 6, '#28d7e6'); box(g, 34, 17, 4, 11, '#ffd23c'); box(g, 40, 25, 4, 3, '#7be03c'); line(g, [22, 26, 30, 20, 36, 22, 44, 10], 1.5, '#c23a2e'); }
  });
  studio('studio', null); studio('studioA', 'hand'); studio('studioB', 'text'); studio('studioC', 'chart');
  tex('conf', (g) => {
    box(g, 0, 0, 64, 64, '#7a4a2a');
    for (let x = 0; x < 64; x += 16) { box(g, x, 0, 15, 64, '#8a5632'); box(g, x, 0, 2, 64, '#9c6740'); box(g, x + 15, 0, 1, 64, '#4a2a16'); for (let k = 0; k < 9; k++) { const y = (r() * 60) | 0; box(g, x + 3 + ((r() * 9) | 0), y, 1, 3 + ((r() * 8) | 0), '#74431f'); } }
    box(g, 0, 0, 64, 4, '#5a341c'); box(g, 0, 4, 64, 1, '#a8744a'); box(g, 0, 58, 64, 6, '#3c2212'); box(g, 0, 58, 64, 1, '#a8744a'); box(g, 0, 30, 64, 2, '#5a341c');
  });
  tex('printw', (g) => {
    box(g, 0, 0, 64, 64, '#dfe6e4');
    for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 16) { box(g, x, y, 16, 16, (x + y) % 32 ? '#d6dedc' : '#e6ecea'); box(g, x, y, 16, 1, '#b4bfbd'); box(g, x, y, 1, 16, '#b4bfbd'); }
    box(g, 0, 20, 64, 3, '#7b8886'); box(g, 0, 23, 64, 1, '#535e5c');
    for (let x = 3; x < 60; x += 15) { const n = 2 + ((r() * 3) | 0); for (let k = 0; k < n; k++) { box(g, x, 16 - k * 4, 12, 4, '#fbfbf6'); box(g, x, 19 - k * 4, 12, 1, '#b9b9ae'); box(g, x + 1, 17 - k * 4, 4, 1, ['#c23a2e', '#2f6fd0', '#2f8f4a'][k % 3]); } }
    box(g, 0, 58, 64, 6, '#5d6a68');
  });
  tex('door', (g) => {
    box(g, 0, 0, 64, 64, '#6b4526'); box(g, 3, 3, 58, 61, '#a9743f'); speckle(g, r, 3, 3, 58, 61, ['#9c6a38', '#b57f48'], 160);
    for (const [x, y, w, h] of [[8, 8, 48, 22], [8, 36, 22, 24], [34, 36, 22, 24]]) { box(g, x, y, w, h, '#8a5c30'); box(g, x + 1, y + 1, w - 2, h - 2, '#b07a44'); box(g, x + 1, y + h - 2, w - 2, 1, '#7c5028'); }
    box(g, 14, 12, 36, 14, '#20304a'); for (let y = 13; y < 26; y += 2) box(g, 14, y, 36, 1, '#c8d3e0'); box(g, 13, 11, 38, 1, '#5a3a22');
    box(g, 6, 33, 5, 3, '#e6c85a'); ell(g, 9, 37, 3, 3, '#f3da7a'); ell(g, 8, 36, 1, 1, '#fff6c8');
  });
  tex('locked', (g) => {
    box(g, 0, 0, 64, 64, '#3a1512'); box(g, 3, 3, 58, 61, '#b13327'); speckle(g, r, 3, 3, 58, 61, ['#a02a20', '#c0402f'], 150);
    for (let x = -8; x < 64; x += 12) poly(g, [x, 3, x + 6, 3, x + 12, 11, x + 6, 11], '#f2c230'); box(g, 3, 3, 58, 1, '#3a1512'); box(g, 3, 11, 58, 1, '#3a1512');
    box(g, 10, 16, 44, 15, '#f3ead6'); canvasText(g, 'ART', 23, 17, '#3a1512'); canvasText(g, 'DEPT.', 18, 24, '#3a1512');
    box(g, 44, 36, 13, 20, '#23262e'); box(g, 46, 38, 9, 6, '#0c1410'); box(g, 47, 39, 3, 2, '#ff3b30'); box(g, 46, 47, 9, 2, '#565c68'); box(g, 46, 51, 9, 2, '#565c68');
    for (const y of [16, 60]) for (const x of [6, 57]) ell(g, x, y, 1.5, 1.5, '#e8b0a8');
    box(g, 8, 36, 30, 22, '#9c2a20'); box(g, 9, 37, 28, 20, '#b93a2c');
  });
  tex('jamb', (g) => { box(g, 0, 0, 64, 64, '#5a3a22'); for (let x = 0; x < 64; x += 16) { box(g, x, 0, 2, 64, '#74502e'); box(g, x + 14, 0, 2, 64, '#3c2616'); } box(g, 28, 10, 8, 10, '#c9ccd2'); box(g, 28, 44, 8, 10, '#c9ccd2'); box(g, 30, 12, 4, 6, '#868b96'); box(g, 30, 46, 4, 6, '#868b96'); });
  const exit = (on) => art(64, 64, (g) => {
    box(g, 0, 0, 64, 64, '#8d939c'); speckle(g, r, 0, 0, 64, 64, ['#858b95', '#979da6'], 260);
    box(g, 0, 0, 64, 16, '#3a3f48'); box(g, 6, 3, 52, 10, '#0d1410'); canvasText(g, 'SHIP IT', 12, 5, on ? '#5dff7a' : '#1f7a34'); if (on) box(g, 6, 13, 52, 1, '#2f8f4a');
    box(g, 4, 18, 26, 46, '#aab0b8'); box(g, 34, 18, 26, 46, '#aab0b8'); box(g, 4, 18, 26, 1, '#d6dae0'); box(g, 34, 18, 26, 1, '#d6dae0');
    for (let y = 22; y < 64; y += 5) { box(g, 6, y, 22, 1, '#9da3ac'); box(g, 36, y, 22, 1, '#9da3ac'); }
    box(g, 30, 18, 4, 46, '#30343c'); box(g, 31, 18, 1, 46, '#565c68');
    box(g, 28, 34, 8, 12, '#23262e'); poly(g, [32, 36, 35, 40, 29, 40], on ? '#5dff7a' : '#2f8f4a'); box(g, 30, 42, 4, 2, '#ffd23c');
  }, { bits: 5 });
  T.exit = [exit(true), exit(false)]; T.exit.fps = 2;
  // ---- floors and ceilings ----
  tex('carpet', (g) => { box(g, 0, 0, 64, 64, '#3f5f66'); speckle(g, r, 0, 0, 64, 64, ['#36545b', '#486a71', '#3a5a61', '#527a80'], 1500); for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 16) { box(g, x + 7, y + 7, 2, 2, '#2c474d'); } });
  tex('rug', (g) => { box(g, 0, 0, 64, 64, '#7a2a30'); speckle(g, r, 0, 0, 64, 64, ['#6c2228', '#883238', '#74262c'], 1400); for (let i = 0; i < 64; i += 32) { g.strokeStyle = '#c9a24a'; g.lineWidth = 1; g.strokeRect(i + 4.5, 4.5, 23, 23); g.strokeRect(i + 4.5, 36.5, 23, 23); box(g, i + 15, 15, 2, 2, '#c9a24a'); box(g, i + 15, 47, 2, 2, '#c9a24a'); } });
  tex('tile', (g) => { for (let y = 0; y < 64; y += 32) for (let x = 0; x < 64; x += 32) { const a = (x + y) % 64 === 0; box(g, x, y, 32, 32, a ? '#d9c9a4' : '#b79a6a'); speckle(g, r, x, y, 32, 32, a ? ['#cfbe98', '#e3d4b2'] : ['#ab8e60', '#c2a676'], 90); box(g, x, y, 32, 1, '#7e6a48'); box(g, x, y, 1, 32, '#7e6a48'); } });
  tex('wood', (g) => { for (let y = 0; y < 64; y += 8) { const c = ['#8a5c34', '#96663c', '#7e5430', '#906238'][(y / 8) % 4]; box(g, 0, y, 64, 8, c); box(g, 0, y, 64, 1, '#5c3c20'); box(g, ((y * 5) % 48) + 6, y, 1, 8, '#5c3c20'); for (let k = 0; k < 6; k++) box(g, (r() * 60) | 0, y + 2 + ((r() * 5) | 0), 3 + ((r() * 6) | 0), 1, '#a37446'); } });
  tex('lino', (g) => { for (let y = 0; y < 64; y += 16) for (let x = 0; x < 64; x += 16) { box(g, x, y, 16, 16, (x + y) % 32 ? '#aebcae' : '#c2cec0'); box(g, x, y, 16, 1, '#8c9a8c'); box(g, x, y, 1, 16, '#8c9a8c'); } speckle(g, r, 0, 0, 64, 64, ['#9fae9f', '#d0dacf'], 220); });
  const ceil = (name, lit) => tex(name, (g) => {
    box(g, 0, 0, 64, 64, '#cfc9ba'); speckle(g, r, 0, 0, 64, 64, ['#bdb7a8', '#dad5c7', '#aaa494'], 420);
    for (let i = 0; i < 64; i += 32) { box(g, i, 0, 1, 64, '#8e897c'); box(g, 0, i, 64, 1, '#8e897c'); }
    if (lit) { box(g, 6, 14, 52, 36, '#8e897c'); box(g, 8, 16, 48, 32, '#fffbe6'); for (let x = 8; x < 56; x += 8) box(g, x, 16, 1, 32, '#e8e0b8'); box(g, 8, 31, 48, 2, '#d2cba6'); }
  });
  ceil('ceil', false); ceil('ceilLight', true);

  // ---- enemies ----
  const SK = '#f2a58e', SKD = '#c86f5c', SKH = '#ffd0bc';
  const hand = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') {
      ell(g, 32, 58, pose === 'dead' ? 24 : 20, pose === 'dead' ? 5 : 8, SKD); ell(g, 30, 56, pose === 'dead' ? 18 : 15, pose === 'dead' ? 3 : 6, SK);
      for (const [x, y] of [[10, 54], [20, 50], [44, 51], [54, 55]]) line(g, [x, 58, x + (x < 32 ? -3 : 3), y], 4, SK);
      line(g, [27, 54, 33, 58], 1.5, '#5a1a1a'); line(g, [33, 54, 27, 58], 1.5, '#5a1a1a'); return;
    }
    const up = pose === 'atk', sq = pose === 'hurt' ? 3 : pose === 'die1' ? 12 : 0, cy = (up ? 34 : 30) + sq;
    const xs = [-23, -14, -5, 5, 14, 23];
    xs.forEach((ox, i) => {
      const lift = (pose === 'a' && i % 2 === 0) || (pose === 'b' && i % 2 === 1) ? 4 : 0;
      if (up) { line(g, [32 + ox * 0.5, cy - 6, 32 + ox * 0.95, cy - 18, 32 + ox * 1.15, 6 + Math.abs(ox) * 0.25], 5, SK); ell(g, 32 + ox * 1.15, 6 + Math.abs(ox) * 0.25, 2, 2.5, '#fff0e6'); }
      else { const kx = 32 + ox * 1.05, ky = 45 + sq * 0.6 - lift; line(g, [32 + ox * 0.55, cy + 6, kx, ky, 32 + ox * 1.18, 61 - lift], 5, i % 2 ? SK : '#eb9a84'); ell(g, kx, ky, 2.6, 2.2, SKD); ell(g, 32 + ox * 1.18, 61 - lift, 2.2, 1.6, '#fff0e6'); }
    });
    if (up) { line(g, [22, 62, 26, cy + 8], 7, SK); line(g, [42, 62, 38, cy + 8], 7, SK); }
    line(g, [43, cy - 8, 50, cy - 16, 53, cy - 12], 5, SK); // the stray thumb
    ell(g, 32, cy, 16, 13 - sq * 0.25, SKD); ell(g, 31, cy - 1.5, 15, 11.5 - sq * 0.25, SK); ell(g, 25, cy - 6, 6, 3, SKH);
    if (pose === 'hurt' || pose === 'die1') { line(g, [24, cy - 1, 40, cy + 1], 2, '#5a1a1a'); line(g, [26, cy + 4, 38, cy + 5], 1, SKD); }
    else { ell(g, 32, cy, 9, up ? 8 : 6.5, '#fffdf2'); ell(g, 32, cy, up ? 5 : 4.2, up ? 5 : 4.2, up ? '#ff5a3c' : '#b6ee3a'); ell(g, 32, cy, 1.4, up ? 4 : 3.6, '#12060a'); ell(g, 30, cy - 2, 1, 1, '#ffffff'); line(g, [22, cy - 8, 32, cy - 6, 42, cy - 9], 2, '#8f3d30'); }
  });
  hand('handA', 'a'); hand('handB', 'b'); hand('handAtk', 'atk'); hand('handHurt', 'hurt'); hand('handDie1', 'die1'); hand('handDie2', 'die2'); hand('handDead', 'dead');

  const BL = '#6a3fd0', BLD = '#3b1f8c', BLH = '#a88bff';
  const blob = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') {
      const fl = pose === 'dead'; ell(g, 32, 58, fl ? 26 : 22, fl ? 5 : 9, BLD); ell(g, 31, 57, fl ? 22 : 18, fl ? 3.5 : 7, BL);
      canvasText(g, fl ? 'L' : 'LO', 12, fl ? 53 : 49, BLH); canvasText(g, 'RE', 26, fl ? 54 : 51, '#ffffff'); canvasText(g, 'M', 46, fl ? 53 : 50, BLH); return;
    }
    const lean = pose === 'a' ? -2.5 : pose === 'b' ? 2.5 : 0, sq = pose === 'hurt' ? 7 : pose === 'die1' ? 20 : 0, top = 10 + sq;
    const body = (dx, col, inset) => { g.fillStyle = col; g.beginPath(); g.moveTo(7 + inset, 62); g.bezierCurveTo(4 + inset, 40, 18 + lean + dx, top + inset, 32 + lean + dx, top + inset); g.bezierCurveTo(46 + lean + dx, top + inset, 60 - inset, 40, 57 - inset, 62); g.closePath(); g.fill(); };
    body(0, BLD, 0); body(-1, BL, 2.5);
    ell(g, 23 + lean, top + 14, 6, 9, BLH); ell(g, 24 + lean, top + 15, 5, 8, BL);
    for (const [x, y, hh] of [[9, 50, 9], [18, 55, 6], [47, 54, 7], [54, 48, 10]]) { ell(g, x, y, 2.5, hh, BL); }
    canvasText(g, 'L', 13, 46, BLH); canvasText(g, 'O', 44, 40, BLH); canvasText(g, 'M', 46, 52, '#d9ccff'); canvasText(g, 'E', 21, 53, '#d9ccff'); canvasText(g, '?', 34 + lean, top + 4, BLH);
    const ey = top + 17;
    if (pose === 'hurt' || pose === 'die1') { for (const x of [25, 39]) { line(g, [x - 3, ey - 3, x + 3, ey + 3], 1.6, '#fff'); line(g, [x + 3, ey - 3, x - 3, ey + 3], 1.6, '#fff'); } }
    else { ell(g, 25 + lean, ey, 5, 6, '#fffdf2'); ell(g, 40 + lean, ey + 1, 4, 4.5, '#fffdf2'); ell(g, 26 + lean, ey + 1, 2, 2.6, '#12060a'); ell(g, 40 + lean, ey + 2, 1.7, 2, '#12060a'); }
    if (pose === 'atk') { ell(g, 32, ey + 16, 10, 9, '#1a0a30'); ell(g, 32, ey + 17, 6, 5, '#ff5ad0'); canvasText(g, '#', 30, ey + 13, '#ffffff'); }
    else { box(g, 22, ey + 11, 21, 4, '#1a0a30'); for (let x = 23; x < 42; x += 4) box(g, x, ey + 11, 2, 2 + ((x >> 2) % 2), '#ffffff'); }
  });
  blob('blobA', 'a'); blob('blobB', 'b'); blob('blobAtk', 'atk'); blob('blobHurt', 'hurt'); blob('blobDie1', 'die1'); blob('blobDie2', 'die2'); blob('blobDead', 'dead');

  const BAR = ['#ff3fa4', '#28d7e6', '#ffd23c', '#7be03c'];
  const chart = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') {
      const fl = pose === 'dead'; g.save(); g.translate(32, fl ? 57 : 50); g.rotate(fl ? 0 : 0.5); box(g, -22, -4, 44, fl ? 7 : 12, '#f6f4ee'); box(g, -22, -4, 44, 1, '#2a2430'); g.restore();
      BAR.forEach((c, i) => { g.save(); g.translate(10 + i * 14, fl ? 59 : 52); g.rotate(i * 1.1 + 0.4); box(g, -2, -7, 5, 13, c); g.restore(); });
      line(g, [20, 60, 28, 61], 3, '#17131c'); return;
    }
    const step = pose === 'a' ? 1 : pose === 'b' ? -1 : 0, tilt = pose === 'hurt' ? -0.22 : pose === 'die1' ? 0.5 : 0, drop = pose === 'die1' ? 10 : 0;
    line(g, [25, 44, 23 - step * 4, 54, 22 - step * 5, 60], 3, '#17131c'); line(g, [39, 44, 41 + step * 4, 54, 42 + step * 5, 60], 3, '#17131c');
    ell(g, 20 - step * 5, 61, 5, 2.4, '#6b3a1e'); ell(g, 44 + step * 5, 61, 5, 2.4, '#6b3a1e');
    if (pose === 'atk') { line(g, [50, 22, 57, 12, 55, 5], 3, '#17131c'); poly(g, [55, 6, 63, 0, 62, 11], '#ffd23c'); line(g, [63, 0, 62, 11], 2, '#c23a2e'); }
    else line(g, [50, 24, 58, 32 + step * 2, 59, 38], 3, '#17131c');
    line(g, [14, 24, 6, 32 - step * 2, 5, 38], 3, '#17131c'); ell(g, 5, 39, 2.6, 2.6, '#f6f4ee'); if (pose !== 'atk') ell(g, 59, 39, 2.6, 2.6, '#f6f4ee');
    g.save(); g.translate(32, 26 + drop); g.rotate(tilt);
    box(g, -20, -20, 40, 38, '#2a2430'); box(g, -18, -18, 36, 34, '#f6f4ee'); box(g, -18, 10, 36, 6, '#e2ded2');
    box(g, -15, -6, 1, 16, '#2a2430'); box(g, -15, 9, 30, 1, '#2a2430');
    const hs = pose === 'hurt' ? [4, 13, 3, 11] : [14, 3, 9, 5];
    hs.forEach((hh, i) => { box(g, -12 + i * 7, 9 - hh, 5, hh, BAR[i]); box(g, -12 + i * 7, 9 - hh, 1, hh, '#ffffff'); box(g, -12 + i * 7, 12, [2, 5, 3, 5][i], 2, '#8d8a80'); });
    line(g, [-13, 6, -5, -1, 3, 3, 13, -5], 1.6, '#c23a2e'); poly(g, [13, -8, 15, -3, 10, -4], '#c23a2e');
    if (pose === 'hurt' || pose === 'die1') { for (const x of [-8, 7]) { line(g, [x - 3, -15, x + 3, -10], 1.6, '#2a2430'); line(g, [x + 3, -15, x - 3, -10], 1.6, '#2a2430'); } }
    else { ell(g, -8, -12, 4, 3.4, '#ffffff'); ell(g, 7, -12, 4, 3.4, '#ffffff'); ell(g, -7, -11.5, 1.6, 1.8, '#c23a2e'); ell(g, 6, -11.5, 1.6, 1.8, '#c23a2e'); line(g, [-13, -17, -4, -14.5], 2, '#2a2430'); line(g, [12, -17, 3, -14.5], 2, '#2a2430'); }
    g.restore();
  });
  chart('chartA', 'a'); chart('chartB', 'b'); chart('chartAtk', 'atk'); chart('chartHurt', 'hurt'); chart('chartDie1', 'die1'); chart('chartDie2', 'die2'); chart('chartDead', 'dead');
  // The Deck (boss): a 90-slide strategy deck on a projector tripod. Gradient nobody asked for, a quarter that does
  // not exist, bullet points numbered 1, 3, 2, and a laser pointer.
  const deck = (name, pose) => spr(name, (g) => {
    const slide = (x, y, w, h, a, head) => { g.save(); g.translate(x, y); g.rotate(a); box(g, -w / 2, -h / 2, w, h, '#2a1a34'); box(g, -w / 2 + 1, -h / 2 + 1, w - 2, h - 2, '#f3ead6'); box(g, -w / 2 + 1, -h / 2 + 1, w - 2, 4, head); for (let k = 0; k < 3; k++) box(g, -w / 2 + 4, -h / 2 + 8 + k * 4, w - 10 - k * 5, 1, '#8d8a80'); g.restore(); };
    if (pose === 'dead' || pose === 'die2') {
      const fl = pose === 'dead';
      ell(g, 32, 60, 28, 3.5, '#00000055');
      [[14, 56, -0.5, '#ff3fa4'], [30, 58, 0.12, '#28d7e6'], [46, 55, 0.6, '#ffd23c'], [24, fl ? 52 : 44, 0.3, '#7be03c'], [40, fl ? 51 : 40, -0.25, '#ff8a3c']].forEach(([x, y, a, c]) => slide(x, y, 20, 13, a, c));
      line(g, [6, 62, 22, 58], 2.5, '#17131c'); line(g, [58, 62, 44, 59], 2.5, '#17131c');
      if (!fl) { for (const [x, y] of [[20, 26], [44, 22], [32, 14]]) { g.save(); g.translate(x, y); g.rotate(x * 0.3); box(g, -5, -3.5, 10, 7, '#f3ead6'); box(g, -5, -3.5, 10, 2, '#ff3fa4'); g.restore(); } }
      return;
    }
    const step = pose === 'a' ? 1 : pose === 'b' ? -1 : 0, hurt = pose === 'hurt' || pose === 'die1', atk = pose === 'atk';
    const drop = pose === 'die1' ? 9 : 0, tilt = pose === 'hurt' ? -0.12 : pose === 'die1' ? 0.3 : 0;
    ell(g, 32, 62, 22, 2.6, '#00000055');
    // tripod
    line(g, [32, 44, 32, 61], 3, '#17131c'); line(g, [30, 44, 17 - step * 3, 61], 3, '#17131c'); line(g, [34, 44, 47 + step * 3, 61], 3, '#17131c');
    ell(g, 17 - step * 3, 62, 3.4, 1.6, '#3a3f48'); ell(g, 47 + step * 3, 62, 3.4, 1.6, '#3a3f48'); ell(g, 32, 62, 3, 1.6, '#3a3f48'); box(g, 28, 42, 8, 4, '#3a3f48');
    // arms: clicker on the left, laser pointer on the right
    line(g, [9, 26 + drop, 3, 34 + drop - step * 2, 4, 40 + drop], 2.6, '#17131c'); box(g, 1, 39 + drop, 6, 4, '#565c68'); box(g, 3, 40 + drop, 2, 1, '#ff3b30');
    if (atk) { line(g, [55, 22, 61, 14, 58, 7], 2.6, '#17131c'); box(g, 55, 3, 5, 6, '#23262e'); line(g, [57, 3, 40, 0], 1.4, '#ff3b30'); ell(g, 57, 3, 2.4, 2.4, '#ff8a7a'); }
    else { line(g, [55, 26 + drop, 61, 33 + drop + step * 2, 60, 39 + drop], 2.6, '#17131c'); box(g, 58, 38 + drop, 4, 7, '#23262e'); ell(g, 60, 38 + drop, 1.2, 1.2, '#ff3b30'); }
    g.save(); g.translate(32, 23 + drop); g.rotate(tilt);
    // the rest of the deck, fanned out behind the title slide
    for (const [dx, dy, a, c] of [[-7, -3, -0.16, '#28d7e6'], [7, -3, 0.16, '#ffd23c'], [-4 + step, -5, -0.07, '#7be03c'], [4 - step, -5, 0.07, '#ff8a3c']]) { g.save(); g.translate(dx, dy); g.rotate(a); box(g, -23, -19, 46, 36, '#2a1a34'); box(g, -22, -18, 44, 34, '#e2ded2'); box(g, -22, -18, 44, 4, c); g.restore(); }
    // title slide
    box(g, -24, -19, 48, 38, '#1a0f14'); const q = g.createLinearGradient(-22, -17, 22, 17); q.addColorStop(0, '#7a2ad0'); q.addColorStop(0.55, '#e0368a'); q.addColorStop(1, '#ff9a2e'); g.fillStyle = q; g.fillRect(-22, -17, 44, 34);
    box(g, -22, -17, 44, 2, '#ffffff66'); box(g, -22, 13, 44, 4, '#1a0f1466');
    canvasText(g, 'Q5', -20, -15, '#ffffff', 1); canvasText(g, '+900%', -8, -15, '#fff2a8', 1);
    // eyes and brows
    if (hurt) { for (const x of [-10, 10]) { line(g, [x - 4, -6, x + 4, 0], 2, '#ffffff'); line(g, [x + 4, -6, x - 4, 0], 2, '#ffffff'); } }
    else { ell(g, -10, -3, 6, atk ? 5.5 : 4.6, '#ffffff'); ell(g, 10, -3, 6, atk ? 5.5 : 4.6, '#ffffff'); ell(g, -9, -2.4, 2.4, 2.8, atk ? '#ff3b30' : '#1a0f14'); ell(g, 9, -2.4, 2.4, 2.8, atk ? '#ff3b30' : '#1a0f14'); ell(g, -9.8, -3.6, 0.9, 0.9, '#ffffff'); ell(g, 8.2, -3.6, 0.9, 0.9, '#ffffff'); line(g, [-18, -10, -5, -6.5], 2.6, '#1a0f14'); line(g, [18, -10, 5, -6.5], 2.6, '#1a0f14'); }
    // mouth: a bar chart for teeth
    if (atk) { box(g, -13, 4, 26, 11, '#1a0f14'); for (let k = 0; k < 6; k++) { box(g, -12 + k * 4, 4, 3, 2 + (k % 3), '#ffffff'); box(g, -12 + k * 4, 15 - (2 + ((k + 1) % 3)), 3, 2 + ((k + 1) % 3), '#ffffff'); } }
    else { box(g, -12, 6, 24, hurt ? 3 : 6, '#1a0f14'); if (!hurt) for (let k = 0; k < 6; k++) box(g, -11 + k * 4, 6, 3, 1 + ((k * 2 + (step > 0 ? 1 : 0)) % 3), '#ffffff'); }
    if (hurt) { line(g, [-20, -12, -6, 2, -12, 6, 2, 16], 1.4, '#1a0f14'); line(g, [22, -8, 12, 0, 16, 6], 1.4, '#1a0f14'); }
    g.restore();
  });
  deck('deckA', 'a'); deck('deckB', 'b'); deck('deckAtk', 'atk'); deck('deckHurt', 'hurt'); deck('deckDie1', 'die1'); deck('deckDie2', 'die2'); deck('deckDead', 'dead');

  // ---- projectiles ----
  for (const i of [0, 1]) spr('glyph' + i, (g) => { ell(g, 32, 32, 22, 20, BLD); ell(g, 30, 30, 18, 16, i ? '#ff5ad0' : BL); ell(g, 24, 24, 5, 4, BLH); canvasText(g, i ? '&' : '#', 22, 20, '#ffffff', 3); });
  for (const i of [0, 1]) spr('pie' + i, (g) => { g.save(); g.translate(32, 32); g.rotate(i * 1.6 + 0.3); g.fillStyle = '#c23a2e'; g.beginPath(); g.moveTo(-18, 14); g.arc(-18, 14, 44, -1.25, -0.3); g.closePath(); g.fill(); g.fillStyle = '#ffd23c'; g.beginPath(); g.moveTo(-16, 12); g.arc(-16, 12, 37, -1.2, -0.36); g.closePath(); g.fill(); canvasText(g, '%', -2, -12, '#7a2a10', 2); g.restore(); });

  // ---- pickups ----
  for (const i of [0, 1]) spr('coffee' + i, (g) => {
    ell(g, 30, 60, 22, 4, '#00000055'); box(g, 12, 26, 34, 32, '#f6f2e6'); box(g, 12, 26, 6, 32, '#ffffff'); box(g, 40, 26, 6, 32, '#cfc9b8'); ell(g, 29, 26, 17, 5, '#fffdf4'); ell(g, 29, 26, 14, 3.4, '#5a341c'); ell(g, 26, 25.5, 6, 1.4, '#8a5c34');
    g.strokeStyle = '#e8e2d0'; g.lineWidth = 5; g.beginPath(); g.arc(47, 41, 9, -1.3, 1.3); g.stroke();
    box(g, 20, 36, 18, 14, '#c23a2e'); canvasText(g, 'QA', 23, 40, '#ffffff');
    for (const x of [22, 30, 37]) line(g, [x, 20, x + (i ? 3 : -3), 13, x, 6], 2, '#ffffffcc');
  });
  spr('ink', (g) => { ell(g, 32, 60, 24, 4, '#00000055'); box(g, 8, 40, 48, 18, '#23262e'); box(g, 8, 40, 48, 3, '#565c68'); box(g, 12, 44, 40, 10, '#c23a2e'); box(g, 12, 44, 40, 2, '#ff6a5a'); poly(g, [8, 40, 14, 18, 62, 18, 56, 40], '#3a3f48'); poly(g, [13, 37, 18, 21, 58, 21, 53, 37], '#565c68'); canvasText(g, 'INK', 26, 26, '#ffd23c'); });
  for (const i of [0, 1]) spr('key' + i, (g) => { g.save(); g.translate(32, 36); g.rotate(i ? 0.12 : -0.12); box(g, -20, -13, 40, 26, '#2f6fd0'); box(g, -20, -13, 40, 7, '#f6f4ee'); box(g, -20, 6, 40, 3, '#17131c'); box(g, -15, -3, 10, 7, '#ffd23c'); canvasText(g, 'AD', 2, -3, '#ffffff'); box(g, -3, -19, 6, 7, '#c9ccd2'); g.restore(); line(g, [32, 16, 26, 4], 2, '#c23a2e'); line(g, [32, 16, 39, 4], 2, '#c23a2e'); if (i) { box(g, 50, 16, 2, 8, '#ffffff'); box(g, 47, 19, 8, 2, '#ffffff'); } });
  for (const i of [0, 1]) spr('upg' + i, (g) => { ell(g, 32, 60, 22, 4, '#00000055'); box(g, 16, 44, 32, 14, '#17131c'); box(g, 16, 54, 32, 4, '#c23a2e'); box(g, 20, 22, 24, 22, '#c9ccd2'); box(g, 20, 22, 5, 22, '#f2f4f6'); box(g, 39, 22, 5, 22, '#868b96'); box(g, 24, 28, 16, 8, '#17131c'); canvasText(g, 'OK', 27, 29, '#5dff7a'); box(g, 26, 8, 12, 14, '#23262e'); ell(g, 32, 8, 10, 5, '#3a3f48'); if (i) { box(g, 8, 12, 2, 10, '#fff6c8'); box(g, 4, 16, 10, 2, '#fff6c8'); box(g, 54, 30, 2, 8, '#fff6c8'); box(g, 51, 33, 8, 2, '#fff6c8'); } });
  const trophy = (name, emblem, i) => spr(name + i, (g) => {
    ell(g, 32, 60, 20, 4, '#00000055'); box(g, 20, 52, 24, 7, '#5a341c'); box(g, 20, 52, 24, 2, '#8a5c34'); box(g, 28, 44, 8, 8, '#d9a82e');
    ell(g, 32, 28, 19, 19, '#a8760c'); ell(g, 32, 27, 17, 17, '#f2c230'); ell(g, 27, 21, 8, 6, '#fff2a8'); ell(g, 32, 27, 13, 13, '#e8b830');
    emblem(g);
    if (i) { box(g, 9, 8, 2, 10, '#ffffff'); box(g, 5, 12, 10, 2, '#ffffff'); box(g, 53, 38, 2, 8, '#ffffff'); box(g, 50, 41, 8, 2, '#ffffff'); } else { box(g, 52, 8, 2, 8, '#ffffff'); box(g, 49, 11, 8, 2, '#ffffff'); }
  });
  for (const i of [0, 1]) {
    trophy('artA', (g) => { box(g, 22, 19, 20, 12, '#7a2a30'); poly(g, [26, 31, 26, 36, 31, 31], '#7a2a30'); for (let k = 0; k < 4; k++) box(g, 25 + k * 4, 28 - [3, 6, 4, 7][k], 3, [3, 6, 4, 7][k], '#fff2a8'); }, i);
    trophy('artB', (g) => { poly(g, [22, 36, 30, 15, 40, 36], '#1f3a6a'); poly(g, [26, 36, 31, 22, 37, 36], '#3a6bb0'); box(g, 20, 35, 24, 2, '#7fe0ff'); }, i);
    trophy('artC', (g) => { g.fillStyle = '#1b2a4a'; g.beginPath(); g.moveTo(19, 27); g.quadraticCurveTo(32, 14, 45, 27); g.quadraticCurveTo(32, 40, 19, 27); g.fill(); ell(g, 32, 27, 6, 6, '#7fe0ff'); ell(g, 32, 27, 2.5, 2.5, '#0c1220'); }, i);
  }

  // ---- furniture ----
  for (const i of [0, 1]) spr('desk' + i, (g) => {
    box(g, 4, 36, 56, 5, '#a9743f'); box(g, 4, 36, 56, 1, '#c9955a'); box(g, 6, 41, 4, 22, '#6b4526'); box(g, 54, 41, 4, 22, '#6b4526'); box(g, 36, 41, 18, 16, '#8a5c30'); box(g, 38, 44, 14, 4, '#6b4526'); box(g, 38, 51, 14, 4, '#6b4526');
    box(g, 14, 8, 30, 24, '#d8d2c0'); box(g, 14, 8, 30, 2, '#efeadb'); box(g, 17, 11, 24, 17, '#0d1410'); box(g, 18, 12, 22, 15, i ? '#123a2a' : '#0f3324');
    for (let y = 14; y < 26; y += 3) box(g, 20, y, 6 + ((y * 5 + i * 7) % 12), 1, '#5dff7a'); box(g, 24, 32, 10, 4, '#b8b2a0'); box(g, 12, 33, 22, 3, '#cfc9b8'); box(g, 46, 30, 8, 6, '#f6f2e6'); box(g, 47, 28, 6, 2, '#c23a2e');
  });
  spr('plant', (g) => { poly(g, [22, 46, 42, 46, 39, 63, 25, 63], '#b0542c'); box(g, 20, 43, 24, 5, '#c8683a'); for (const [x, y, a] of [[32, 14, 0], [20, 22, -0.7], [44, 22, 0.7], [24, 32, -1.1], [41, 33, 1.1], [32, 26, 0.2]]) { g.save(); g.translate(x, y); g.rotate(a); ell(g, 0, 0, 5.5, 13, '#2f7a3a'); ell(g, -1, -1, 3, 10, '#49a352'); g.restore(); } line(g, [32, 44, 32, 24], 2, '#2a5a2e'); });
  spr('cooler', (g) => { box(g, 20, 30, 24, 33, '#e6ecea'); box(g, 20, 30, 5, 33, '#ffffff'); box(g, 39, 30, 5, 33, '#b4bfbd'); box(g, 24, 40, 16, 8, '#8c9a98'); box(g, 27, 42, 3, 4, '#2f6fd0'); box(g, 34, 42, 3, 4, '#c23a2e'); ell(g, 32, 12, 11, 8, '#7fc4ff'); box(g, 21, 12, 22, 16, '#7fc4ff'); box(g, 23, 10, 4, 18, '#c8e8ff'); box(g, 26, 26, 12, 5, '#5aa0e0'); box(g, 21, 18, 22, 1, '#5aa0e0'); });
  for (const i of [0, 1]) spr('copier' + i, (g) => { box(g, 8, 26, 48, 37, '#d8d2c0'); box(g, 8, 26, 6, 37, '#efeadb'); box(g, 50, 26, 6, 37, '#a8a290'); box(g, 6, 18, 52, 9, '#efeadb'); box(g, 6, 18, 52, 2, '#ffffff'); box(g, 12, 32, 40, 3, '#23262e'); box(g, 14, 40, 36, 8, '#b8b2a0'); box(g, 14, 52, 36, 8, '#b8b2a0'); box(g, 28, 43, 8, 2, '#23262e'); box(g, 28, 55, 8, 2, '#23262e'); box(g, 40, 21, 14, 4, '#0d1410'); box(g, 42, 22, 3, 2, i ? '#5dff7a' : '#1f7a34'); box(g, 47, 22, 3, 2, i ? '#7a2a10' : '#ff8a3c'); poly(g, [0, 30, 9, 28, 9, 34, 0, 37], '#f6f2e6'); box(g, 14, 12, 26, 6, '#f6f2e6'); box(g, 14, 12, 26, 1, '#c9c4b4'); });
  spr('table', (g) => { ell(g, 32, 40, 31, 9, '#5a341c'); ell(g, 32, 38, 31, 9, '#8a5632'); ell(g, 30, 36, 24, 5, '#9c6740'); box(g, 12, 44, 5, 19, '#4a2a16'); box(g, 47, 44, 5, 19, '#4a2a16'); box(g, 28, 46, 8, 17, '#3c2212'); poly(g, [16, 34, 28, 33, 29, 38, 17, 39], '#f6f2e6'); poly(g, [38, 35, 50, 36, 49, 40, 37, 39], '#f6f2e6'); box(g, 31, 30, 4, 6, '#f6f2e6'); ell(g, 33, 30, 2.4, 1, '#5a341c'); });
  spr('lamp', (g) => { ell(g, 32, 61, 10, 2.6, '#2a2430'); box(g, 31, 22, 2, 39, '#3a3f48'); poly(g, [20, 22, 44, 22, 39, 4, 25, 4], '#ffe9a0'); poly(g, [23, 20, 41, 20, 37, 6, 27, 6], '#fff8d8'); box(g, 20, 21, 24, 2, '#c9a24a'); });

  // ---- effects ----
  [6, 11, 16].forEach((rad, i) => spr('splat' + i, (g) => { ell(g, 32, 32, rad, rad, '#c23a2e'); const q = rng(7 + i); for (let k = 0; k < 9; k++) { const a = q() * 6.28, d = rad + q() * rad * 0.9; ell(g, 32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 2 + q() * 3, 2 + q() * 3, '#e0483a'); } ell(g, 30, 30, rad * 0.5, rad * 0.5, '#ff6a5a'); }));
  [7, 12, 17].forEach((rad, i) => spr('puff' + i, (g) => { const q = rng(21 + i); for (let k = 0; k < 7; k++) { const a = q() * 6.28, d = q() * rad; ell(g, 32 + Math.cos(a) * d, 32 + Math.sin(a) * d, rad * 0.55, rad * 0.55, k % 2 ? '#a88bff' : '#6a3fd0'); } }));
  for (const i of [0, 1]) spr('kill' + i, (g) => { g.save(); g.translate(32, 32); g.rotate(-0.2); g.strokeStyle = '#e0362a'; g.lineWidth = 4; g.strokeRect(-27, -13, 54, 26); canvasText(g, 'KILL', -22, -7, '#e0362a', 2); if (i) { g.globalCompositeOperation = 'destination-out'; const q = rng(5); for (let k = 0; k < 160; k++) g.fillRect(-30 + q() * 60, -16 + q() * 32, 2, 2); } g.restore(); });

  // ---- the Verdict Stamp (first-person weapon), four poses ----
  const stamp = (dx, dy, sc, burst) => art(150, 130, (g) => {
    g.save(); g.translate(80 + dx, 100 + dy); g.scale(sc * 0.82, sc * 0.82);
    if (burst) { const q = rng(3); for (let k = 0; k < 16; k++) { const a = -Math.PI * (0.08 + q() * 0.84), d = 52 + q() * 26; ell(g, Math.cos(a) * d * 0.9, -62 + Math.sin(a) * d * 0.55, 3 + q() * 5, 3 + q() * 4, k % 3 ? '#e0362a' : '#ff8a7a'); } }
    // stamp block, seen from behind: wood back, brass plate, a sliver of red rubber
    poly(g, [-44, -48, 36, -55, 39, -88, -41, -81], '#3c2212'); poly(g, [-41, -52, 33, -58, 36, -85, -38, -78], '#7a4a2a'); poly(g, [-38, -75, 34, -82, 36, -85, -38, -78], '#a8744a');
    poly(g, [-44, -48, 36, -55, 36, -50, -44, -43], '#c23a2e'); poly(g, [-22, -72, 16, -75, 17, -65, -21, -62], '#d9a82e'); poly(g, [-22, -72, 16, -75, 16, -73, -22, -70], '#fff2a8');
    // sleeve and cuff, arm coming in from the lower right
    poly(g, [-8, 0, 30, -12, 72, 40, 10, 44], '#1b2a4a'); poly(g, [0, 2, 24, -6, 58, 40, 20, 42], '#24386a'); poly(g, [-16, -6, 30, -18, 36, -6, -10, 6], '#f2c230'); poly(g, [-16, -6, 30, -18, 31, -15, -15, -3], '#fff2a8'); ell(g, 10, -5, 2.5, 2.5, '#a8760c');
    // fist wrapped around the handle: four finger backs, knuckles on top, thumb across
    poly(g, [-27, -52, -18, -58, 16, -61, 25, -54, 29, -24, 18, -8, -18, -4, -30, -22], '#e6a888');
    poly(g, [-27, -52, -18, -58, -10, -58, -14, -6, -18, -4, -30, -22], '#d99a7c');
    for (const [x0, x1] of [[-14, -15], [-3, -4], [8, 8]]) line(g, [x0, -56, x1, -24], 1.6, '#b87a5e');
    for (const [x, y] of [[-20, -54], [-8, -56], [3, -57], [15, -57]]) ell(g, x, y, 5, 3.4, '#f8c8ac');
    line(g, [-27, -20, -6, -15, 8, -17], 11, '#d99a7c'); line(g, [-27, -21, -6, -16, 8, -18], 8, '#f0b698'); ell(g, 9, -18, 3.4, 3, '#ffe4d6');
    g.restore();
  }, { bits: 5, outline: OUT });
  const weapon = [stamp(0, 0, 1, false), stamp(-10, -9, 0.95, false), stamp(-22, -18, 0.86, true), stamp(4, 7, 1.04, false)];

  // ---- logo, HUD plate, small icons ----
  const logo = art(250, 64, (g) => {
    const grad = (y0, hh, a, b) => { const q = g.createLinearGradient(0, y0, 0, y0 + hh); q.addColorStop(0, a); q.addColorStop(1, b); return q; };
    canvasText(g, 'SLOP COP', 5, 5, '#1a0f14', 5); canvasText(g, 'SLOP COP', 2, 2, '#ffd23c', 5);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = grad(2, 35, '#fff2a8', '#e0731e'); g.fillRect(0, 2, 240, 35); g.fillStyle = '#ffffff'; g.fillRect(0, 2, 240, 5); g.globalCompositeOperation = 'source-over';
    g.save(); g.translate(218, 48); g.rotate(-0.1); g.fillStyle = '#c23a2e'; g.fillRect(-26, -13, 52, 26); g.fillStyle = '#1a0f14'; g.fillRect(-23, -10, 46, 20); canvasText(g, '3D', -16, -7, '#ff5a4a', 3); g.restore();
    canvasText(g, 'CASE FILE CK-019', 6, 46, '#f3ead6', 1); canvasText(g, 'AFTER HOURS', 6, 55, '#d08a1e', 1);
  }, { bits: 5, outline: OUT });
  const hud = art(W, H - VH, (g) => {
    box(g, 0, 0, W, 32, '#1d2a44'); speckle(g, r, 0, 0, W, 32, ['#1a2640', '#22304e'], 500); box(g, 0, 0, W, 1, '#f2c230'); box(g, 0, 1, W, 1, '#3d5080'); box(g, 0, 31, W, 1, '#0d1424');
    for (const [x, w] of [[3, 60], [66, 52], [121, 80], [204, 30], [237, 80]]) { box(g, x, 4, w, 25, '#0f1830'); box(g, x, 4, w, 1, '#0a0f1e'); box(g, x, 4, 1, 25, '#0a0f1e'); box(g, x, 28, w, 1, '#3d5080'); box(g, x + w - 1, 4, 1, 25, '#3d5080'); }
    canvasText(g, 'COFFEE', 6, 6, '#8fa0c8'); canvasText(g, 'INK', 69, 6, '#8fa0c8'); canvasText(g, 'VERDICT', 140, 6, '#8fa0c8'); canvasText(g, 'KEY', 207, 6, '#8fa0c8'); canvasText(g, 'EVIDENCE', 253, 6, '#8fa0c8');
    box(g, 7, 16, 8, 10, '#f6f2e6'); box(g, 15, 18, 3, 5, '#f6f2e6'); box(g, 16, 19, 1, 3, '#0f1830'); box(g, 8, 17, 6, 2, '#5a341c');
    box(g, 70, 20, 10, 6, '#23262e'); box(g, 71, 21, 8, 3, '#c23a2e'); box(g, 71, 17, 9, 3, '#565c68');
  }, { bits: 5 });
  const keyIcon = art(20, 12, (g) => { box(g, 1, 1, 18, 10, '#2f6fd0'); box(g, 1, 1, 18, 3, '#f6f4ee'); box(g, 1, 8, 18, 1, '#17131c'); box(g, 3, 5, 5, 3, '#ffd23c'); }, { bits: 5, outline: OUT });

  return { textures: T, sprites: S, weapon, logo, hud, keyIcon };
}

// --- HUD: coffee (health), ink (ammo), the SHIP / FIX / KILL verdict lamps, key, evidence -------------------------------
const C = {
  cream: hex('#f6f2e6'), amber: hex('#ffb02e'), red: hex('#ff4a3a'), green: hex('#5dff7a'), dark: hex('#0a0f1e'), slot: hex('#1a2440'), dim: hex('#56668c'),
  shipOff: hex('#12381f'), fixOff: hex('#3d2c0a'), killOff: hex('#3d1210'), shadow: hex('#05070e'), text: hex('#0a0f1e'),
};
function drawHud(fb, sim, A, t) {
  const p = sim.player; const y = VH;
  blit(fb, W, H, A.hud, 0, y);
  const hp = Math.ceil(p.hp); const hc = hp > 66 ? C.cream : hp > 33 ? C.amber : C.red;
  num(fb, W, H, hp, 62, y + 13, hc, 2, C.shadow);
  if (p.ammo > 0 || ((t * 3) | 0) % 2) num(fb, W, H, p.ammo, 115, y + 13, p.ammo > 5 ? C.cream : C.red, 2, C.shadow);
  const lamp = hp > 66 ? 0 : hp > 33 ? 1 : 2; const blink = lamp !== 2 || ((t * 4) | 0) % 2 === 0;
  for (let i = 0; i < 3; i++) {
    const x = 123 + i * 26, lit = i === lamp && blink;
    rect(fb, W, H, x, y + 15, 25, 12, lit ? on[i] : off[i]); frame(fb, W, H, x - 1, y + 14, 27, 14, C.dark);
    text(fb, W, H, names[i], x + 13 - (names[i].length * 3), y + 18, lit ? C.text : on[i]);
  }
  if (p.keys > 0) blit(fb, W, H, A.keyIcon, 209, y + 15); else text(fb, W, H, '--', 213, y + 18, C.dim);
  for (let i = 0; i < sim.artifactTotal; i++) {
    const x = 241 + i * 26; rect(fb, W, H, x, y + 15, 22, 12, C.slot);
    if (sim.artifacts[i]) blitScaled(fb, W, H, A.sprites[ARTS[i]], x + 4, y + 14, 14, 14); else text(fb, W, H, '?', x + 9, y + 18, C.dim);
  }
}
const ARTS = ['artA0', 'artB0', 'artC0'];
const names = ['SHIP', 'FIX', 'KILL'], on = [C.green, C.amber, C.red], off = [C.shipOff, C.fixOff, C.killOff];
function drawLogo(fb, A, t) { blit(fb, W, H, A.logo, (W - A.logo.w) >> 1, 14 + Math.round(Math.sin(t * 1.4) * 2)); }

// --- sound ---------------------------------------------------------------------------------------------------------
function makeSfx(a) {
  const tone = (o) => a.tone(o), noise = (o) => a.noise(o);
  const s = {};
  s[EV.FIRE] = () => { tone({ freq: 170, type: 'triangle', dur: 0.12, vol: 0.34, slide: -110 }); noise({ dur: 0.07, vol: 0.22, freq: 1700, q: 0.8 }); tone({ freq: 620, type: 'square', dur: 0.03, vol: 0.05, at: 0.05 }); };
  s[EV.DRY] = () => { tone({ freq: 120, type: 'triangle', dur: 0.07, vol: 0.22, slide: -40 }); noise({ dur: 0.03, vol: 0.1, freq: 500 }); };
  s[EV.HIT] = (k) => { noise({ dur: 0.14, vol: 0.2, filter: 'lowpass', freq: 1100, slide: -700 }); tone({ freq: 300 - k * 40, type: 'sawtooth', dur: 0.08, vol: 0.07, slide: -120 }); };
  s[EV.WALL] = () => noise({ dur: 0.05, vol: 0.12, freq: 2400, q: 1.5 });
  s[EV.PUFF] = () => noise({ dur: 0.08, vol: 0.07, freq: 900, q: 1 });
  s[EV.DIE] = (k) => { noise({ dur: 0.34, vol: 0.24, filter: 'lowpass', freq: 900, slide: -700 }); tone({ freq: 260 - k * 35, type: 'sawtooth', dur: 0.4, vol: 0.12, slide: -190 }); tone({ freq: 880, type: 'square', dur: 0.05, vol: 0.06, at: 0.02 }); tone({ freq: 660, type: 'square', dur: 0.09, vol: 0.06, at: 0.08 }); };
  s[EV.ALERT] = (k) => {
    if (k === 0) for (let i = 0; i < 4; i++) noise({ dur: 0.025, vol: 0.18, freq: 2600 + i * 300, q: 4, at: i * 0.055 });
    else if (k === 1) { tone({ freq: 70, type: 'sawtooth', dur: 0.4, vol: 0.14, slide: 60 }); tone({ freq: 96, type: 'sawtooth', dur: 0.3, vol: 0.1, slide: -30, at: 0.12 }); }
    else if (k === 2) { tone({ freq: 392, type: 'square', dur: 0.09, vol: 0.08 }); tone({ freq: 494, type: 'square', dur: 0.09, vol: 0.08, at: 0.09 }); tone({ freq: 277, type: 'square', dur: 0.22, vol: 0.09, at: 0.18 }); }
    else { tone({ freq: 55, type: 'sawtooth', dur: 0.9, vol: 0.2, slide: 30 }); tone({ freq: 110, type: 'square', dur: 0.5, vol: 0.08, at: 0.2 }); tone({ freq: 104, type: 'square', dur: 0.6, vol: 0.08, at: 0.45 }); }
  };
  s[EV.ATTACK] = () => noise({ dur: 0.16, vol: 0.09, freq: 700, q: 0.7, slide: 1200 });
  s[EV.SHOOT] = (k) => { tone({ freq: k === 1 ? 520 : 760, type: 'sawtooth', dur: 0.16, vol: 0.09, slide: -360 }); noise({ dur: 0.07, vol: 0.08, freq: 1500 }); };
  s[EV.HURT] = () => { tone({ freq: 110, type: 'sawtooth', dur: 0.18, vol: 0.26, slide: -50 }); noise({ dur: 0.1, vol: 0.2, freq: 600 }); };
  s[EV.PICKUP] = () => { tone({ freq: 660, type: 'triangle', dur: 0.07, vol: 0.14 }); tone({ freq: 990, type: 'triangle', dur: 0.12, vol: 0.14, at: 0.06 }); };
  s[EV.FULL] = () => tone({ freq: 240, type: 'square', dur: 0.04, vol: 0.04 });
  s[EV.DOOR] = (secret) => { noise({ dur: secret ? 1.1 : 0.5, vol: 0.12, freq: secret ? 240 : 520, q: 1.2, slide: 300 }); tone({ freq: secret ? 60 : 90, type: 'triangle', dur: 0.1, vol: 0.16, at: secret ? 1 : 0.46 }); };
  s[EV.DOORCLOSE] = () => { noise({ dur: 0.45, vol: 0.08, freq: 760, q: 1.2, slide: -300 }); tone({ freq: 80, type: 'triangle', dur: 0.09, vol: 0.14, at: 0.43 }); };
  s[EV.LOCKED] = () => { tone({ freq: 130, type: 'square', dur: 0.1, vol: 0.1 }); tone({ freq: 130, type: 'square', dur: 0.14, vol: 0.1, at: 0.14 }); };
  s[EV.DENIED] = () => tone({ freq: 150, type: 'square', dur: 0.05, vol: 0.05 });
  s[EV.UNLOCK] = () => { tone({ freq: 880, type: 'square', dur: 0.06, vol: 0.08 }); tone({ freq: 1320, type: 'square', dur: 0.1, vol: 0.08, at: 0.07 }); noise({ dur: 0.04, vol: 0.2, freq: 1800, at: 0.2 }); };
  s[EV.SECRET] = () => [440, 554, 659, 880, 1109].forEach((f, i) => tone({ freq: f, dur: 0.5, vol: 0.1, at: i * 0.09 }));
  s[EV.ARTIFACT] = () => [392, 523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: i === 4 ? 0.7 : 0.14, vol: 0.14, at: i * 0.09 }));
  s[EV.DEAD] = () => [330, 294, 247, 196, 147].forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.3, vol: 0.1, at: i * 0.16 }));
  s[EV.STEP] = () => noise({ dur: 0.05, vol: 0.035, filter: 'lowpass', freq: 320 });
  s.ui = (n) => (n === 0 ? tone({ freq: 520, type: 'square', dur: 0.03, vol: 0.05 }) : n === 1 ? (tone({ freq: 660, type: 'square', dur: 0.05, vol: 0.07 }), tone({ freq: 990, type: 'square', dur: 0.08, vol: 0.07, at: 0.05 })) : tone({ freq: 160, type: 'square', dur: 0.08, vol: 0.06 }));
  s.start = () => { tone({ freq: 196, type: 'triangle', dur: 0.2, vol: 0.14 }); tone({ freq: 294, type: 'triangle', dur: 0.35, vol: 0.14, at: 0.16 }); };
  s.win = () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: i === 6 ? 0.9 : 0.13, vol: 0.14, at: i * 0.11 }));
  s.lose = () => tone({ freq: 98, type: 'sawtooth', dur: 0.9, vol: 0.12, slide: -50 });
  return s;
}

// A slow after-hours walking bass in D minor with brushes and a few muted stabs. Original.
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
const BASS = [38, 41, 45, 48, 43, 46, 50, 46, 34, 38, 41, 45, 33, 37, 40, 43];
const LEAD = { 20: 62, 22: 65, 24: 67, 27: 68, 28: 67, 30: 65, 52: 69, 54: 67, 56: 65, 58: 62, 60: 61 };
const music = {
  bpm: 104,
  step(i, at, a, vol) {
    const s = i % 64;
    if (s % 4 === 0) a.tone({ freq: N(BASS[s / 4]), type: 'triangle', dur: 0.3, vol: 0.085 * vol, at });
    if (s % 4 === 2) a.noise({ dur: 0.03, vol: 0.018 * vol, filter: 'highpass', freq: 6000, at });
    if (s % 8 === 4) a.noise({ dur: 0.09, vol: 0.03 * vol, freq: 3200, q: 0.6, at });
    const l = LEAD[s]; if (l && ((i / 64) | 0) % 2 === 1) a.tone({ freq: N(l), type: 'square', dur: 0.16, vol: 0.022 * vol, at });
  },
};

const ui = {
  text: hex('#f3ead6'), dim: hex('#8f97b0'), accent: hex('#ffd23c'), shadow: hex('#0a0810'), panel: hex('#141a2c'), edge: hex('#f2c230'), edge2: hex('#3d5080'),
  sel: hex('#c23a2e'), selText: hex('#ffffff'), good: hex('#5dff7a'), bad: hex('#ff4a3a'), cross: hex('#f3ead6'), hurt: hex('#c8140a'), pick: hex('#ffe890'), msg: hex('#ffe890'),
};

export const episode = {
  id: 'slopcop', title: 'Slop Cop 3D', icon: 'slopcop', projectId: 'CK-019',
  artifacts: ['CK-001', 'CK-003', 'CK-005'], artifactSprites: ARTS,
  difficulties: ['INTERN', 'SENIOR', 'ART DIRECTOR'],
  level, kinds, textures, sprites, jamb: 'jamb',
  weapon: { type: 'hitscan', cooldown: 0.4, cooldownUp: 0.2, dmg: [9, 13], meleeRange: 1.45, startAmmo: 30, maxAmmo: 99, animTime: 0.3, hitFx: 'splat', wallFx: 'splat' },
  puffFx: 'puff', fog: hex('#120e1a') & 0xffffff, fogDist: 13, glowTextures: ['exit'],
  weaponFrame: (p) => (p.fireAnim < 0 ? 0 : p.fireAnim < 0.05 ? 1 : p.fireAnim < 0.16 ? 2 : 3), weaponX: 44, weaponH: 106,
  mapColors: { wall: hex('#8a7a5c'), floor: hex('#34404a'), door: hex('#d08a1e'), locked: hex('#e0362a'), exit: hex('#5dff7a'), sw: hex('#7fe0ff'), swOn: hex('#5dff7a'), you: hex('#ffffff') },
  ui, makeArt, makeSfx, drawHud, drawLogo, music,
  strings: {
    tagline: 'THE OFFICE IS FULL OF SLOP. ISSUE VERDICTS.',
    credit: '(C) 1995 CHADSOFT. BASED ON A TRUE SKILL: CK-019',
    noBest: 'NO CASES CLOSED YET',
    start: 'FIND THE ELEVATOR. SHIP NOTHING WITH SIX FINGERS.',
    locked: 'ART DEPT. KEYCARD ONLY. TRY THE PRINT ROOM.', unlocked: 'KEYCARD ACCEPTED.', secret: 'A SECRET! SOMEBODY HID THE GOOD SUPPLIES.',
    secretHint: 'THAT POSTER IS HANGING CROOKED. (E)',
    health: 'COFFEE. YOU FEEL 25% MORE THOROUGH.', ammo: 'INK PAD. THE STAMP IS WET AGAIN.', key: "THE ART DIRECTOR'S KEYCARD.", upgrade: 'SELF-INKING STAMP! VERDICTS TWICE AS FAST.',
    full: 'ALREADY TOPPED UP.', needSwitches: '', switched: '',
    cardHead: 'EVIDENCE RECOVERED', missing: '??? STILL IN THE BUILDING', pauseSub: 'THE SLOP WILL WAIT. IT ALWAYS DOES.',
    deadTitle: 'VERDICT: KILL', deadSub: 'YOU WERE REVIEWED BY THE SLOP.', timeTitle: '', timeSub: '',
    winTitle: 'VERDICT: SHIP', winSub: 'THE OFFICE IS CLEAN. FOR NOW.', winHint: 'EVIDENCE YOU RECOVERED: REAL WORK, OPEN IT',
    killsLabel: 'SLOP KILLED', artLabel: 'EVIDENCE',
    help: [
      ['MOVE', 'W S OR UP / DOWN'], ['TURN', 'LEFT / RIGHT, OR HOLD Q / E'], ['STRAFE', 'A / D'], ['STAMP', 'SPACE (OR CTRL, OR CLICK)'],
      ['USE / OPEN', 'TAP E, F OR ENTER'], ['MAP', 'M'], ['PAUSE', 'ESC'], ['MOUSE LOOK', 'CLICK THE VIEW, ESC FREES IT'], '',
      'YOU ARE THE SLOP COP. THE OFFICE FILLED UP WITH', 'AI SLOP OVERNIGHT: SIX-FINGERED HANDS, BLOBS OF',
      'MELTED TEXT, CHARTS THAT CONTRADICT THEMSELVES.', 'STAMP IT. FIND THE KEYCARD, CROSS THE ART DEPT,', 'AND TAKE THE ELEVATOR. THREE PIECES OF EVIDENCE',
      'ARE HIDDEN ON THE FLOOR: EACH ONE IS A REAL WORK.', 'OUT OF INK? THE STAMP STILL HITS UP CLOSE.',
    ],
    about: ['Slop Cop 3D. An original after-hours office shooter by Chadsoft: walk the floor, find the slop, issue a verdict.',
      'It is based on a real thing. Slop Cop is a Claude skill that referees AI-generated assets and returns ship, fix or kill. The real one uses fewer rubber stamps.'],
  },
};
