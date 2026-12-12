// Deterministic headless playthrough of the first-person games' simulation (no DOM, no rendering).
//
//   node devtools/tests/fps-sim.test.mjs [slopcop|kill9] [--verbose]
//
// Checks the level data (32-column rows, every door has a frame, everything the player needs is reachable) and then
// lets a simple bot play each difficulty: it pathfinds to the key, the switches, the artifacts and the exit, fights
// what it sees, and reports time, health and ammunition so the level can be tuned. Exit code 1 on any failure.
import { createSim, MAPW, MAPH, TYPE, ST } from '../../site/src/games/fps-sim.js';

const which = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'slopcop';
const verbose = process.argv.includes('--verbose');
const { episode: ep } = await import(`../../site/src/games/${which}.js`);
let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.log('FAIL ' + msg); } else if (verbose) console.log('ok   ' + msg); };

// --- static checks ---------------------------------------------------------------------------------------------
ep.level.rows.forEach((r, y) => check(r.length === MAPW, `row ${y} is ${r.length} columns (want ${MAPW})`));
check(ep.level.rows.length <= MAPH, `${ep.level.rows.length} rows (max ${MAPH})`);
for (const row of ep.level.rows) for (const c of row) check(c === '#' || c === '.' || ep.level.legend[c], `legend has "${c}"`);

function bfs(sim, sx, sy, pass) {
  const d = new Int16Array(MAPW * MAPH).fill(-1), prev = new Int16Array(MAPW * MAPH).fill(-1), q = [sy * MAPW + sx]; d[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % MAPW, y = (i / MAPW) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= MAPW || ny >= MAPH) continue; const j = ny * MAPW + nx;
      if (d[j] >= 0 || !pass(j)) continue; d[j] = d[i] + 1; prev[j] = i; q.push(j);
    }
  }
  return { d, prev };
}
const passAll = (sim) => (j) => !sim.wallTex[j] && !sim.blockMap[j];
const passNow = (sim) => (j) => { if (sim.wallTex[j] || sim.blockMap[j]) return false; const di = sim.doorIdx[j]; if (di < 0) return true; const d = sim.doors[di]; return d.open > 0.75 || (!d.secret && (!d.locked || sim.player.keys > 0)); };

{
  const sim = createSim(ep, { difficulty: 1 });
  const { d } = bfs(sim, sim.player.x | 0, sim.player.y | 0, passAll(sim));
  for (const e of sim.ents) if (e.active && (e.type === TYPE.PICKUP || e.type === TYPE.ENEMY)) check(d[(e.y | 0) * MAPW + (e.x | 0)] >= 0, `${e.k.name} at ${e.x | 0},${e.y | 0} is reachable`);
  for (const door of sim.doors) check(sim.wallTex[door.vert ? door.i - MAPW : door.i - 1] && sim.wallTex[door.vert ? door.i + MAPW : door.i + 1], `door at ${door.x},${door.y} sits in a frame`);
  let exits = 0; for (let i = 0; i < MAPW * MAPH; i++) if (sim.special[i] === 1) { exits++; check([1, -1, MAPW, -MAPW].some((o) => d[i + o] >= 0), 'exit can be reached'); }
  check(exits >= 1, 'level has an exit');
  check(sim.artifactTotal === 3, `three artifacts (found ${sim.artifactTotal})`);
  check(sim.secretTotal >= 1, 'level has a secret');
  console.log(`${ep.title}: ${sim.killTotal} enemies, ${sim.doors.length} doors, ${sim.switches.length} switches, ${sim.artifactTotal} artifacts, ${sim.secretTotal} secret(s)`);
}

// --- bot -------------------------------------------------------------------------------------------------------
function play(difficulty, { explore = true, maxTime = 900 } = {}) {
  const sim = createSim(ep, { difficulty, seed: 95 }); const p = sim.player; const dt = 1 / 60;
  const inp = { fwd: 0, strafe: 0, turn: 0, look: 0, fire: false, use: false };
  let strafeT = 0, strafeDir = 1, minHp = 100, stuck = 0, lx = p.x, ly = p.y, hurtEvents = 0;
  const angTo = (x, y) => { let a = Math.atan2(y - p.y, x - p.x) - p.a; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const adjacentOpen = (i) => [1, -1, MAPW, -MAPW].map((o) => i + o).find((j) => !sim.wallTex[j] && !sim.blockMap[j] && sim.doorIdx[j] < 0);
  function target() {
    const { d } = bfs(sim, p.x | 0, p.y | 0, passNow(sim)); let best = null, bd = 1e9;
    const consider = (cell, w, kind, face) => { if (d[cell] >= 0 && d[cell] + w < bd) { bd = d[cell] + w; best = { cell, kind, face }; } };
    for (const e of sim.ents) {
      if (!e.active || e.type !== TYPE.PICKUP) continue; const cell = (e.y | 0) * MAPW + (e.x | 0); const g = e.k.give;
      if (g === 'key') consider(cell, -1000, 'key');
      else if (g === 'health') { if (p.hp < 55) consider(cell, -500, 'health'); else if (p.hp < 90 && explore) consider(cell, 40, 'health'); }
      else if (g === 'ammo') { if (p.ammo < 12) consider(cell, -400, 'ammo'); else if (p.ammo < 70 && explore) consider(cell, 30, 'ammo'); }
      else if (g === 'artifact') consider(cell, explore ? -200 : 300, 'artifact');
      else if (explore) consider(cell, 20, g);
    }
    for (const sw of sim.switches) if (!sw.on) { const c = adjacentOpen(sw.i); if (c != null) consider(c, -300, 'switch', sw.i); }
    if (best && bd < 200) return best;
    for (let i = 0; i < MAPW * MAPH; i++) if (sim.special[i] === 1 && sim.swLeft === 0) { const c = adjacentOpen(i); if (c != null) consider(c, 400, 'exit', i); }
    return best;
  }
  let goal = null, path = null, replan = 0;
  for (let n = 0; n < maxTime * 60 && !sim.over; n++) {
    inp.fwd = 0; inp.strafe = 0; inp.turn = 0; inp.fire = false; inp.use = false;
    if (sim.card >= 0) sim.card = -1;
    // nearest visible threat
    let foe = null, fd = 1e9;
    for (const e of sim.ents) { if (!e.active || e.type !== TYPE.ENEMY || e.st >= ST.DYING) continue; const dd = Math.hypot(e.x - p.x, e.y - p.y); if (dd < fd && dd < 11 && (e.st !== ST.IDLE || dd < 7) && sim.los(p.x, p.y, e.x, e.y)) { foe = e; fd = dd; } }
    if (foe) {
      const a = angTo(foe.x, foe.y); inp.turn = Math.max(-1, Math.min(1, a * 6));
      if (Math.abs(Math.sin(a)) * fd < 0.26 && Math.abs(a) < 0.5) inp.fire = true;
      strafeT -= dt; if (strafeT <= 0) { strafeT = 0.5 + ((n * 7) % 5) * 0.1; strafeDir = -strafeDir; }
      inp.strafe = strafeDir * (foe.k.ranged ? 1 : 0.4);
      inp.fwd = p.ammo <= 0 ? (fd > 1.1 ? 1 : 0) : fd < 2.2 ? -1 : fd > 6 ? 0.6 : 0;
    } else {
      if (--replan <= 0 || !goal) {
        replan = 30; goal = target();
        if (goal) { const { prev, d } = bfs(sim, p.x | 0, p.y | 0, passNow(sim)); path = []; let c = goal.cell; while (c >= 0 && d[c] > 0) { path.push(c); c = prev[c]; } path.reverse(); }
      }
      if (goal) {
        const here = (p.y | 0) * MAPW + (p.x | 0); while (path.length && path[0] === here) path.shift();
        const next = path.length ? path[0] : goal.face ?? goal.cell; const tx = (next % MAPW) + 0.5, ty = ((next / MAPW) | 0) + 0.5; const a = angTo(tx, ty);
        inp.turn = Math.max(-1, Math.min(1, a * 6)); if (Math.abs(a) < 0.5 && path.length) inp.fwd = 1;
        if (!path.length && goal.face != null) { if (Math.abs(a) < 0.15) inp.use = n % 20 === 0; } else if (!path.length) inp.fwd = 0.6;
        if (path.length && sim.doorIdx[path[0]] >= 0 && n % 15 === 0) inp.use = true;
      }
    }
    sim.step(dt, inp);
    for (let i = 0; i < sim.eventCount; i++) if (sim.eventType(i) === 8) hurtEvents++;
    minHp = Math.min(minHp, p.hp);
    if (n % 120 === 0) { if (Math.hypot(p.x - lx, p.y - ly) < 0.05 && !foe) stuck++; lx = p.x; ly = p.y; }
  }
  return { over: sim.over, time: sim.time, hp: Math.round(p.hp), minHp: Math.round(minHp), ammo: p.ammo, kills: p.kills, of: sim.killTotal, artifacts: sim.artifacts.filter(Boolean).length, secrets: sim.secrets, hurtEvents, stuck, shots: p.shots, clock: Math.round(sim.clock) };
}

for (const diff of [0, 1, 2]) {
  const r = play(diff);
  console.log(`${ep.difficulties[diff].padEnd(13)} ${JSON.stringify(r)}`);
  if (diff < 2) check(r.over === 'win', `bot finishes on ${ep.difficulties[diff]} (got ${r.over})`);
  if (diff === 1) { check(r.artifacts === 3, `bot collects all three artifacts (got ${r.artifacts})`); check(r.time > 60 && r.time < 420, `a thorough run takes 1 to 7 minutes (took ${r.time.toFixed(0)} s)`); }
}
const a = play(1), b = play(1);
check(a.time === b.time && a.hp === b.hp && a.shots === b.shots, 'simulation is deterministic');
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
