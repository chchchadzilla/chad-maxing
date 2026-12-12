// KILL -9: MSP EXIT — the second, darker episode on the fps engine. Themed on CK-051 (the 20-minute Microsoft 365
// tenant reclamation that replaced a $9,000-a-month managed service provider). You are in the server room with a
// change window ticking down; revoke the three standing grants, file the access review, leave. Its own level,
// textures, palette, enemies, weapon, HUD and music: nothing is shared with Slop Cop 3D but the engine.
import { EV } from './fps-sim.js';
import { art, hex, rng, speckle, canvasText, text, rect, frame, num, blit, blitScaled } from './pix.js';
import { W, H, VH } from './fps-render.js';

const OUT = hex('#020608');

// --- level ---------------------------------------------------------------------------------------------------------
// # wall · R server rack · D blast door · L locked vault door · X secret (the one dead rack) · E access-review console
// S grant terminal (three of them; all must read REVOKED before the console will file the report) · @ start
// g Bloatware Agent · s Service Account · m Global Admin · B The Retainer (boss)
// + energy drink · i token pack · k admin badge · u script upgrade · t change-window extension · a b c findings
// o crates · p cable column · n ops console · l beacon
const ROWS = [
  '################################',
  '#####S####################S#####',
  '##o.....o#i.#..g.....+#o.....o##',
  '##..s....#.g#.RR.RR.R.#.......##',
  '##.......#..#.RR.RR.Rs#..m....##',
  '##...oo..D..#...g...R.#.pp.pp.##',
  '##.g.oo.g#..D.RR.RR...#.......##',
  '##.......#..#.RR.RR.RR#.s...s.##',
  '##..b....#l.#..s....g.#.......##',
  '##+.....i#..#.RR.RRR.k#t.....+##',
  '##o..s..o#..#i...a....#o..i..o##',
  '##########..#####D########L#####',
  '##...g.....l........s.......g.##',
  '##......i..................l..##',
  '#####D####X##########D##########',
  '##.......#..#o.............c.o##',
  '##n.....n#ut#...p.......p.....##',
  '##.......#+i#.g...............##',
  '#E.......#..#.........s...B...S#',
  '##...@...####.g...............##',
  '##n.....n####...p.......p.....##',
  '##+.....i####o+.....i.......+o##',
  '################################',
];

const lampsCold = (every, at) => ({ tex: 'ceilLight', every, at, glow: 70, r: 2.4 });
const level = {
  rows: ROWS, startAngle: -Math.PI / 2, timeLimit: [1500, 1200, 1200], clockRate: 2.5,
  base: { floor: 'grate', ceil: 'ceil', wall: 'panel', light: 84 },
  zones: [
    { name: 'exchange', x0: 2, y0: 2, x1: 8, y1: 10, floor: 'raised', wall: ['panel', 'cable', 'panel', 'mail'], light: 90, lamps: lampsCold([3, 4], [1, 2]) },
    { name: 'hall', x0: 10, y0: 2, x1: 11, y1: 13, floor: 'grate', wall: ['panel', 'cable'], light: 72, lamps: lampsCold([2, 4], [0, 1]) },
    { name: 'aisles', x0: 13, y0: 2, x1: 21, y1: 10, floor: 'raised', wall: ['rack', 'rack2'], light: 68, lamps: lampsCold([4, 3], [0, 0]) },
    { name: 'vault', x0: 23, y0: 2, x1: 29, y1: 10, floor: 'tiled', wall: 'vaultw', light: 82, lamps: lampsCold([3, 3], [0, 1]) },
    { name: 'spine', x0: 2, y0: 12, x1: 29, y1: 13, floor: 'grate', wall: ['panel', 'panel', 'cable'], light: 70, lamps: lampsCold([5, 2], [2, 0]) },
    { name: 'noc', x0: 2, y0: 15, x1: 8, y1: 21, floor: 'carpetd', wall: ['noc', 'panel'], light: 108, lamps: lampsCold([3, 3], [0, 1]) },
    { name: 'cache', x0: 10, y0: 15, x1: 11, y1: 18, floor: 'raised', wall: 'cable', light: 94, lamps: lampsCold([2, 3], [0, 1]) },
    { name: 'portal', x0: 13, y0: 15, x1: 29, y1: 21, floor: 'tiled', wall: ['portal', 'portalA', 'portal', 'portalB'], light: 86, lamps: lampsCold([4, 3], [2, 0]) },
  ],
  legend: {
    R: { wall: ['rack', 'rack2'] }, D: { door: 'normal', tex: 'door' }, L: { door: 'locked', tex: 'locked' }, X: { door: 'secret', tex: 'rackdead' },
    E: { exit: true, wall: 'exit', glow: 70 }, S: { sw: true, wall: 'sw', wallOn: 'swOn', glow: 95, glowR: 3 }, '@': { start: true },
    g: { thing: 'agent' }, s: { thing: 'svc' }, m: { thing: 'admin' }, B: { thing: 'msp' },
    '+': { thing: 'drink' }, i: { thing: 'tokens' }, k: { thing: 'badge' }, u: { thing: 'script' }, t: { thing: 'snap' },
    a: { thing: 'artA', id: 0 }, b: { thing: 'artB', id: 1 }, c: { thing: 'artC', id: 2 },
    o: { thing: 'crate' }, p: { thing: 'column' }, n: { thing: 'console' }, l: { thing: 'beacon' },
  },
};

const ef = (n) => ({ walk: [n + 'A', n + 'B'], attack: n + 'Atk', hurt: n + 'Hurt', die: [n + 'Die1', n + 'Die2'], dead: n + 'Dead' });
const kinds = {
  agent: { type: 'enemy', hp: 18, speed: 2.7, radius: 0.28, sight: 7, pain: 0.6, animRate: 9, melee: { range: 0.95, dmg: [5, 8], windup: 0.26, cool: 0.7 }, frames: ef('agent'), deathFx: 'revoked' },
  svc: { type: 'enemy', hp: 34, speed: 1.5, radius: 0.3, sight: 9, pain: 0.4, animRate: 5, ranged: { proj: 'keyp', min: 1, max: 9, keep: 4.5, windup: 0.45, cool: 1.5, dmg: [6, 10], speed: 5.4 }, frames: ef('svc'), deathFx: 'revoked' },
  admin: { type: 'enemy', hp: 80, speed: 1.4, radius: 0.34, sight: 10, pain: 0.22, animRate: 5, melee: { range: 1, dmg: [10, 15], windup: 0.4, cool: 1 }, ranged: { proj: 'token', min: 1.8, max: 10, windup: 0.5, cool: 1.8, dmg: [8, 12], speed: 6, n: 2, spread: 0.16 }, frames: ef('admin'), deathFx: 'revoked' },
  msp: { type: 'enemy', hp: 300, speed: 1.2, radius: 0.44, scale: 1.6, sight: 10, pain: 0.06, deaf: true, animRate: 4, melee: { range: 1.3, dmg: [14, 20], windup: 0.5, cool: 1.1 }, ranged: { proj: 'page', min: 1.6, max: 13, windup: 0.6, cool: 1.7, dmg: [8, 12], speed: 5.4, n: 3, spread: 0.26 }, frames: ef('msp'), deathFx: 'revoked' },
  keyp: { type: 'proj', frames: ['keyp0', 'keyp1'], scale: 0.36, lift: 0.3 },
  token: { type: 'proj', frames: ['token0', 'token1'], scale: 0.36, lift: 0.3 },
  page: { type: 'proj', frames: ['page0', 'page1'], scale: 0.44, lift: 0.3 },
  bolt: { type: 'proj', frames: ['bolt0', 'bolt1'], scale: 0.3, lift: 0.26, bright: true },
  drink: { type: 'pickup', give: 'health', amount: 25, frames: ['drink'], scale: 0.46 },
  tokens: { type: 'pickup', give: 'ammo', amount: 40, frames: ['tokens0', 'tokens1'], scale: 0.46, animRate: 3 },
  badge: { type: 'pickup', give: 'key', frames: ['badge0', 'badge1'], scale: 0.5, lift: 0.12, animRate: 3, bright: true },
  script: { type: 'pickup', give: 'upgrade', frames: ['script0', 'script1'], scale: 0.52, lift: 0.08, animRate: 4, bright: true },
  snap: { type: 'pickup', give: 'time', amount: 150, frames: ['snap0', 'snap1'], scale: 0.5, lift: 0.08, animRate: 3, bright: true },
  artA: { type: 'pickup', give: 'artifact', frames: ['artA0', 'artA1'], scale: 0.56, lift: 0.1, animRate: 4, bright: true },
  artB: { type: 'pickup', give: 'artifact', frames: ['artB0', 'artB1'], scale: 0.56, lift: 0.1, animRate: 4, bright: true },
  artC: { type: 'pickup', give: 'artifact', frames: ['artC0', 'artC1'], scale: 0.56, lift: 0.1, animRate: 4, bright: true },
  crate: { type: 'decor', frames: ['crate'], block: true, scale: 0.9 },
  column: { type: 'decor', frames: ['column'], block: true, scale: 1 },
  console: { type: 'decor', frames: ['console0', 'console1'], block: true, scale: 0.9, animRate: 1.5 },
  beacon: { type: 'decor', frames: ['beacon0', 'beacon1'], block: false, scale: 0.9, glow: 90, glowR: 2.6, bright: true, animRate: 3 },
  zap: { type: 'fx', frames: ['zap0', 'zap1', 'zap2'], life: 0.22, scale: 0.42, lift: 0.28, bright: true },
  puff: { type: 'fx', frames: ['puff0', 'puff1', 'puff2'], life: 0.3, scale: 0.46, lift: 0.28 },
  revoked: { type: 'fx', frames: ['rev0', 'rev0', 'rev1'], life: 0.8, scale: 0.66, lift: 0.5, rise: 0.5, bright: true },
};

const textures = ['panel', 'cable', 'mail', 'rack', 'rack2', 'rackdead', 'vaultw', 'noc', 'portal', 'portalA', 'portalB', 'door', 'locked', 'jamb', 'exit', 'sw', 'swOn',
  'grate', 'raised', 'carpetd', 'tiled', 'ceil', 'ceilLight'];
const sprites = [];
for (const n of ['agent', 'svc', 'admin', 'msp']) sprites.push(n + 'A', n + 'B', n + 'Atk', n + 'Hurt', n + 'Die1', n + 'Die2', n + 'Dead');
sprites.push('keyp0', 'keyp1', 'token0', 'token1', 'page0', 'page1', 'bolt0', 'bolt1', 'drink', 'tokens0', 'tokens1', 'badge0', 'badge1', 'script0', 'script1', 'snap0', 'snap1',
  'artA0', 'artA1', 'artB0', 'artB1', 'artC0', 'artC1', 'crate', 'column', 'console0', 'console1', 'beacon0', 'beacon1', 'zap0', 'zap1', 'zap2', 'puff0', 'puff1', 'puff2', 'rev0', 'rev1');

// --- art -----------------------------------------------------------------------------------------------------------
const ell = (g, x, y, rx, ry, fill) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
const box = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
const line = (g, pts, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke(); };
const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
const GRN = '#40e060', GRD = '#14803a', RED = '#ff3b30', AMB = '#ffb02e';

function makeArt() {
  const T = {}, S = {};
  const tex = (name, draw) => { T[name] = art(64, 64, draw, { bits: 5 }); return T[name]; };
  const tex2 = (name, draw, fps = 2) => { T[name] = [0, 1].map((f) => art(64, 64, (g) => draw(g, f), { bits: 5 })); T[name].fps = fps; };
  const spr = (name, draw) => { S[name] = art(64, 64, draw, { bits: 5, outline: OUT }); return S[name]; };
  const r = rng(51);
  const shade = (g, k = 0.5) => { let q = g.createLinearGradient(0, 0, 0, 16); q.addColorStop(0, `rgba(0,4,8,${k})`); q.addColorStop(1, 'rgba(0,4,8,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 16); q = g.createLinearGradient(0, 46, 0, 64); q.addColorStop(0, 'rgba(0,4,8,0)'); q.addColorStop(1, `rgba(0,4,8,${k})`); g.fillStyle = q; g.fillRect(0, 46, 64, 18); };
  const steel = (g, a = '#27333f', b = '#1f2a34', c = '#32414f') => {
    box(g, 0, 0, 64, 64, a); speckle(g, r, 0, 0, 64, 64, [b, c], 260);
    for (let x = 0; x < 64; x += 32) { box(g, x, 0, 1, 64, '#10171d'); box(g, x + 1, 0, 1, 64, c); for (const y of [5, 30, 56]) { box(g, x + 4, y, 2, 2, '#4a5c6c'); box(g, x + 27, y, 2, 2, '#4a5c6c'); } }
    box(g, 0, 32, 64, 1, '#10171d'); box(g, 0, 33, 64, 1, c);
    for (let x = -8; x < 64; x += 16) poly(g, [x, 58, x + 8, 58, x + 14, 64, x + 6, 64], '#c8960c'); box(g, 0, 57, 64, 1, '#10171d');
  };
  tex('panel', (g) => { steel(g); shade(g); });
  tex('cable', (g) => {
    steel(g); box(g, 10, 0, 44, 57, '#131a20');
    ['#2f6fd0', '#d8a020', '#c85a1e', '#2f6fd0', '#8d939c', '#d8a020', '#2a9a50'].forEach((c, i) => { const x = 13 + i * 6; box(g, x, 0, 4, 57, c); box(g, x, 0, 1, 57, '#ffffff33'); box(g, x + 3, 0, 1, 57, '#00000055'); });
    for (const y of [12, 40]) { box(g, 9, y, 46, 4, '#3d4a56'); box(g, 9, y, 46, 1, '#6a7c8c'); }
    shade(g);
  });
  tex('mail', (g) => {
    steel(g, '#22344a', '#1b2a3c', '#2e4660');
    for (let y = 6; y < 52; y += 12) for (let x = 6; x < 60; x += 18) { box(g, x, y, 15, 9, '#0f1a26'); box(g, x + 1, y + 1, 13, 7, '#d8dde2'); line(g, [x + 1, y + 1, x + 7.5, y + 5, x + 14, y + 1], 1, '#6a7c8c'); if (r() < 0.3) box(g, x + 11, y, 4, 3, RED); }
    shade(g);
  });
  const rack = (g, f, seed, dead) => {
    const q = rng(seed); box(g, 0, 0, 64, 64, '#0b1014'); box(g, 2, 0, 60, 64, '#141c22'); box(g, 0, 0, 2, 64, '#2c3a46'); box(g, 62, 0, 2, 64, '#06090c');
    for (let y = 2; y < 56; y += 9) {
      box(g, 5, y, 54, 7, '#222e38'); box(g, 5, y, 54, 1, '#3a4a58'); box(g, 5, y + 6, 54, 1, '#0b1014');
      for (let x = 30; x < 56; x += 3) box(g, x, y + 2, 1, 3, '#0b1014');
      for (let k = 0; k < 5; k++) { const on = !dead && q() < 0.75; const blink = q() < 0.4; const c = q() < 0.72 ? GRN : q() < 0.7 ? AMB : RED; box(g, 8 + k * 4, y + 3, 2, 2, on && !(blink && f) ? c : '#1c2a22'); }
    }
    box(g, 5, 57, 54, 5, '#0b1014'); for (let x = 7; x < 58; x += 3) box(g, x, 58, 1, 3, '#2c3a46');
  };
  tex2('rack', (g, f) => { rack(g, f, 7, false); shade(g, 0.35); }, 3); tex2('rack2', (g, f) => { rack(g, f, 19, false); box(g, 20, 20, 24, 7, '#f6f2e6'); canvasText(g, 'PROD', 21, 20, '#17131c'); shade(g, 0.35); }, 2);
  tex('rackdead', (g) => { rack(g, 0, 7, true); g.save(); g.translate(32, 30); g.rotate(-0.12); box(g, -15, -11, 30, 21, '#ffe46a'); box(g, -15, 8, 30, 2, '#d8b830'); canvasText(g, 'BREAK', -14, -9, '#5a4408'); canvasText(g, 'GLASS', -14, 0, '#5a4408'); g.restore(); shade(g, 0.35); });
  tex('vaultw', (g) => {
    steel(g, '#2a2620', '#221e18', '#3a342a');
    for (let x = -8; x < 64; x += 16) poly(g, [x, 0, x + 8, 0, x + 14, 7, x + 6, 7], '#e8b020'); box(g, 0, 7, 64, 1, '#10171d');
    for (const x of [8, 40]) { box(g, x, 14, 16, 16, '#0f0d0a'); box(g, x + 1, 15, 14, 14, '#c8960c'); ell(g, x + 8, 20, 3, 3, '#1a1408'); box(g, x + 7, 21, 2, 6, '#1a1408'); }
    shade(g);
  });
  tex2('noc', (g, f) => {
    steel(g, '#1a2630', '#141e26', '#243442');
    for (const [x, y] of [[3, 4], [34, 4], [3, 30], [34, 30]]) {
      box(g, x, y, 27, 22, '#06090c'); box(g, x + 1, y + 1, 25, 20, '#062a1a'); for (let k = 5; k < 20; k += 5) box(g, x + 1, y + k, 25, 1, '#0b3a24');
      const q = rng(x * 7 + y + f * 3); let py = y + 12; const pts = [];
      for (let k = 0; k <= 8; k++) { py = Math.max(y + 4, Math.min(y + 18, py + (q() - 0.5) * 9)); pts.push(x + 2 + k * 2.9, py); }
      line(g, pts, 1.6, x > 20 && y > 20 ? RED : GRN); box(g, x + 2, y + 2, 9, 1, GRD); if ((x + y + f) % 2) box(g, x + 21, y + 2, 3, 2, AMB);
    }
    shade(g, 0.3);
  }, 1.5);
  const portal = (name, sign) => tex(name, (g) => {
    box(g, 0, 0, 64, 64, '#3a2f4a'); speckle(g, r, 0, 0, 64, 64, ['#33294200', '#43375600', '#352a44', '#40345280'], 300);
    for (let x = 0; x < 64; x += 16) box(g, x, 0, 1, 46, '#2c2338');
    box(g, 0, 46, 64, 2, '#c8960c'); box(g, 0, 48, 64, 16, '#261e32'); box(g, 0, 60, 64, 4, '#17111f');
    if (sign === 'inv') { box(g, 14, 6, 36, 34, '#17111f'); box(g, 16, 8, 32, 30, '#f6f2e6'); canvasText(g, 'INVOICE', 18, 10, '#17111f', 1); for (let y = 20; y < 28; y += 3) box(g, 19, y, 20 + ((y * 3) % 7), 1, '#8d8a80'); canvasText(g, '$9000', 18, 29, '#c23a2e'); }
    shade(g);
  });
  portal('portal', null); portal('portalA', 'inv');
  tex('portalB', (g) => {
    box(g, 0, 0, 64, 64, '#3a2f4a'); speckle(g, r, 0, 0, 64, 64, ['#352a44'], 200); for (let x = 0; x < 64; x += 16) box(g, x, 0, 1, 46, '#2c2338');
    box(g, 0, 46, 64, 2, '#c8960c'); box(g, 0, 48, 64, 16, '#261e32'); box(g, 0, 60, 64, 4, '#17111f');
    box(g, 6, 9, 52, 28, '#17111f'); box(g, 8, 11, 48, 24, '#6a3fd0'); box(g, 8, 11, 48, 1, '#8f6cf0');
    canvasText(g, 'WE VALUE', 9, 14, '#ffffff'); canvasText(g, 'YOUR', 21, 22, '#ffd23c'); canvasText(g, 'TICKET', 15, 27, '#ffffff'); shade(g);
  });
  tex('door', (g) => {
    box(g, 0, 0, 64, 64, '#10171d'); box(g, 2, 2, 60, 62, '#4a5866'); speckle(g, r, 2, 2, 60, 62, ['#435160', '#52616f'], 200);
    for (let x = -6; x < 64; x += 14) poly(g, [x, 2, x + 7, 2, x + 13, 10, x + 6, 10], '#e8b020'); box(g, 2, 10, 60, 1, '#10171d');
    box(g, 8, 16, 48, 18, '#35424e'); box(g, 9, 17, 46, 16, '#2a3640'); canvasText(g, 'AISLE', 17, 21, '#c9d2da');
    box(g, 30, 36, 4, 28, '#10171d'); box(g, 31, 36, 1, 28, '#6a7c8c'); for (const x of [10, 44]) { box(g, x, 42, 10, 14, '#35424e'); box(g, x + 1, 43, 8, 2, '#6a7c8c'); }
    box(g, 2, 60, 60, 4, '#1c242c');
  });
  tex('locked', (g) => {
    box(g, 0, 0, 64, 64, '#1a0806'); box(g, 2, 2, 60, 62, '#8f241c'); speckle(g, r, 2, 2, 60, 62, ['#7e1e16', '#a02c22'], 200);
    for (let x = -6; x < 64; x += 14) poly(g, [x, 2, x + 7, 2, x + 13, 10, x + 6, 10], '#e8b020'); box(g, 2, 10, 60, 1, '#1a0806');
    box(g, 6, 15, 52, 19, '#1a0806'); canvasText(g, 'IDENTITY', 9, 17, '#ffd23c'); canvasText(g, 'VAULT', 18, 25, '#ffd23c');
    box(g, 42, 38, 15, 20, '#0b1014'); box(g, 44, 40, 11, 6, '#03140c'); box(g, 45, 41, 3, 2, RED); box(g, 44, 49, 11, 2, '#3d4a56'); box(g, 44, 53, 11, 2, '#3d4a56');
    box(g, 8, 38, 28, 22, '#7e1e16'); box(g, 9, 39, 26, 20, '#96281e');
  });
  tex('jamb', (g) => { box(g, 0, 0, 64, 64, '#1c242c'); for (let x = 0; x < 64; x += 16) { box(g, x, 0, 2, 64, '#3d4a56'); box(g, x + 14, 0, 2, 64, '#0b1014'); } for (let y = 4; y < 64; y += 12) box(g, 26, y, 12, 5, '#c8960c'); });
  tex2('exit', (g, f) => {
    steel(g); box(g, 6, 5, 52, 34, '#06090c'); box(g, 8, 7, 48, 30, '#03140c');
    canvasText(g, 'ACCESS', 13, 9, GRN); canvasText(g, 'REVIEW', 13, 17, GRN); if (!f) { box(g, 13, 27, 37, 8, GRN); canvasText(g, 'FILE>', 16, 28, '#03140c'); } else canvasText(g, 'FILE>', 16, 28, GRN);
    box(g, 10, 43, 44, 11, '#35424e'); for (let x = 12; x < 52; x += 4) for (let y = 45; y < 53; y += 3) box(g, x, y, 3, 2, '#c9d2da'); shade(g, 0.3);
  }, 2);
  const term = (g, on, f) => {
    steel(g); box(g, 8, 6, 48, 32, '#06090c'); box(g, 10, 8, 44, 28, on ? '#03140c' : '#1a0604');
    if (on) { canvasText(g, 'REVOKED', 11, 12, GRN); line(g, [22, 26, 28, 32, 42, 20], 2.5, GRN); }
    else { canvasText(g, 'GRANT', 17, 10, RED); canvasText(g, 'ACTIVE', 14, 18, f ? '#7a1c16' : RED); canvasText(g, '[E]', 23, 27, AMB); }
    box(g, 14, 43, 36, 10, '#35424e'); box(g, 26, 45, 12, 6, on ? GRN : RED); box(g, 27, 46, 10, 1, '#ffffff66'); shade(g, 0.3);
  };
  tex2('sw', (g, f) => term(g, false, f), 3); tex('swOn', (g) => term(g, true, 0));
  // floors / ceilings
  tex('grate', (g) => { box(g, 0, 0, 64, 64, '#1a2026'); for (let y = 0; y < 64; y += 4) for (let x = (y % 8 ? 2 : 0); x < 64; x += 4) box(g, x, y, 2, 2, '#0a0e12'); for (let i = 0; i < 64; i += 32) { box(g, i, 0, 2, 64, '#3d4a56'); box(g, 0, i, 64, 2, '#3d4a56'); } box(g, 0, 0, 64, 1, '#c8960c'); });
  tex('raised', (g) => { for (let y = 0; y < 64; y += 32) for (let x = 0; x < 64; x += 32) { const a = (x + y) % 64 === 0; box(g, x, y, 32, 32, a ? '#4a5660' : '#414c56'); speckle(g, r, x, y, 32, 32, ['#46525c', '#53606a'], 60); box(g, x, y, 32, 1, '#262e36'); box(g, x, y, 1, 32, '#262e36'); if (a) for (let yy = 6; yy < 28; yy += 5) for (let xx = 6; xx < 28; xx += 5) box(g, x + xx, y + yy, 2, 2, '#1c242c'); } });
  tex('carpetd', (g) => { box(g, 0, 0, 64, 64, '#1e2c44'); speckle(g, r, 0, 0, 64, 64, ['#1a2740', '#24344e', '#2a3c58'], 1400); for (let i = 0; i < 64; i += 32) { box(g, i, 0, 1, 64, '#141e30'); box(g, 0, i, 64, 1, '#141e30'); } });
  tex('tiled', (g) => { for (let y = 0; y < 64; y += 32) for (let x = 0; x < 64; x += 32) { const a = (x + y) % 64 === 0; box(g, x, y, 32, 32, a ? '#3c3448' : '#2e2838'); speckle(g, r, x, y, 32, 32, a ? ['#443c52'] : ['#352e40'], 50); box(g, x, y, 32, 1, '#1a1622'); box(g, x, y, 1, 32, '#1a1622'); poly(g, [x + 4, y + 26, x + 26, y + 4, x + 28, y + 6, x + 6, y + 28], a ? '#463e56' : '#342d3f'); } });
  const ceil = (name, lit) => tex(name, (g) => {
    box(g, 0, 0, 64, 64, '#141a20'); speckle(g, r, 0, 0, 64, 64, ['#10161b', '#1a222a'], 300);
    for (let i = 0; i < 64; i += 32) { box(g, i, 0, 2, 64, '#2a343e'); box(g, 0, i, 64, 2, '#2a343e'); }
    box(g, 44, 0, 8, 64, '#0b1014'); box(g, 45, 0, 2, 64, '#2f6fd0'); box(g, 48, 0, 2, 64, '#d8a020');
    if (lit) { box(g, 8, 20, 30, 24, '#2a343e'); box(g, 10, 22, 26, 20, '#d8f4ff'); box(g, 10, 31, 26, 2, '#9cc8dc'); for (let x = 10; x < 36; x += 6) box(g, x, 22, 1, 20, '#b4dcec'); }
  });
  ceil('ceil', false); ceil('ceilLight', true);

  // ---- enemies ----
  // Bloatware Agent: a boxed "free" utility that installed itself and will not leave.
  const agent = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') { const fl = pose === 'dead'; poly(g, [8, 62, 56, 62, 50, fl ? 55 : 46, 14, fl ? 55 : 46], '#b8641e'); poly(g, [14, fl ? 55 : 46, 50, fl ? 55 : 46, 46, fl ? 52 : 40, 18, fl ? 52 : 40], '#f08a2e'); box(g, 22, fl ? 57 : 52, 20, 3, '#17131c'); box(g, 23, fl ? 58 : 53, 4, 1, RED); return; }
    const step = pose === 'a' ? 1 : pose === 'b' ? -1 : 0, drop = pose === 'die1' ? 12 : 0, up = pose === 'atk';
    line(g, [24, 50, 22 - step * 3, 58, 20 - step * 4, 62], 4, '#17131c'); line(g, [40, 50, 42 + step * 3, 58, 44 + step * 4, 62], 4, '#17131c');
    line(g, [12, 30 + drop, 5, up ? 14 : 38 + step * 2], 4, '#17131c'); line(g, [52, 30 + drop, 59, up ? 14 : 38 - step * 2], 4, '#17131c');
    ell(g, 5, up ? 13 : 39 + step * 2, 3.5, 3.5, '#ffe9a0'); ell(g, 59, up ? 13 : 39 - step * 2, 3.5, 3.5, '#ffe9a0');
    g.save(); g.translate(32, 32 + drop); g.rotate(pose === 'hurt' ? -0.2 : pose === 'die1' ? 0.35 : 0);
    box(g, -21, -22, 42, 42, '#b8641e'); box(g, -19, -22, 38, 40, '#f08a2e'); box(g, -19, -22, 6, 40, '#ffb060'); box(g, -19, -22, 38, 7, '#ffd23c'); canvasText(g, 'FREE!', -14, -22, '#8f241c');
    if (pose === 'hurt' || pose === 'die1') { for (const x of [-9, 8]) { line(g, [x - 3, -10, x + 3, -4], 2, '#17131c'); line(g, [x + 3, -10, x - 3, -4], 2, '#17131c'); } }
    else { ell(g, -9, -7, 5, up ? 6 : 5, '#ffffff'); ell(g, 8, -7, 5, up ? 6 : 5, '#ffffff'); ell(g, -8, -6, 2, 2.4, '#17131c'); ell(g, 9, -6, 2, 2.4, '#17131c'); line(g, [-15, -14, -5, -11], 2, '#8f241c'); line(g, [14, -14, 4, -11], 2, '#8f241c'); }
    box(g, -15, 3, 30, up ? 11 : 7, '#17131c'); box(g, -13, 5, up ? 26 : 20, up ? 7 : 3, up ? RED : GRN); canvasText(g, up ? '99%' : '', -8, 5, '#17131c');
    g.restore();
  });
  // Service Account: nobody's face, everybody's keys.
  const svc = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') { const fl = pose === 'dead'; g.save(); g.translate(32, fl ? 58 : 52); g.rotate(fl ? 1.57 : 1.1); box(g, -5, -20, fl ? 9 : 14, 40, '#8d939c'); box(g, -4, -19, fl ? 7 : 12, 38, '#d8dde2'); g.restore(); ell(g, 14, 60, 5, 2, AMB); ell(g, 50, 61, 4, 1.6, AMB); return; }
    const bob = pose === 'a' ? -1.5 : pose === 'b' ? 1.5 : 0, drop = pose === 'die1' ? 12 : 0, up = pose === 'atk';
    ell(g, 32, 61, 14, 2.5, '#00000066');
    line(g, [24, 6, 32, 14 + bob, 40, 6], 2, '#2f6fd0');
    g.save(); g.translate(32, 34 + bob + drop); g.rotate(pose === 'hurt' ? 0.2 : pose === 'die1' ? -0.4 : 0);
    box(g, -17, -22, 34, 44, '#6a7c8c'); box(g, -15, -20, 30, 40, '#d8dde2'); box(g, -15, -20, 30, 6, '#2f6fd0'); box(g, -4, -24, 8, 4, '#3d4a56');
    box(g, -11, -11, 22, 20, '#aab4be'); ell(g, 0, -4, 5, 5, '#6a7c8c'); g.fillStyle = '#6a7c8c'; g.beginPath(); g.ellipse(0, 9, 9, 8, 0, Math.PI, 0); g.fill();
    if (pose === 'hurt' || pose === 'die1') { line(g, [-3, -6, 3, -2], 1.5, RED); line(g, [3, -6, -3, -2], 1.5, RED); } else { box(g, -3, -5, 2, 2, up ? RED : '#17131c'); box(g, 1, -5, 2, 2, up ? RED : '#17131c'); }
    box(g, -11, 12, 22, 2, '#6a7c8c'); box(g, -11, 15, 14, 2, '#6a7c8c');
    g.restore();
    const kx = up ? 52 : 50, ky = (up ? 14 : 40) + bob + drop; line(g, [46, 34 + bob + drop, kx, ky], 3, '#3d4a56');
    g.strokeStyle = AMB; g.lineWidth = 2; g.beginPath(); g.arc(kx, ky + 5, 5, 0, 6.3); g.stroke();
    for (const a of [0.3, 1.2, 2.1]) { line(g, [kx + Math.cos(a) * 5, ky + 5 + Math.sin(a) * 5, kx + Math.cos(a) * 12, ky + 5 + Math.sin(a) * 12], 2, '#ffd23c'); }
    line(g, [18, 34 + bob + drop, 12, 44 + bob + drop], 3, '#3d4a56');
  });
  // Global Admin: a crown, a cape and standing access to everything.
  const admin = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') { const fl = pose === 'dead'; poly(g, [6, 62, 58, 62, 52, fl ? 56 : 48, 12, fl ? 56 : 48], '#5a1410'); box(g, 18, fl ? 53 : 42, 28, fl ? 6 : 12, '#11161c'); poly(g, [44, 60, 58, 60, 58, 52, 54, 56, 51, 51, 48, 56, 44, 52], '#ffd23c'); box(g, 26, fl ? 55 : 46, 12, 2, '#3a0a08'); return; }
    const bob = pose === 'a' ? -2 : pose === 'b' ? 2 : 0, drop = pose === 'die1' ? 10 : 0, up = pose === 'atk';
    ell(g, 32, 61, 15, 2.6, '#00000066');
    poly(g, [14, 22 + bob + drop, 50, 22 + bob + drop, 58, 58, 44, 52, 32, 58, 20, 52, 6, 58], '#8f241c'); poly(g, [18, 24 + bob + drop, 46, 24 + bob + drop, 50, 50, 32, 54, 14, 50], '#5a1410');
    g.save(); g.translate(32, 30 + bob + drop); g.rotate(pose === 'hurt' ? -0.18 : pose === 'die1' ? 0.3 : 0);
    box(g, -16, -14, 32, 30, '#06090c'); box(g, -14, -12, 28, 26, '#1c242c'); box(g, -14, -12, 28, 2, '#3d4a56'); for (let y = 6; y < 13; y += 3) box(g, -11, y, 22, 1, '#06090c');
    if (pose === 'hurt' || pose === 'die1') { box(g, -9, -5, 18, 3, '#5a1410'); } else { box(g, -11, -7, 22, 8, '#06090c'); ell(g, up ? 0 : bob * 2, -3, up ? 5 : 3.4, up ? 4 : 3, RED); ell(g, up ? 0 : bob * 2, -3, 1.4, 1.4, '#ffd0c8'); }
    poly(g, [-15, -14, -15, -26, -8, -19, 0, -29, 8, -19, 15, -26, 15, -14], '#ffd23c'); box(g, -15, -17, 30, 3, '#c8960c'); for (const x of [-15, 0, 15]) ell(g, x, x ? -26 : -29, 2, 2, x ? '#7fe0ff' : RED);
    g.restore();
    line(g, [16, 30 + bob + drop, 8, up ? 16 : 40], 4, '#11161c'); line(g, [48, 30 + bob + drop, 56, up ? 16 : 40], 4, '#11161c');
    if (up) { poly(g, [8, 6, 13, 12, 8, 18, 3, 12], RED); poly(g, [56, 6, 61, 12, 56, 18, 51, 12], RED); }
  });
  // The Retainer: the invoice itself, nine thousand a month, due on receipt.
  const msp = (name, pose) => spr(name, (g) => {
    if (pose === 'dead' || pose === 'die2') { const fl = pose === 'dead'; for (let k = 0; k < (fl ? 4 : 3); k++) { g.save(); g.translate(14 + k * 12, fl ? 58 : 52 - k * 2); g.rotate(k * 0.9 - 0.6); box(g, -9, -4, 18, fl ? 6 : 12, '#f6f2e6'); box(g, -7, -2, 10, 1, '#8d8a80'); g.restore(); } canvasText(g, 'VOID', 20, fl ? 54 : 46, RED); return; }
    const step = pose === 'a' ? 1 : pose === 'b' ? -1 : 0, drop = pose === 'die1' ? 8 : 0, up = pose === 'atk';
    line(g, [24, 54, 22 - step * 3, 60], 4, '#17131c'); line(g, [40, 54, 42 + step * 3, 60], 4, '#17131c'); ell(g, 20 - step * 4, 61, 5, 2.4, '#17131c'); ell(g, 44 + step * 4, 61, 5, 2.4, '#17131c');
    line(g, [12, 26 + drop, 4, up ? 10 : 36 + step * 2], 3.5, '#17131c'); line(g, [52, 26 + drop, 60, up ? 10 : 36 - step * 2], 3.5, '#17131c');
    if (up) { line(g, [60, 10, 62, 0], 2.5, '#2f6fd0'); poly(g, [0, 4, 9, 6, 7, 16, -1, 13], '#f6f2e6'); } else { ell(g, 4, 37 + step * 2, 3, 3, '#f6f2e6'); ell(g, 60, 37 - step * 2, 3, 3, '#f6f2e6'); }
    g.save(); g.translate(32, 28 + drop); g.rotate(pose === 'hurt' ? 0.14 : pose === 'die1' ? -0.3 : 0);
    poly(g, [-20, -26, 14, -26, 20, -20, 20, 28, -20, 28], '#c9c4b4'); poly(g, [-18, -24, 13, -24, 18, -19, 18, 26, -18, 26], '#f6f2e6'); poly(g, [13, -24, 13, -19, 18, -19], '#c9c4b4');
    canvasText(g, 'INVOICE', -17, -23, '#17131c', 1);
    if (pose === 'hurt' || pose === 'die1') { for (const x of [-8, 7]) { line(g, [x - 3, -12, x + 3, -6], 2, '#17131c'); line(g, [x + 3, -12, x - 3, -6], 2, '#17131c'); } }
    else { ell(g, -8, -9, 4.5, 4, '#ffffff'); ell(g, 7, -9, 4.5, 4, '#ffffff'); ell(g, -7, -8.5, 1.8, 2, up ? RED : '#17131c'); ell(g, 8, -8.5, 1.8, 2, up ? RED : '#17131c'); line(g, [-14, -15, -4, -12], 2.2, '#17131c'); line(g, [13, -15, 3, -12], 2.2, '#17131c'); box(g, -13, -9, 26, 1, '#8d8a8055'); }
    box(g, -12, -2, 24, up ? 8 : 4, '#17131c'); for (let x = -11; x < 11; x += 4) { box(g, x, -2, 2, 2, '#ffffff'); if (up) box(g, x + 2, 4, 2, 2, '#ffffff'); }
    box(g, -15, 9, 30, 1, '#17131c'); canvasText(g, '$9000', -14, 12, '#c23a2e', 1); canvasText(g, '/MO', -1, 20, '#c23a2e', 1); poly(g, [-4, 26, 4, 26, 2, 36, 0, 40, -2, 36], '#8f241c');
    g.restore();
  });
  for (const [fn, n] of [[agent, 'agent'], [svc, 'svc'], [admin, 'admin'], [msp, 'msp']]) { fn(n + 'A', 'a'); fn(n + 'B', 'b'); fn(n + 'Atk', 'atk'); fn(n + 'Hurt', 'hurt'); fn(n + 'Die1', 'die1'); fn(n + 'Die2', 'die2'); fn(n + 'Dead', 'dead'); }

  // ---- projectiles ----
  for (const i of [0, 1]) spr('keyp' + i, (g) => { g.save(); g.translate(32, 32); g.rotate(i * 1.57 + 0.4); g.strokeStyle = '#ffd23c'; g.lineWidth = 7; g.beginPath(); g.arc(-12, 0, 10, 0, 6.3); g.stroke(); box(g, -3, -3, 30, 7, '#ffd23c'); box(g, 16, 4, 5, 9, '#ffd23c'); box(g, 23, 4, 4, 6, '#ffd23c'); box(g, -3, -3, 30, 2, '#fff2a8'); g.restore(); });
  for (const i of [0, 1]) spr('token' + i, (g) => { g.save(); g.translate(32, 32); g.rotate(i * 0.785); poly(g, [0, -22, 22, 0, 0, 22, -22, 0], '#8f241c'); poly(g, [0, -16, 16, 0, 0, 16, -16, 0], RED); poly(g, [0, -16, 16, 0, 0, 0], '#ff8a80'); g.restore(); canvasText(g, '*', 26, 22, '#ffffff', 2); });
  for (const i of [0, 1]) spr('page' + i, (g) => { g.save(); g.translate(32, 32); g.rotate(i ? 0.5 : -0.4); box(g, -17, -22, 34, 44, '#c9c4b4'); box(g, -15, -20, 30, 40, '#f6f2e6'); canvasText(g, 'DUE', -9, -17, '#c23a2e', 1); for (let y = -6; y < 14; y += 5) box(g, -11, y, 22 - ((y + 6) % 3) * 3, 2, '#8d8a80'); g.restore(); });
  for (const i of [0, 1]) spr('bolt' + i, (g) => { ell(g, 32, 32, 20, 20, '#0a5a2866'); ell(g, 32, 32, 13 + i * 3, 13 + i * 3, GRD); ell(g, 32, 32, 9, 9, GRN); ell(g, 30, 30, 4, 4, '#d0ffd8'); if (i) { line(g, [10, 32, 54, 32], 2, GRN); line(g, [32, 10, 32, 54], 2, GRN); } });

  // ---- pickups ----
  spr('drink', (g) => { ell(g, 32, 60, 14, 3, '#00000066'); box(g, 21, 16, 22, 44, '#0b1014'); box(g, 22, 18, 20, 40, '#1a8a4a'); box(g, 22, 18, 5, 40, '#40e060'); box(g, 37, 18, 5, 40, '#0f5a30'); ell(g, 32, 17, 11, 3, '#c9d2da'); ell(g, 32, 17, 8, 2, '#6a7c8c'); poly(g, [30, 26, 38, 26, 33, 36, 37, 36, 28, 52, 31, 40, 27, 40], '#ffd23c'); });
  for (const i of [0, 1]) spr('tokens' + i, (g) => { ell(g, 32, 60, 22, 4, '#00000066'); box(g, 10, 30, 44, 30, '#0b1014'); box(g, 12, 32, 40, 26, '#27333f'); box(g, 12, 32, 40, 3, '#4a5c6c'); for (let k = 0; k < 4; k++) { box(g, 15 + k * 9, 38, 7, 16, '#06090c'); box(g, 16 + k * 9, 39 + (i === k % 2 ? 0 : 6), 5, 14 - (i === k % 2 ? 0 : 6), GRN); } box(g, 22, 24, 20, 7, '#3d4a56'); canvasText(g, 'API', 23, 24, AMB); });
  for (const i of [0, 1]) spr('badge' + i, (g) => { g.save(); g.translate(32, 38); g.rotate(i ? 0.12 : -0.12); box(g, -15, -20, 30, 40, '#0b1014'); box(g, -13, -18, 26, 36, '#e8b020'); box(g, -13, -18, 26, 8, '#8f241c'); canvasText(g, 'ADM', -8, -18, '#ffffff'); box(g, -8, -6, 16, 14, '#fff2a8'); ell(g, 0, -1, 3.5, 3.5, '#8a6a10'); g.fillStyle = '#8a6a10'; g.beginPath(); g.ellipse(0, 8, 6, 5, 0, Math.PI, 0); g.fill(); box(g, -9, 12, 18, 2, '#8a6a10'); box(g, -3, -24, 6, 6, '#c9d2da'); g.restore(); line(g, [32, 14, 24, 2], 2, RED); line(g, [32, 14, 40, 2], 2, RED); if (i) { box(g, 52, 18, 2, 8, '#ffffff'); box(g, 49, 21, 8, 2, '#ffffff'); } });
  for (const i of [0, 1]) spr('script' + i, (g) => { ell(g, 32, 60, 20, 4, '#00000066'); box(g, 12, 12, 40, 44, '#0b1014'); box(g, 14, 14, 36, 40, '#2f6fd0'); box(g, 20, 14, 22, 12, '#c9d2da'); box(g, 34, 16, 5, 8, '#2f6fd0'); box(g, 18, 32, 28, 20, '#f6f2e6'); canvasText(g, '.PS1', 20, 34, '#17131c'); canvasText(g, 'RUN', 23, 43, '#14803a'); if (i) { box(g, 6, 8, 2, 10, '#d0ffd8'); box(g, 2, 12, 10, 2, '#d0ffd8'); box(g, 55, 40, 2, 8, '#d0ffd8'); box(g, 52, 43, 8, 2, '#d0ffd8'); } });
  for (const i of [0, 1]) spr('snap' + i, (g) => { ell(g, 32, 60, 18, 4, '#00000066'); ell(g, 32, 36, 21, 21, '#0b1014'); ell(g, 32, 36, 18, 18, '#f6f2e6'); ell(g, 32, 36, 15, 15, '#ffffff'); box(g, 28, 9, 8, 7, '#6a7c8c'); box(g, 25, 6, 14, 4, '#c9d2da'); for (let k = 0; k < 12; k++) { const a = k * 0.5236; box(g, 31.5 + Math.cos(a) * 13, 35.5 + Math.sin(a) * 13, 1.5, 1.5, '#17131c'); } line(g, [32, 36, 32, 25], 2, '#17131c'); line(g, [32, 36, i ? 40 : 38, i ? 40 : 43], 2, RED); canvasText(g, '+', 44, 8, GRN, 2); });
  const cart = (name, col, emblem, i) => spr(name + i, (g) => {
    ell(g, 32, 60, 18, 4, '#00000066'); poly(g, [14, 10, 44, 10, 50, 16, 50, 56, 14, 56], '#0b1014'); poly(g, [16, 12, 43, 12, 48, 17, 48, 54, 16, 54], col); poly(g, [16, 12, 22, 12, 22, 54, 16, 54], '#ffffff44');
    box(g, 21, 18, 22, 22, '#f6f2e6'); emblem(g); box(g, 21, 44, 22, 7, '#0b1014'); for (let x = 23; x < 42; x += 3) box(g, x, 46, 1, 3, AMB);
    if (i) { box(g, 7, 8, 2, 10, '#ffffff'); box(g, 3, 12, 10, 2, '#ffffff'); box(g, 55, 36, 2, 8, '#ffffff'); box(g, 52, 39, 8, 2, '#ffffff'); } else { box(g, 54, 8, 2, 8, '#ffffff'); box(g, 51, 11, 8, 2, '#ffffff'); }
  });
  for (const i of [0, 1]) {
    cart('artA', '#1e6a34', (g) => { poly(g, [32, 20, 40, 23, 40, 30, 32, 38, 24, 30, 24, 23], '#14803a'); ell(g, 32, 28, 3, 3, '#f6f2e6'); ell(g, 32, 28, 1.2, 1.2, '#17131c'); }, i);
    cart('artB', '#2f6fd0', (g) => { poly(g, [23, 22, 41, 22, 41, 27, 32, 33, 23, 27], '#2f6fd0'); poly(g, [28, 28, 36, 28, 36, 33, 32, 38, 28, 33], '#14803a'); }, i);
    cart('artC', '#a3541e', (g) => { box(g, 24, 20, 10, 18, '#a3541e'); box(g, 25, 21, 8, 16, '#17131c'); line(g, [31, 29, 40, 29], 2, '#14803a'); poly(g, [38, 25, 43, 29, 38, 33], '#14803a'); }, i);
  }

  // ---- props ----
  spr('crate', (g) => { for (const [x, y, w, hh, c] of [[8, 34, 30, 28, '#6a5a3a'], [32, 40, 24, 22, '#5a4c30'], [16, 12, 28, 23, '#7a6844']]) { box(g, x, y, w, hh, '#2a2214'); box(g, x + 2, y + 2, w - 4, hh - 4, c); box(g, x + 2, y + 2, w - 4, 2, '#ffffff22'); box(g, x + w / 2 - 3, y + 2, 6, hh - 4, '#c9b890'); box(g, x + 5, y + hh - 9, 8, 5, '#f6f2e6'); } canvasText(g, 'RMA', 20, 16, '#2a2214'); });
  spr('column', (g) => { box(g, 22, 0, 20, 64, '#0b1014'); ['#2f6fd0', '#d8a020', '#c85a1e', '#8d939c'].forEach((c, i) => { box(g, 24 + i * 4, 0, 3, 64, c); box(g, 24 + i * 4, 0, 1, 64, '#ffffff33'); }); for (const y of [8, 30, 52]) { box(g, 19, y, 26, 5, '#3d4a56'); box(g, 19, y, 26, 1, '#6a7c8c'); } box(g, 16, 59, 32, 5, '#1c242c'); });
  for (const i of [0, 1]) spr('console' + i, (g) => { box(g, 6, 38, 52, 6, '#3d4a56'); box(g, 6, 38, 52, 1, '#6a7c8c'); box(g, 9, 44, 5, 20, '#1c242c'); box(g, 50, 44, 5, 20, '#1c242c'); box(g, 14, 44, 36, 12, '#27333f'); box(g, 12, 8, 40, 26, '#0b1014'); box(g, 14, 10, 36, 22, '#03140c'); for (let y = 13; y < 30; y += 3) box(g, 16, y, 8 + ((y * 7 + i * 5) % 22), 1, y === 13 + i * 9 ? AMB : GRN); box(g, 28, 34, 8, 4, '#1c242c'); box(g, 14, 35, 12, 3, '#6a7c8c'); box(g, 40, 30, 8, 8, '#f6f2e6'); box(g, 41, 28, 6, 2, '#5a341c'); });
  for (const i of [0, 1]) spr('beacon' + i, (g) => { ell(g, 32, 61, 9, 2.4, '#06090c'); box(g, 31, 26, 2, 35, '#3d4a56'); box(g, 25, 22, 14, 5, '#1c242c'); ell(g, 32, 16, 9, 9, i ? '#8f241c' : RED); ell(g, 32, 16, 6, 6, i ? RED : '#ff8a80'); if (!i) { ell(g, 29, 13, 2, 2, '#ffffff'); poly(g, [41, 16, 62, 8, 62, 24], '#ff3b3055'); poly(g, [23, 16, 2, 8, 2, 24], '#ff3b3055'); } });

  // ---- effects ----
  [6, 11, 15].forEach((rad, i) => spr('zap' + i, (g) => { const q = rng(9 + i); for (let k = 0; k < 8; k++) { const a = q() * 6.28; line(g, [32, 32, 32 + Math.cos(a) * rad * 1.6, 32 + Math.sin(a) * rad * 1.6], 2, k % 2 ? GRN : '#d0ffd8'); } ell(g, 32, 32, rad * 0.6, rad * 0.6, '#d0ffd8'); }));
  [7, 12, 17].forEach((rad, i) => spr('puff' + i, (g) => { const q = rng(31 + i); for (let k = 0; k < 7; k++) { const a = q() * 6.28, d = q() * rad; ell(g, 32 + Math.cos(a) * d, 32 + Math.sin(a) * d, rad * 0.5, rad * 0.5, k % 2 ? '#6a7c8c' : '#3d4a56'); } }));
  for (const i of [0, 1]) spr('rev' + i, (g) => { box(g, 4, 22, 56, 20, '#03140c'); g.strokeStyle = GRN; g.lineWidth = 2; g.strokeRect(5, 23, 54, 18); canvasText(g, 'REVOKED', 12, 28, GRN, 1); if (i) { g.globalCompositeOperation = 'destination-out'; const q = rng(5); for (let k = 0; k < 150; k++) g.fillRect(4 + q() * 56, 22 + q() * 20, 2, 2); } });

  // ---- the Revoker: a handheld terminal that fires revocations ----
  const gun = (dy, flash) => art(140, 104, (g) => {
    g.save(); g.translate(70, 104 + dy);
    if (flash) { ell(g, -4, -86, 22, 16, '#40e06055'); ell(g, -4, -86, 13, 9, GRN); ell(g, -4, -86, 6, 4, '#d0ffd8'); }
    poly(g, [-14, -84, 6, -84, 9, -62, -17, -62], '#0b1014'); poly(g, [-11, -82, 3, -82, 5, -64, -13, -64], '#27333f'); box(g, -8, -86, 8, 4, flash ? '#d0ffd8' : GRD);
    poly(g, [-30, -64, 22, -64, 30, -20, -38, -20], '#0b1014'); poly(g, [-27, -61, 19, -61, 26, -23, -34, -23], '#35424e'); poly(g, [-27, -61, 19, -61, 20, -57, -28, -57], '#52616f');
    poly(g, [-22, -54, 14, -54, 18, -32, -26, -32], '#03140c'); canvasText(g, 'KILL', -20, -52, GRN, 1); canvasText(g, '-9', 6, -52, flash ? '#d0ffd8' : AMB, 1); canvasText(g, flash ? 'REVOKE' : 'READY', -20, -42, flash ? '#d0ffd8' : GRD, 1);
    for (let k = 0; k < 4; k++) box(g, -24 + k * 6, -29, 4, 3, k === 0 ? RED : '#c9d2da');
    // hand
    poly(g, [8, -22, 34, -30, 54, 4, 16, 6], '#1c242c'); poly(g, [12, -20, 30, -26, 46, 4, 20, 5], '#27333f');
    for (let k = 0; k < 4; k++) ell(g, -30 + k * 9, -17 + k * 0.5, 5.4, 6.4, k % 2 ? '#c88a6c' : '#d99a7c');
    poly(g, [-36, -16, 4, -18, 20, -10, 22, 6, -30, 6], '#d99a7c'); ell(g, 14, -26, 6, 9, '#e6a888'); box(g, -36, 0, 62, 8, '#11161c'); box(g, -36, 0, 62, 2, GRD);
    g.restore();
  }, { bits: 5, outline: OUT });
  const weapon = [gun(0, false), gun(-4, true), gun(4, false)];

  const logo = art(260, 70, (g) => {
    canvasText(g, 'KILL -9', 6, 5, '#03140c', 6); canvasText(g, 'KILL -9', 3, 2, GRN, 6);
    g.globalCompositeOperation = 'source-atop'; for (let y = 2; y < 46; y += 3) { g.fillStyle = 'rgba(0,20,8,0.35)'; g.fillRect(0, y, 260, 1); } g.fillStyle = '#d0ffd8'; g.fillRect(0, 2, 260, 5); g.globalCompositeOperation = 'source-over';
    box(g, 4, 47, 104, 19, RED); canvasText(g, 'MSP EXIT', 9, 50, '#ffffff', 2); canvasText(g, 'CHANGE CK-051', 116, 49, AMB, 1); canvasText(g, 'WINDOW: 20:00', 116, 58, '#c9d2da', 1);
  }, { bits: 5, outline: OUT });
  const hud = art(W, H - VH, (g) => {
    box(g, 0, 0, W, 32, '#020806'); box(g, 0, 0, W, 1, GRN); box(g, 0, 1, W, 1, GRD); for (let y = 3; y < 32; y += 2) box(g, 0, y, W, 1, '#041009');
    for (const x of [64, 124, 186, 252]) box(g, x, 4, 1, 25, GRD);
    canvasText(g, 'UPTIME %', 5, 5, GRD); canvasText(g, 'TOKENS', 69, 5, GRD); canvasText(g, 'WINDOW', 129, 5, GRD); canvasText(g, 'GRANTS', 191, 5, GRD); canvasText(g, 'FINDINGS', 257, 5, GRD);
  }, { bits: 5 });
  const badgeIcon = art(10, 12, (g) => { box(g, 1, 1, 8, 10, '#e8b020'); box(g, 1, 1, 8, 3, '#8f241c'); box(g, 3, 6, 4, 3, '#fff2a8'); }, { bits: 5, outline: OUT });
  return { textures: T, sprites: S, weapon, logo, hud, badgeIcon };
}

// --- HUD: a terminal status line -----------------------------------------------------------------------------------------
const C = { grn: hex(GRN), dim: hex(GRD), amb: hex(AMB), red: hex(RED), dark: hex('#020806'), white: hex('#d0ffd8'), off: hex('#0a2a16') };
const ARTS = ['artA0', 'artB0', 'artC0'];
function drawHud(fb, sim, A, t) {
  const p = sim.player, y = VH; blit(fb, W, H, A.hud, 0, y);
  const hp = Math.ceil(p.hp), blink = ((t * 4) | 0) % 2 === 0;
  num(fb, W, H, hp, 58, y + 14, hp > 66 ? C.grn : hp > 33 ? C.amb : blink ? C.red : C.dim, 2);
  num(fb, W, H, p.ammo, 118, y + 14, p.ammo > 10 ? C.grn : blink ? C.red : C.dim, 2);
  const c = Math.ceil(sim.clock), cc = c > 300 ? C.grn : c > 120 ? C.amb : blink ? C.red : C.dim;
  num(fb, W, H, (c / 60) | 0, 152, y + 14, cc, 2); rect(fb, W, H, 154, y + 18, 2, 2, cc); rect(fb, W, H, 154, y + 24, 2, 2, cc); num(fb, W, H, c % 60, 183, y + 14, cc, 2, 0, 2);
  for (let i = 0; i < sim.switches.length; i++) {
    const x = 191 + i * 14, on = sim.switches[i].on; rect(fb, W, H, x, y + 15, 11, 11, on ? C.grn : C.off); frame(fb, W, H, x, y + 15, 11, 11, on ? C.grn : C.red);
    text(fb, W, H, on ? 'X' : '', x + 3, y + 17, C.dark);
  }
  if (p.keys > 0) blit(fb, W, H, A.badgeIcon, 238, y + 15);
  for (let i = 0; i < sim.artifactTotal; i++) {
    const x = 257 + i * 20; frame(fb, W, H, x, y + 14, 16, 14, C.dim);
    if (sim.artifacts[i]) blitScaled(fb, W, H, A.sprites[ARTS[i]], x + 1, y + 15, 14, 12); else text(fb, W, H, '?', x + 5, y + 17, C.dim);
  }
}
function drawLogo(fb, A, t) { blit(fb, W, H, A.logo, ((W - A.logo.w) >> 1) + (((t * 9) | 0) % 37 === 0 ? 2 : 0), 10); }

// --- sound ---------------------------------------------------------------------------------------------------------
function makeSfx(a) {
  const tone = (o) => a.tone(o), noise = (o) => a.noise(o); const s = {};
  s[EV.FIRE] = () => { tone({ freq: 880, type: 'square', dur: 0.05, vol: 0.09, slide: -520 }); noise({ dur: 0.03, vol: 0.06, filter: 'highpass', freq: 3000 }); };
  s[EV.DRY] = () => tone({ freq: 90, type: 'square', dur: 0.05, vol: 0.1 });
  s[EV.HIT] = (k) => { tone({ freq: 240 + k * 50, type: 'square', dur: 0.05, vol: 0.08, slide: -140 }); noise({ dur: 0.05, vol: 0.08, freq: 2200, q: 2 }); };
  s[EV.WALL] = () => noise({ dur: 0.04, vol: 0.06, freq: 3200, q: 2 });
  s[EV.PUFF] = () => noise({ dur: 0.07, vol: 0.06, freq: 700, q: 1 });
  s[EV.DIE] = (k) => { tone({ freq: 620 - k * 60, type: 'square', dur: 0.32, vol: 0.1, slide: -520 }); noise({ dur: 0.3, vol: 0.14, filter: 'lowpass', freq: 1600, slide: -1300 }); tone({ freq: 1320, type: 'square', dur: 0.04, vol: 0.05, at: 0.3 }); };
  s[EV.ALERT] = (k) => {
    if (k === 0) { tone({ freq: 660, type: 'square', dur: 0.06, vol: 0.08 }); tone({ freq: 830, type: 'square', dur: 0.1, vol: 0.08, at: 0.07 }); }
    else if (k === 1) for (let i = 0; i < 3; i++) noise({ dur: 0.03, vol: 0.12, freq: 4200, q: 6, at: i * 0.06 });
    else if (k === 2) { tone({ freq: 82, type: 'sawtooth', dur: 0.5, vol: 0.16, slide: 40 }); tone({ freq: 164, type: 'square', dur: 0.2, vol: 0.06, at: 0.25 }); }
    else { tone({ freq: 49, type: 'sawtooth', dur: 1, vol: 0.22, slide: 24 }); [311, 294, 277].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.2, vol: 0.07, at: 0.2 + i * 0.2 })); }
  };
  s[EV.ATTACK] = () => noise({ dur: 0.12, vol: 0.08, freq: 900, q: 0.8, slide: 1500 });
  s[EV.SHOOT] = (k) => { tone({ freq: k === 1 ? 1200 : 420, type: k === 1 ? 'triangle' : 'sawtooth', dur: 0.12, vol: 0.08, slide: k === 1 ? -500 : 200 }); };
  s[EV.HURT] = () => { tone({ freq: 96, type: 'sawtooth', dur: 0.2, vol: 0.26, slide: -40 }); noise({ dur: 0.12, vol: 0.2, freq: 500 }); };
  s[EV.PICKUP] = () => { tone({ freq: 784, type: 'square', dur: 0.05, vol: 0.08 }); tone({ freq: 1175, type: 'square', dur: 0.09, vol: 0.08, at: 0.05 }); };
  s[EV.FULL] = () => tone({ freq: 200, type: 'square', dur: 0.04, vol: 0.04 });
  s[EV.DOOR] = (secret) => { noise({ dur: secret ? 1.1 : 0.42, vol: 0.14, filter: 'lowpass', freq: secret ? 300 : 800, slide: 500 }); tone({ freq: 55, type: 'sawtooth', dur: 0.4, vol: 0.08, slide: 30 }); tone({ freq: 70, type: 'square', dur: 0.06, vol: 0.14, at: secret ? 1 : 0.4 }); };
  s[EV.DOORCLOSE] = () => { noise({ dur: 0.4, vol: 0.1, filter: 'lowpass', freq: 1200, slide: -700 }); tone({ freq: 62, type: 'square', dur: 0.08, vol: 0.16, at: 0.38 }); };
  s[EV.LOCKED] = () => { tone({ freq: 220, type: 'square', dur: 0.08, vol: 0.1 }); tone({ freq: 185, type: 'square', dur: 0.16, vol: 0.1, at: 0.1 }); };
  s[EV.DENIED] = () => { tone({ freq: 196, type: 'sawtooth', dur: 0.1, vol: 0.1 }); tone({ freq: 147, type: 'sawtooth', dur: 0.2, vol: 0.1, at: 0.11 }); };
  s[EV.UNLOCK] = () => { [988, 1319, 1976].forEach((f, i) => tone({ freq: f, type: 'square', dur: 0.06, vol: 0.07, at: i * 0.06 })); noise({ dur: 0.05, vol: 0.2, freq: 1500, at: 0.24 }); };
  s[EV.SWITCH] = () => { noise({ dur: 0.05, vol: 0.2, freq: 1800 }); [523, 784, 1047, 1568].forEach((f, i) => tone({ freq: f, type: 'square', dur: i === 3 ? 0.4 : 0.08, vol: 0.09, at: 0.05 + i * 0.08 })); };
  s[EV.SECRET] = () => [330, 415, 494, 659, 988].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.45, vol: 0.1, at: i * 0.09 }));
  s[EV.ARTIFACT] = () => [392, 494, 587, 784, 988].forEach((f, i) => tone({ freq: f, type: 'square', dur: i === 4 ? 0.6 : 0.1, vol: 0.08, at: i * 0.08 }));
  s[EV.DEAD] = () => [220, 208, 196, 147, 98].forEach((f, i) => tone({ freq: f, type: 'sawtooth', dur: 0.3, vol: 0.1, at: i * 0.15 }));
  s[EV.STEP] = () => noise({ dur: 0.04, vol: 0.04, filter: 'bandpass', freq: 900, q: 3 });
  s.ui = (n) => (n === 0 ? tone({ freq: 880, type: 'square', dur: 0.02, vol: 0.05 }) : n === 1 ? (tone({ freq: 660, type: 'square', dur: 0.04, vol: 0.07 }), tone({ freq: 1320, type: 'square', dur: 0.07, vol: 0.07, at: 0.04 })) : tone({ freq: 130, type: 'square', dur: 0.08, vol: 0.06 }));
  s.start = () => { tone({ freq: 82, type: 'sawtooth', dur: 0.5, vol: 0.14, slide: 82 }); tone({ freq: 660, type: 'square', dur: 0.08, vol: 0.06, at: 0.4 }); };
  s.win = () => [392, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone({ freq: f, type: 'square', dur: i === 6 ? 0.8 : 0.1, vol: 0.09, at: i * 0.1 }));
  s.lose = () => tone({ freq: 73, type: 'sawtooth', dur: 1.1, vol: 0.14, slide: -36 });
  return s;
}

// Driving sixteenth-note pulse in E phrygian with a klaxon-ish lead. Original.
const N = (m) => 440 * Math.pow(2, (m - 69) / 12);
const ROOT = [40, 40, 41, 40, 40, 40, 43, 41];
const ARP = [0, 12, 7, 12, 1, 12, 7, 13];
const LEAD = { 0: 76, 6: 77, 12: 76, 16: 72, 22: 74, 28: 71, 32: 76, 38: 79, 44: 77, 48: 76, 52: 74, 56: 72, 60: 71 };
const music = {
  bpm: 132,
  step(i, at, a, vol) {
    const s = i % 64, bar = (i >> 4) % 8, root = ROOT[bar];
    if (s % 2 === 0) a.tone({ freq: N(root), type: 'sawtooth', dur: 0.09, vol: (s % 4 === 0 ? 0.06 : 0.035) * vol, at });
    if (s % 4 === 0) a.tone({ freq: 60, type: 'sine', dur: 0.1, vol: 0.12 * vol, slide: -30, at });
    if (s % 4 === 2) a.noise({ dur: 0.02, vol: 0.02 * vol, filter: 'highpass', freq: 7000, at });
    if (s % 8 === 4) a.noise({ dur: 0.07, vol: 0.035 * vol, freq: 1800, q: 0.7, at });
    if (((i >> 6) & 1) === 1) a.tone({ freq: N(root + 24 + ARP[s % 8]), type: 'square', dur: 0.05, vol: 0.014 * vol, at });
    const l = LEAD[s]; if (l && ((i >> 6) % 4) >= 2) a.tone({ freq: N(l), type: 'triangle', dur: 0.2, vol: 0.03 * vol, at });
  },
};

const ui = {
  text: hex('#c8f8d0'), dim: hex('#3f8a56'), accent: hex(GRN), shadow: hex('#010403'), panel: hex('#03100a'), edge: hex(GRN), edge2: hex(GRD),
  sel: hex(GRN), selText: hex('#03140c'), good: hex(GRN), bad: hex(RED), cross: hex('#d0ffd8'), hurt: hex('#c8140a'), pick: hex('#a0ffb0'), msg: hex(AMB),
};

export const episode = {
  id: 'kill9', title: 'Kill -9: MSP Exit', icon: 'kill9', projectId: 'CK-051',
  artifacts: ['CK-050', 'CK-052', 'CK-084'], artifactSprites: ARTS,
  difficulties: ['HELPDESK', 'SYSADMIN', 'ON CALL'],
  level, kinds, textures, sprites, jamb: 'jamb',
  weapon: { type: 'proj', proj: 'bolt', speed: 17, cooldown: 0.17, cooldownUp: 0.1, dmg: [7, 11], meleeRange: 1.3, startAmmo: 90, maxAmmo: 200, animTime: 0.12, hitFx: 'zap', wallFx: 'zap' },
  puffFx: 'puff', fog: hex('#03080a') & 0xffffff, fogDist: 11, spriteLight: 64, glowTextures: ['sw', 'swOn', 'exit'],
  weaponFrame: (p) => (p.fireAnim < 0 ? 0 : p.fireAnim < 0.05 ? 1 : 2), weaponX: 30, weaponH: 98,
  mapColors: { wall: hex('#1f5a34'), floor: hex('#06140c'), door: hex(AMB), locked: hex(RED), exit: hex('#d0ffd8'), sw: hex(RED), swOn: hex(GRN), you: hex('#ffffff') },
  ui, makeArt, makeSfx, drawHud, drawLogo, music,
  strings: {
    tagline: 'REVOKE THREE GRANTS. FILE THE REVIEW. GO HOME.',
    credit: '(C) 1995 CHADSOFT. BASED ON A REAL TUESDAY: CK-051',
    noBest: 'NO TENANTS RECLAIMED YET',
    start: 'CHANGE WINDOW OPEN. THREE GRANTS TO REVOKE.',
    locked: 'IDENTITY VAULT. ADMIN BADGE REQUIRED.', unlocked: 'BADGE ACCEPTED. THEY NEVER DISABLED IT.', secret: 'THE BREAK-GLASS CACHE. SOMEBODY DOCUMENTED NOTHING.',
    secretHint: 'ONE RACK ON THIS WALL IS DEAD. (E)',
    health: 'ENERGY DRINK. UPTIME RESTORED.', ammo: 'API TOKENS. THE REVOKER IS FED.', key: 'A GLOBAL ADMIN BADGE. STILL ACTIVE. OF COURSE.', upgrade: 'REVOKE-ALL.PS1 LOADED. FASTER, HARDER.',
    time: 'CHANGE WINDOW EXTENDED 2:30.', full: 'ALREADY FULL.',
    needSwitches: 'NOT YET. A GRANT IS STILL ACTIVE SOMEWHERE.', switched: 'GRANT REVOKED.',
    switches: ['MAILBOX DELEGATIONS REVOKED. LOGGED.', 'GLOBAL ADMIN ROLES REVOKED. LOGGED.', 'PARTNER RELATIONSHIP REMOVED. LOGGED.'],
    cardHead: 'FINDING ATTACHED', missing: '??? NOT IN THE REPORT', pauseSub: 'THE CLOCK IS PAUSED. THE INVOICE IS NOT.',
    deadTitle: 'KILLED', deadSub: 'THE MSP RESET YOUR PASSWORD FOR YOU.', timeTitle: 'WINDOW CLOSED', timeSub: 'THAT WILL BE ANOTHER $9,000.',
    winTitle: 'TENANT RECLAIMED', winSub: 'ACCESS REVIEW FILED. THE RETAINER IS VOID.', winHint: 'FINDINGS IN YOUR REPORT: REAL WORK, OPEN IT',
    killsLabel: 'ACCESS REVOKED', artLabel: 'FINDINGS',
    help: [
      ['MOVE', 'W S OR UP / DOWN'], ['TURN', 'LEFT / RIGHT, OR HOLD Q / E'], ['STRAFE', 'A / D'], ['REVOKE', 'HOLD SPACE (OR CTRL, OR CLICK)'],
      ['USE / OPEN', 'TAP E, F OR ENTER'], ['MAP', 'M'], ['PAUSE', 'ESC'], ['MOUSE LOOK', 'CLICK THE VIEW, ESC FREES IT'], '',
      'THE MSP COSTS $9,000 A MONTH AND STILL HOLDS', 'THE KEYS. YOU HAVE ONE CHANGE WINDOW TO TAKE THE',
      'TENANT BACK. FIND THE THREE RED GRANT TERMINALS', 'AND REVOKE THEM (E). THE VAULT NEEDS A BADGE.', 'THEN FILE THE ACCESS REVIEW AT THE CONSOLE WHERE',
      'YOU STARTED. THREE FINDINGS ARE LYING AROUND:', 'EACH IS A REAL WORK. WATCH THE WINDOW CLOCK.',
    ],
    about: ['Kill -9: MSP Exit. An original server-room crawl by Chadsoft: revoke every standing grant before the change window closes.',
      'It is based on a real job. The actual tenant reclamation took about twenty minutes and involved far fewer invoices with teeth.'],
  },
};
