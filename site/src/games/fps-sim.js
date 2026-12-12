// Game logic for the Chadows 95 first-person games (Slop Cop 3D, Kill -9). Pure simulation: no DOM, no audio, no
// rendering, deterministic for a given seed and a fixed dt — so devtools/tests can play whole levels headlessly.
//
//   const sim = createSim(episode, { difficulty: 0 | 1 | 2, seed });
//   sim.step(dt, input)      input = { fwd, strafe, turn (each -1..1), look (radians), fire (held), use (edge) }
//   sim.events(i) / sim.eventCount   what happened during the last step (EV.* codes) — the game layer turns them into sound
//   sim.player, sim.ents, sim.doors, sim.wallTex / floorTex / ceilTex / light / doorIdx / seen (32x32 grids)
//
// An episode supplies: level { rows, legend, zones, base, startAngle, timeLimit? }, kinds, textures[], sprites[],
// weapon, strings. See slopcop.js for a complete one.
import { rng } from './pix.js';

export const MAPW = 32, MAPH = 32, MAPN = MAPW * MAPH;
export const ST = { IDLE: 0, CHASE: 1, WINDUP: 2, HURT: 3, DYING: 4, DEAD: 5 };
export const TYPE = { ENEMY: 0, PICKUP: 1, DECOR: 2, PROJ: 3, FX: 4 };
export const EV = { FIRE: 1, DRY: 2, HIT: 3, WALL: 4, DIE: 5, ALERT: 6, ATTACK: 7, HURT: 8, PICKUP: 9, DOOR: 10, DOORCLOSE: 11, LOCKED: 12,
  SECRET: 13, ARTIFACT: 14, WIN: 15, DEAD: 16, SHOOT: 17, SWITCH: 18, DENIED: 19, UNLOCK: 20, STEP: 21, PUFF: 22, FULL: 23 };
const TYPE_OF = { enemy: 0, pickup: 1, decor: 2, proj: 3, fx: 4 };
const MAX_ENTS = 240, MAX_EV = 64;
const DMG_MUL = [0.55, 1, 1.5];

export function createSim(ep, opts = {}) {
  const lvl = ep.level;
  const rnd = rng(opts.seed ?? 95);
  const tex = (name) => { const i = ep.textures.indexOf(name); if (i < 0) throw new Error(`[fps] unknown texture "${name}"`); return i + 1; };
  const spr = (name) => { const i = ep.sprites.indexOf(name); if (i < 0) throw new Error(`[fps] unknown sprite "${name}"`); return i; };
  const sprs = (v) => (Array.isArray(v) ? v : [v]).map(spr);

  // --- kinds --------------------------------------------------------------------------------------------------
  const kinds = []; const kindByName = new Map();
  for (const [name, def] of Object.entries(ep.kinds)) {
    const k = { name, idx: kinds.length, radius: 0.3, scale: 1, lift: 0, block: false, animRate: 6, ...def, type: TYPE_OF[def.type] };
    if (k.type === TYPE.ENEMY) k.f = { walk: sprs(def.frames.walk), attack: spr(def.frames.attack), hurt: spr(def.frames.hurt), die: sprs(def.frames.die), dead: spr(def.frames.dead) };
    else k.f = sprs(def.frames);
    kinds.push(k); kindByName.set(name, k);
  }
  for (const k of kinds) { if (k.ranged) k.ranged = { n: 1, spread: 0.2, speed: 5, ...k.ranged, k: kindByName.get(k.ranged.proj) }; if (k.drop) k.dropK = kindByName.get(k.drop); if (k.deathFx) k.deathFxK = kindByName.get(k.deathFx); }
  const weapon = { type: 'hitscan', cooldown: 0.4, cooldownUp: 0.24, dmg: [8, 12], meleeRange: 1.3, ...ep.weapon };
  if (weapon.proj) weapon.projK = kindByName.get(weapon.proj);
  const fxHit = kindByName.get(weapon.hitFx) || null, fxWall = kindByName.get(weapon.wallFx) || null, fxPuff = kindByName.get(ep.puffFx) || fxWall;

  // --- grids --------------------------------------------------------------------------------------------------
  const wallTex = new Uint8Array(MAPN), floorTex = new Uint8Array(MAPN), ceilTex = new Uint8Array(MAPN), light = new Uint8Array(MAPN);
  const doorIdx = new Int8Array(MAPN).fill(-1), blockMap = new Uint8Array(MAPN), zoneOf = new Uint8Array(MAPN), special = new Uint8Array(MAPN); // special: 1 exit, 2+ switch index+2
  const seen = new Uint8Array(MAPN), dist = new Int16Array(MAPN), queue = new Int16Array(MAPN);
  const doors = [], switches = [];
  const ents = []; for (let i = 0; i < MAX_ENTS; i++) ents.push({ active: false, type: 0, k: null, x: 0, y: 0, vx: 0, vy: 0, hp: 0, st: 0, t: 0, cd: 0, frame: 0, flash: 0, animT: 0, lift: 0, own: 0, dmg: 0, id: 0, life: 0, life0: 1, atk: 0, see: false, losT: 0, block: false, depth: 0 });
  const evType = new Uint8Array(MAX_EV), evArg = new Int16Array(MAX_EV);
  const player = { x: 2, y: 2, a: 0, hp: 100, ammo: 0, keys: 0, upgrade: false, fireT: 0, fireAnim: -1, bob: 0, hurtT: 0, pickT: 0, shake: 0, dead: false, kills: 0, shots: 0, speed: 3.3, turnSpeed: 2.7, radius: 0.22, moving: 0, lastHit: 0, stepAcc: 0 };
  const s = {
    ep, kinds, weapon, wallTex, floorTex, ceilTex, light, doorIdx, seen, doors, switches, ents, player, zoneOf, special, blockMap,
    time: 0, over: null, msg: null, msgT: 0, card: -1, artifacts: [], artifactTotal: 0, secrets: 0, secretTotal: 0, killTotal: 0, swLeft: 0, clock: 0, god: false,
    difficulty: Math.max(0, Math.min(2, opts.difficulty ?? 1)), eventCount: 0, hinted: false,
  };
  let distDirty = true, lastCell = -1, lockT = 0;

  const push = (type, arg = 0) => { if (s.eventCount < MAX_EV) { evType[s.eventCount] = type; evArg[s.eventCount] = arg; s.eventCount++; } };
  s.eventType = (i) => evType[i]; s.eventArg = (i) => evArg[i];
  const say = (str, t = 3) => { if (str) { s.msg = str; s.msgT = t; } };
  s.say = say;

  function spawn(k, x, y) {
    for (let i = 0; i < MAX_ENTS; i++) {
      const e = ents[i]; if (e.active) continue;
      e.active = true; e.type = k.type; e.k = k; e.x = x; e.y = y; e.vx = 0; e.vy = 0; e.hp = k.hp || 0; e.st = ST.IDLE; e.t = 0; e.cd = rnd() * 0.3;
      e.frame = k.type === TYPE.ENEMY ? k.f.walk[0] : k.f[0]; e.flash = 0; e.animT = rnd() * 3; e.lift = k.lift; e.own = 0; e.dmg = 0; e.id = 0; e.life = k.life || 0; e.life0 = k.life || 1;
      e.atk = 0; e.see = false; e.losT = 0; e.block = !!k.block;
      return e;
    }
    return null;
  }
  s.spawn = (name, x, y) => spawn(kindByName.get(name), x, y);

  // --- level ----------------------------------------------------------------------------------------------------
  function load() {
    wallTex.fill(0); doorIdx.fill(-1); blockMap.fill(0); zoneOf.fill(0); special.fill(0); seen.fill(0); doors.length = 0; switches.length = 0;
    for (const e of ents) e.active = false;
    const base = lvl.base; const zones = lvl.zones || [];
    zones.forEach((z, zi) => { for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) zoneOf[y * MAPW + x] = zi + 1; });
    const zoneAt = (x, y) => (x < 0 || y < 0 || x >= MAPW || y >= MAPH ? null : zones[zoneOf[y * MAPW + x] - 1] || null);
    const ch = (x, y) => (y < 0 || y >= lvl.rows.length || x < 0 || x >= lvl.rows[y].length ? '#' : lvl.rows[y][x]);
    const isOpenChar = (c) => { if (c === '#') return false; const sp = lvl.legend[c]; return !sp || !(sp.wall || sp.exit || sp.sw); };
    const pick = (v, x, y) => (Array.isArray(v) ? v[(x * 7 + y * 13) % v.length] : v);
    let artN = 0; const things = [], glows = []; s.secretTotal = 0;
    for (let y = 0; y < MAPH; y++) for (let x = 0; x < MAPW; x++) {
      const i = y * MAPW + x; const c = ch(x, y); const sp = lvl.legend[c]; const z = zoneAt(x, y) || base;
      floorTex[i] = tex(z.floor || base.floor); ceilTex[i] = tex(z.ceil || base.ceil); light[i] = z.light ?? base.light;
      if (c === '#' || (sp && (sp.wall || sp.exit || sp.sw))) {
        let wz = null; // a plain wall wears the wallpaper of the room it borders
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { if (isOpenChar(ch(x + dx, y + dy))) { wz = zoneAt(x + dx, y + dy); if (wz) break; } }
        wallTex[i] = tex(pick(sp?.wall || (wz && wz.wall) || base.wall, x, y));
        if (sp?.glow) glows.push([x, y, sp]);
        if (sp?.exit) special[i] = 1;
        if (sp?.sw) { special[i] = switches.length + 2; switches.push({ i, on: false, texOn: tex(sp.wallOn), id: switches.length }); }
        continue;
      }
      if (sp?.door) {
        const vert = !isOpenChar(ch(x, y - 1)) && !isOpenChar(ch(x, y + 1));
        doorIdx[i] = doors.length;
        doors.push({ x, y, i, open: 0, st: 0, t: 0, locked: sp.door === 'locked', secret: sp.door === 'secret', vert, tex: tex(sp.tex), speed: sp.door === 'secret' ? 0.7 : 1.7 });
        if (sp.door === 'secret') s.secretTotal++;
        continue;
      }
      if (sp?.start) { player.x = x + 0.5; player.y = y + 0.5; continue; }
      if (sp?.thing) things.push([sp, x, y]);
    }
    // ceiling light panels + their pools of light
    const glowAt = (cx, cy, r, amt) => { for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(MAPH - 1, Math.ceil(cy + r)); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(MAPW - 1, Math.ceil(cx + r)); x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d < r) { const i = y * MAPW + x; light[i] = Math.min(255, light[i] + amt * (1 - d / r)); } } };
    for (const z of zones) {
      if (!z.lamps) continue; const L = z.lamps; const [ex, ey] = L.every, [ox, oy] = L.at || [0, 0];
      for (let y = z.y0; y <= z.y1; y++) for (let x = z.x0; x <= z.x1; x++) { if ((x - z.x0) % ex !== ox || (y - z.y0) % ey !== oy || wallTex[y * MAPW + x]) continue; ceilTex[y * MAPW + x] = tex(L.tex); glowAt(x + 0.5, y + 0.5, L.r ?? 2.4, L.glow ?? 70); }
    }
    for (const [x, y, sp] of glows) glowAt(x + 0.5, y + 0.5, sp.glowR ?? 2.6, sp.glow); // signs and screens light the floor in front of them
    s.killTotal = 0; s.artifactTotal = 0;
    for (const [sp, x, y] of things) {
      const k = kindByName.get(sp.thing); if (!k) throw new Error(`[fps] unknown kind "${sp.thing}"`);
      const e = spawn(k, x + 0.5, y + 0.5); if (!e) continue;
      if (k.type === TYPE.ENEMY) s.killTotal++;
      if (k.give === 'artifact') { e.id = sp.id ?? artN; artN++; s.artifactTotal++; }
      if (k.block) blockMap[y * MAPW + x] = 1;
      if (k.glow) glowAt(x + 0.5, y + 0.5, k.glowR ?? 2.2, k.glow);
    }
    s.artifacts = new Array(s.artifactTotal).fill(false);
    s.swLeft = switches.length;
    Object.assign(player, { a: lvl.startAngle ?? -Math.PI / 2, hp: 100, ammo: ep.weapon.startAmmo ?? 20, keys: 0, upgrade: false, fireT: 0, fireAnim: -1, bob: 0, hurtT: 0, pickT: 0, shake: 0, dead: false, kills: 0, shots: 0, moving: 0, lastHit: 0, stepAcc: 0 });
    s.time = 0; s.over = null; s.msg = null; s.msgT = 0; s.card = -1; s.secrets = 0; s.clock = lvl.timeLimit ? lvl.timeLimit[s.difficulty] ?? lvl.timeLimit[1] : 0; s.hinted = false;
    distDirty = true; lastCell = -1; s.eventCount = 0;
  }
  s.reset = load;

  // --- geometry -------------------------------------------------------------------------------------------------
  const solid = (cx, cy) => {
    if (cx < 0 || cy < 0 || cx >= MAPW || cy >= MAPH) return true;
    const i = cy * MAPW + cx; if (wallTex[i] || blockMap[i]) return true;
    const d = doorIdx[i]; return d >= 0 && doors[d].open < 0.75;
  };
  const free = (x, y, r) => !solid((x - r) | 0, (y - r) | 0) && !solid((x + r) | 0, (y - r) | 0) && !solid((x - r) | 0, (y + r) | 0) && !solid((x + r) | 0, (y + r) | 0);
  /** Distance along a unit ray to the first wall or mostly-closed door (furniture does not stop it). */
  function castDist(x, y, dx, dy, maxD = 40) {
    let mx = x | 0, my = y | 0; const ddx = Math.abs(1 / dx), ddy = Math.abs(1 / dy);
    const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    let sdx = dx < 0 ? (x - mx) * ddx : (mx + 1 - x) * ddx, sdy = dy < 0 ? (y - my) * ddy : (my + 1 - y) * ddy, d = 0;
    for (let n = 0; n < 80; n++) {
      if (sdx < sdy) { d = sdx; sdx += ddx; mx += sx; } else { d = sdy; sdy += ddy; my += sy; }
      if (d > maxD) return maxD;
      if (mx < 0 || my < 0 || mx >= MAPW || my >= MAPH) return d;
      const i = my * MAPW + mx; if (wallTex[i]) return d;
      const di = doorIdx[i]; if (di >= 0 && doors[di].open < 0.5) return d + (doors[di].secret ? 0 : 0.4);
    }
    return maxD;
  }
  const los = (x0, y0, x1, y1) => { const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy); return d < 0.01 || castDist(x0, y0, dx / d, dy / d, d + 1) >= d - 0.02; };
  s.castDist = castDist; s.los = los; s.solid = solid;

  function flood() { // steps-to-player for every reachable cell; enemies walk downhill
    dist.fill(-1); let head = 0, tail = 0;
    const start = (player.y | 0) * MAPW + (player.x | 0); dist[start] = 0; queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++]; const d = dist[i] + 1; const x = i % MAPW;
      for (let n = 0; n < 4; n++) {
        const j = n === 0 ? i - 1 : n === 1 ? i + 1 : n === 2 ? i - MAPW : i + MAPW;
        if (j < 0 || j >= MAPN || (n === 0 && x === 0) || (n === 1 && x === MAPW - 1) || dist[j] >= 0 || wallTex[j] || blockMap[j]) continue;
        const di = doorIdx[j]; if (di >= 0 && doors[di].open < 0.75 && (doors[di].locked || doors[di].secret)) continue;
        dist[j] = d; queue[tail++] = j;
      }
    }
    distDirty = false;
  }
  s.distAt = (cx, cy) => dist[cy * MAPW + cx];

  // --- doors and switches -----------------------------------------------------------------------------------------
  function openDoor(d, byPlayer) {
    if (d.st === 1 || d.st === 2) { d.t = 3.5; return true; }
    if (d.locked) {
      if (!byPlayer) return false;
      if (player.keys <= 0) { if (lockT <= 0) { push(EV.LOCKED); say(ep.strings.locked); lockT = 1.2; } return false; }
      d.locked = false; player.keys--; push(EV.UNLOCK); say(ep.strings.unlocked);
    }
    if (d.secret && d.st === 0 && d.open === 0) { s.secrets++; push(EV.SECRET); say(ep.strings.secret, 4); }
    d.st = 1; push(EV.DOOR, d.secret ? 1 : 0); distDirty = true;
    return true;
  }
  function updDoors(dt) {
    if (lockT > 0) lockT -= dt;
    for (let n = 0; n < doors.length; n++) {
      const d = doors[n];
      if (d.st === 1) { d.open += dt * d.speed; if (d.open >= 1) { d.open = 1; d.st = 2; d.t = 3.5; distDirty = true; } }
      else if (d.st === 2 && !d.secret) {
        d.t -= dt;
        if (d.t <= 0) {
          let busy = Math.abs(player.x - d.x - 0.5) < 0.95 && Math.abs(player.y - d.y - 0.5) < 0.95;
          for (let i = 0; i < MAX_ENTS && !busy; i++) { const e = ents[i]; if (e.active && e.type === TYPE.ENEMY && e.st < ST.DYING && Math.abs(e.x - d.x - 0.5) < 0.9 && Math.abs(e.y - d.y - 0.5) < 0.9) busy = true; }
          if (busy) d.t = 0.5; else { d.st = 3; push(EV.DOORCLOSE); }
        }
      } else if (d.st === 3) { d.open -= dt * d.speed; if (d.open <= 0) { d.open = 0; d.st = 0; distDirty = true; } }
    }
  }
  function use() {
    const ca = Math.cos(player.a), sa = Math.sin(player.a);
    for (let n = 0; n < 2; n++) {
      const r = n ? 1.3 : 0.75; const cx = (player.x + ca * r) | 0, cy = (player.y + sa * r) | 0;
      if (cx < 0 || cy < 0 || cx >= MAPW || cy >= MAPH) return;
      const i = cy * MAPW + cx;
      if (doorIdx[i] >= 0) { openDoor(doors[doorIdx[i]], true); return; }
      if (special[i] === 1) {
        if (s.swLeft > 0) { push(EV.DENIED); say(ep.strings.needSwitches); return; }
        s.over = 'win'; push(EV.WIN); return;
      }
      if (special[i] >= 2) {
        const sw = switches[special[i] - 2];
        if (!sw.on) { sw.on = true; wallTex[i] = sw.texOn; s.swLeft--; push(EV.SWITCH, sw.id); say(ep.strings.switches?.[sw.id] || ep.strings.switched, 4); }
        return;
      }
      if (wallTex[i]) { if (n === 0) push(EV.DENIED); return; }
    }
  }

  // --- combat -------------------------------------------------------------------------------------------------------
  const roll = (r) => r[0] + rnd() * (r[1] - r[0]);
  function wake(e) { if (e.st !== ST.IDLE) return; e.st = ST.CHASE; e.cd = 0.25 + rnd() * 0.5; push(EV.ALERT, e.k.idx); }
  function noise() {
    const z = zoneOf[(player.y | 0) * MAPW + (player.x | 0)];
    for (let i = 0; i < MAX_ENTS; i++) { const e = ents[i]; if (!e.active || e.type !== TYPE.ENEMY || e.st !== ST.IDLE || e.k.deaf) continue; if (zoneOf[(e.y | 0) * MAPW + (e.x | 0)] === z && Math.abs(e.x - player.x) + Math.abs(e.y - player.y) < 14) wake(e); }
  }
  function fxAt(k, x, y) { if (!k) return null; const f = spawn(k, x, y); return f; }
  function damage(e, amount) {
    e.hp -= amount; e.flash = 0.1; player.lastHit = 0.25;
    if (e.hp <= 0) {
      e.st = ST.DYING; e.t = 0; e.block = false; player.kills++; push(EV.DIE, e.k.idx);
      if (e.k.deathFxK) fxAt(e.k.deathFxK, e.x, e.y);
      if (e.k.dropK) { const d = spawn(e.k.dropK, e.x, e.y); if (d && e.k.dropK.give === 'artifact') d.id = e.k.dropId ?? 0; }
      return;
    }
    push(EV.HIT, e.k.idx);
    if (e.st === ST.IDLE) wake(e);
    if (e.st !== ST.WINDUP && rnd() < (e.k.pain ?? 0.5)) { e.st = ST.HURT; e.t = 0.2; }
  }
  function hurtPlayer(amount) {
    if (player.dead || s.god) return;
    player.hp -= amount * DMG_MUL[s.difficulty]; player.hurtT = 0.4; player.shake = 0.25; push(EV.HURT);
    if (player.hp <= 0) { player.hp = 0; player.dead = true; s.over = 'dead'; push(EV.DEAD); }
  }
  s.hurtPlayer = hurtPlayer;
  function fire() {
    const ca = Math.cos(player.a), sa = Math.sin(player.a);
    player.fireT = player.upgrade ? weapon.cooldownUp : weapon.cooldown; player.fireAnim = 0; player.shots++;
    const inked = player.ammo > 0;
    if (weapon.type === 'proj') {
      if (!inked) { push(EV.DRY); player.fireT = 0.45; meleeHit(ca, sa, 0.5); return; }
      player.ammo--; push(EV.FIRE); noise();
      const b = spawn(weapon.projK, player.x + ca * 0.3, player.y + sa * 0.3);
      if (b) { const sp = weapon.speed || 14; b.vx = ca * sp; b.vy = sa * sp; b.own = 1; b.dmg = roll(weapon.dmg) * (player.upgrade ? 1.5 : 1); b.life = 2.5; }
      return;
    }
    if (inked) { player.ammo--; push(EV.FIRE); noise(); } else { push(EV.DRY); }
    meleeHit(ca, sa, inked ? 1 : 0.5, inked ? 40 : weapon.meleeRange, inked);
  }
  function meleeHit(ca, sa, mul, range = weapon.meleeRange, splat = false) {
    const wallD = castDist(player.x, player.y, ca, sa);
    let best = null, bestD = Math.min(range, wallD + 0.3);
    for (let i = 0; i < MAX_ENTS; i++) {
      const e = ents[i]; if (!e.active || e.type !== TYPE.ENEMY || e.st >= ST.DYING) continue;
      const dx = e.x - player.x, dy = e.y - player.y; const along = dx * ca + dy * sa;
      if (along < 0.05 || along >= bestD) continue;
      if (Math.abs(dy * ca - dx * sa) < e.k.radius * (e.k.scale > 1 ? 1.25 : 1) + 0.08 + along * 0.035) { best = e; bestD = along; }
    }
    if (best) { damage(best, roll(weapon.dmg) * mul); fxAt(fxHit, best.x - ca * 0.25, best.y - sa * 0.25); }
    else if (splat && wallD < range) { fxAt(fxWall, player.x + ca * (wallD - 0.1), player.y + sa * (wallD - 0.1)); push(EV.WALL); }
  }

  // --- player ---------------------------------------------------------------------------------------------------------
  function give(e) {
    const k = e.k;
    if (k.give === 'health') { if (player.hp >= 100) return false; player.hp = Math.min(100, player.hp + k.amount); say(ep.strings.health); }
    else if (k.give === 'ammo') { const max = weapon.maxAmmo ?? 99; if (player.ammo >= max) return false; player.ammo = Math.min(max, player.ammo + k.amount); say(ep.strings.ammo); }
    else if (k.give === 'key') { player.keys++; say(ep.strings.key, 4); distDirty = true; }
    else if (k.give === 'upgrade') { player.upgrade = true; say(ep.strings.upgrade, 5); }
    else if (k.give === 'artifact') { s.artifacts[e.id] = true; s.card = e.id; push(EV.ARTIFACT, e.id); e.active = false; player.pickT = 0.4; return true; }
    else if (k.give === 'time') { s.clock += k.amount; say(ep.strings.time); }
    push(EV.PICKUP, k.idx); player.pickT = 0.3; e.active = false;
    return true;
  }
  function updPlayer(dt, inp) {
    const p = player;
    if (p.hurtT > 0) p.hurtT -= dt; if (p.pickT > 0) p.pickT -= dt; if (p.shake > 0) p.shake -= dt; if (p.lastHit > 0) p.lastHit -= dt;
    if (p.fireT > 0) p.fireT -= dt;
    if (p.fireAnim >= 0) { p.fireAnim += dt; if (p.fireAnim > (weapon.animTime ?? 0.3)) p.fireAnim = -1; }
    if (p.dead) return;
    p.a += inp.turn * p.turnSpeed * dt + inp.look;
    if (p.a > Math.PI) p.a -= Math.PI * 2; else if (p.a < -Math.PI) p.a += Math.PI * 2;
    const ca = Math.cos(p.a), sa = Math.sin(p.a);
    let mx = ca * inp.fwd - sa * inp.strafe, my = sa * inp.fwd + ca * inp.strafe;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    p.moving = Math.min(1, len);
    if (len > 0.01) {
      const step = p.speed * dt; const nx = p.x + mx * step, ny = p.y + my * step; let bump = -1;
      if (free(nx, p.y, p.radius)) p.x = nx; else bump = ((p.y | 0) * MAPW) + ((nx + Math.sign(mx) * p.radius) | 0);
      if (free(p.x, ny, p.radius)) p.y = ny; else if (bump < 0 || doorIdx[bump] < 0) bump = (((ny + Math.sign(my) * p.radius) | 0) * MAPW) + (p.x | 0);
      if (bump >= 0 && bump < MAPN && doorIdx[bump] >= 0 && !doors[doorIdx[bump]].secret) openDoor(doors[doorIdx[bump]], true); // walking into a door opens it
      p.bob += step * 2.4; p.stepAcc += step; if (p.stepAcc > 1.25) { p.stepAcc = 0; push(EV.STEP); }
    }
    if (inp.fire && p.fireT <= 0) fire();
    if (inp.use) use();
    const cell = (p.y | 0) * MAPW + (p.x | 0);
    if (cell !== lastCell) { lastCell = cell; distDirty = true; }
    seen[cell] = 1;
    if (!s.hinted && ep.strings.secretHint) for (let n = 0; n < doors.length; n++) { const d = doors[n]; if (d.secret && d.st === 0 && Math.abs(d.x + 0.5 - p.x) + Math.abs(d.y + 0.5 - p.y) < 2.2) { s.hinted = true; say(ep.strings.secretHint, 4); } }
  }

  // --- entities ---------------------------------------------------------------------------------------------------------
  function crowded(e, x, y) {
    const pdx = player.x - x, pdy = player.y - y; if (pdx * pdx + pdy * pdy < 0.5) return true;
    for (let i = 0; i < MAX_ENTS; i++) {
      const o = ents[i]; if (o === e || !o.active || o.type !== TYPE.ENEMY || o.st >= ST.DYING) continue;
      const dx = o.x - x, dy = o.y - y, d2 = dx * dx + dy * dy, rr = e.k.radius + o.k.radius;
      if (d2 < rr * rr * 0.8) { const ox = o.x - e.x, oy = o.y - e.y; if (d2 < ox * ox + oy * oy) return true; }
    }
    return false;
  }
  function moveToward(e, tx, ty, dt) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy); if (d < 0.02) return;
    const step = Math.min(d, e.k.speed * dt), mx = (dx / d) * step, my = (dy / d) * step, r = e.k.radius;
    if (free(e.x + mx, e.y, r) && !crowded(e, e.x + mx, e.y)) e.x += mx;
    if (free(e.x, e.y + my, r) && !crowded(e, e.x, e.y + my)) e.y += my;
  }
  function attack(e, d, dx, dy) {
    const k = e.k;
    if (e.atk === 0) { if (d < k.melee.range * 1.3 && e.see) hurtPlayer(roll(k.melee.dmg)); return; }
    const R = k.ranged; const base = Math.atan2(dy, dx); push(EV.SHOOT, k.idx);
    for (let n = 0; n < R.n; n++) {
      const a = base + (n - (R.n - 1) / 2) * R.spread + (rnd() - 0.5) * 0.06;
      const b = spawn(R.k, e.x + Math.cos(a) * 0.35, e.y + Math.sin(a) * 0.35);
      if (b) { b.vx = Math.cos(a) * R.speed; b.vy = Math.sin(a) * R.speed; b.own = 0; b.dmg = roll(R.dmg); b.life = 6; }
    }
  }
  function updEnemy(e, dt) {
    const k = e.k; e.animT += dt; if (e.flash > 0) e.flash -= dt;
    if (e.st === ST.DEAD) return;
    if (e.st === ST.DYING) { e.t += dt; const i = (e.t / 0.11) | 0; if (i >= k.f.die.length) { e.st = ST.DEAD; e.frame = k.f.dead; } else e.frame = k.f.die[i]; return; }
    const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy);
    e.losT -= dt; if (e.losT <= 0) { e.losT = 0.12 + rnd() * 0.08; e.see = d < 16 && los(e.x, e.y, player.x, player.y); }
    if (e.st === ST.IDLE) { e.frame = k.f.walk[((e.animT * 1.5) | 0) % k.f.walk.length]; if (e.see && d < (k.sight ?? 9) && !player.dead) wake(e); return; }
    if (e.st === ST.HURT) { e.frame = k.f.hurt; e.t -= dt; if (e.t <= 0) e.st = ST.CHASE; return; }
    if (e.st === ST.WINDUP) {
      e.frame = k.f.attack; e.t -= dt;
      if (e.t <= 0) { attack(e, d, dx, dy); e.st = ST.CHASE; e.cd = (e.atk === 0 ? k.melee.cool : k.ranged.cool) * (0.8 + rnd() * 0.4); }
      return;
    }
    e.cd -= dt;
    e.frame = k.f.walk[((e.animT * k.animRate) | 0) % k.f.walk.length];
    if (player.dead) return;
    if (k.melee && e.see && d < k.melee.range) { if (e.cd <= 0) { e.st = ST.WINDUP; e.t = k.melee.windup; e.atk = 0; push(EV.ATTACK, k.idx); } return; }
    if (k.ranged && e.see && d >= (k.ranged.min ?? 1.2) && d <= k.ranged.max && e.cd <= 0) { e.st = ST.WINDUP; e.t = k.ranged.windup; e.atk = 1; push(EV.ATTACK, k.idx); return; }
    if (k.ranged && !k.melee && e.see && d < (k.ranged.keep ?? 3.5)) return; // shooters hold their ground
    if (e.see && d < 6) { moveToward(e, player.x, player.y, dt); return; }
    const cx = e.x | 0, cy = e.y | 0, here = dist[cy * MAPW + cx];
    if (here < 0) return;
    let bi = -1, bd = here;
    for (let n = 0; n < 4; n++) {
      const nx = cx + (n === 0 ? -1 : n === 1 ? 1 : 0), ny = cy + (n === 2 ? -1 : n === 3 ? 1 : 0);
      if (nx < 0 || ny < 0 || nx >= MAPW || ny >= MAPH) continue;
      const j = ny * MAPW + nx; if (dist[j] >= 0 && dist[j] < bd) { bd = dist[j]; bi = j; }
    }
    if (bi < 0) return;
    const di = doorIdx[bi]; if (di >= 0 && doors[di].open < 0.75) { openDoor(doors[di], false); return; }
    // stay on the cell-centre rails so corners never snag
    const tx = (bi % MAPW) + 0.5, ty = ((bi / MAPW) | 0) + 0.5;
    if (bi === cy * MAPW + cx - 1 || bi === cy * MAPW + cx + 1) { if (Math.abs(e.y - (cy + 0.5)) > 0.12) moveToward(e, e.x, cy + 0.5, dt); else moveToward(e, tx, ty, dt); }
    else if (Math.abs(e.x - (cx + 0.5)) > 0.12) moveToward(e, cx + 0.5, e.y, dt); else moveToward(e, tx, ty, dt);
  }
  function updProj(e, dt) {
    e.animT += dt; e.life -= dt; if (e.life <= 0) { e.active = false; return; }
    e.frame = e.k.f[((e.animT * 10) | 0) % e.k.f.length];
    const steps = Math.max(1, Math.ceil((Math.abs(e.vx) + Math.abs(e.vy)) * dt / 0.2));
    for (let n = 0; n < steps; n++) {
      e.x += e.vx * dt / steps; e.y += e.vy * dt / steps;
      const cx = e.x | 0, cy = e.y | 0; const i = cy * MAPW + cx;
      if (cx < 0 || cy < 0 || cx >= MAPW || cy >= MAPH || wallTex[i] || (doorIdx[i] >= 0 && doors[doorIdx[i]].open < 0.5)) { fxAt(e.own ? fxWall : fxPuff, e.x - e.vx * 0.012, e.y - e.vy * 0.012); push(e.own ? EV.WALL : EV.PUFF); e.active = false; return; }
      if (e.own === 0) { const dx = player.x - e.x, dy = player.y - e.y; if (dx * dx + dy * dy < 0.1) { hurtPlayer(e.dmg); e.active = false; return; } }
      else for (let j = 0; j < MAX_ENTS; j++) {
        const o = ents[j]; if (!o.active || o.type !== TYPE.ENEMY || o.st >= ST.DYING) continue;
        const dx = o.x - e.x, dy = o.y - e.y, r = o.k.radius * (o.k.scale > 1 ? 1.25 : 1) + 0.14;
        if (dx * dx + dy * dy < r * r) { damage(o, e.dmg); fxAt(fxHit, e.x, e.y); e.active = false; return; }
      }
    }
  }
  function updEnts(dt) {
    for (let i = 0; i < MAX_ENTS; i++) {
      const e = ents[i]; if (!e.active) continue;
      switch (e.type) {
        case TYPE.ENEMY: updEnemy(e, dt); break;
        case TYPE.PROJ: updProj(e, dt); break;
        case TYPE.FX: e.life -= dt; if (e.life <= 0) e.active = false; else { e.frame = e.k.f[Math.min(e.k.f.length - 1, ((1 - e.life / e.life0) * e.k.f.length) | 0)]; if (e.k.rise) e.lift += e.k.rise * dt; } break;
        case TYPE.PICKUP: {
          e.animT += dt; e.frame = e.k.f[((e.animT * (e.k.animRate || 4)) | 0) % e.k.f.length];
          const dx = player.x - e.x, dy = player.y - e.y;
          if (!player.dead && dx * dx + dy * dy < 0.36) { if (!give(e) && s.msgT <= 0 && ep.strings.full) { say(ep.strings.full, 1.5); push(EV.FULL); } }
          break;
        }
        default: if (e.k.f.length > 1) { e.animT += dt; e.frame = e.k.f[((e.animT * (e.k.animRate || 2)) | 0) % e.k.f.length]; }
      }
    }
  }

  s.step = (dt, inp) => {
    s.eventCount = 0;
    if (s.over) return;
    s.time += dt; if (s.msgT > 0) s.msgT -= dt;
    if (s.clock > 0) { s.clock -= dt * (lvl.clockRate || 1); if (s.clock <= 0) { s.clock = 0; player.hp = 0; player.dead = true; s.over = 'time'; push(EV.DEAD); return; } }
    updPlayer(dt, inp);
    if (distDirty) flood();
    updDoors(dt);
    updEnts(dt);
  };
  s.teleport = (x, y, a) => { player.x = x; player.y = y; if (a != null) player.a = a; lastCell = -1; distDirty = true; };
  s.enemiesAlive = () => { let n = 0; for (const e of ents) if (e.active && e.type === TYPE.ENEMY && e.st < ST.DYING) n++; return n; };

  load();
  return s;
}
