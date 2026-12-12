// APPS -> "The Highway": a rhythm-game launcher. Chad's works ride a perspective runway toward a gold line on a
// 124 BPM beat; four lanes map to left / down / up / right. Hit a tile on the line (or just click it) to open it.
import { W, H, C, font, italic, serif, tracked, rr, clamp, smooth, easeOutBack, backdrop, makeHints, arrow, wrap, fit, tone } from './draw.js';

const BEAT = 60 / 124;                 // seconds per beat (music_highway.ogg is exactly 32 beats long)
const VX = 640, VY = 428;              // vanishing point of bg_highway.jpg at 1280x720
const LY = 636;                        // the gold hit line
const XL = 229, XR = 1051;             // runway edges at the line
const LANE_W = (XR - XL) / 4;
const TILE_W = 190, TILE_H = 98;
const K = 0.5;                         // perspective strength per beat of distance
const AHEAD = 8;                       // beats a tile is visible before it reaches the line
const EVERY = 2;                       // a tile every two beats
const GOOD = 0.44, PERFECT = 0.17;     // hit windows, in beats
const LANE_KEYS = ['left', 'down', 'up', 'right'];
const LANE_DIR = ['L', 'D', 'U', 'R'];
const PATTERN = [1, 2, 0, 3, 2, 1, 3, 0, 2, 0, 1, 3, 0, 2, 3, 1];
const POOL = 8;

export function createHighway(tv) {
  const g0 = tv.g;
  const { PROJECTS } = tv.env;
  const laneX = [0, 1, 2, 3].map((i) => XL + (i + 0.5) * LANE_W);

  // per-work tile art, measured once
  const tmp = [];
  const tiles = PROJECTS.map((p) => {
    g0.font = font(700, 22);
    wrap(g0, p.name.replace(/\s*\(.*\)\s*$/, ''), TILE_W - 26, tmp);
    const l1 = tmp[0] || p.name, l2 = tmp.length > 2 ? fit(g0, `${tmp[1]} ${tmp.slice(2).join(' ')}`, TILE_W - 26) : (tmp[1] || '');
    g0.font = serif(50, 600);
    const big = fit(g0, p.name, 720);
    g0.font = italic(30);
    return { p, l1, l2, big, type: fit(g0, p.type, 720), c: p.color, dark: tone(p.color, -0.62), mid: tone(p.color, -0.25), lite: tone(p.color, 0.45) };
  });

  const notes = [];
  for (let i = 0; i < POOL; i++) notes.push({ on: false, tile: null, lane: 0, beat: 0, hit: 0, hitT: 0 });
  const flash = [0, 0, 0, 0], bad = [0, 0, 0, 0];
  let queue = 0, spawned = 0, nextBeat = 0;
  let clock = 0, usingMusic = false, beatNow = 0;
  let streak = 0, best = 0, rating = '', ratingT = 0, launch = null, launchT = 0, missT = 0;
  let catName = '', catT = 0, catCol = C.gold;
  let streakText = '', bestText = '';

  const sun = g0.createRadialGradient(VX, VY, 4, VX, VY, 300);
  sun.addColorStop(0, 'rgba(255,226,150,0.85)'); sun.addColorStop(0.3, 'rgba(216,178,90,0.3)'); sun.addColorStop(1, 'rgba(216,178,90,0)');
  const floor = g0.createLinearGradient(0, LY - 10, 0, H);
  floor.addColorStop(0, 'rgba(6,10,22,0)'); floor.addColorStop(1, 'rgba(6,10,22,0.85)');
  const topShade = g0.createLinearGradient(0, 0, 0, 200);
  topShade.addColorStop(0, 'rgba(6,10,22,0.8)'); topShade.addColorStop(1, 'rgba(6,10,22,0)');
  const hints = makeHints(g0, [
    { k: ['L', 'D', 'U', 'R'], t: 'hit the lane' }, { k: ['OK'], t: 'hit the line', key: 'ok' },
    { k: ['BACK'], t: 'home', key: 'back' }], { x: W / 2, align: 'center', y: H - 28 });
  const listHint = makeHints(g0, [{ k: ['MENU', '=L'], t: 'list view, no reflexes needed', key: 'menu' }], { x: W - 48, align: 'right', y: 64 });

  function now() {
    const m = tv.env.musicClock();
    if (m >= 0) {
      if (!usingMusic) {           // the track just started: re-anchor every tile to its beat grid
        usingMusic = true;
        const nb = m / BEAT, shift = nb - beatNow;
        for (const n of notes) if (n.on) n.beat = Math.round(n.beat + shift);
        nextBeat = Math.round(nextBeat + shift);
      }
      return m / BEAT;
    }
    if (usingMusic) {              // music went away (muted in settings, walked off): carry on from the same beat
      usingMusic = false; clock = beatNow * BEAT;
    }
    return clock / BEAT;
  }

  function spawn(beat) {
    for (const n of notes) {
      if (n.on) continue;
      const t = tiles[queue % tiles.length];
      n.on = true; n.tile = t; n.lane = PATTERN[spawned % PATTERN.length]; n.beat = beat; n.hit = 0; n.hitT = 0;
      if (t.p.category !== catName) { catName = t.p.category; catCol = t.lite; catT = 3.4; }
      queue++; spawned++;
      return;
    }
  }

  function reset() {
    for (const n of notes) n.on = false;
    usingMusic = false; clock = 0; beatNow = 0;
    nextBeat = 5; launch = null; ratingT = 0; missT = 0;
    for (let i = 0; i < 4; i++) flash[i] = bad[i] = 0;
    catName = ''; catT = 0;
  }

  function setStreak(v) {
    streak = v; if (v > best) best = v;
    streakText = v > 1 ? `STREAK × ${v}` : '';
    bestText = best > 1 ? `BEST ${best}` : '';
  }

  function take(n, perfect) {
    n.hit = perfect ? 2 : 1; n.hitT = 0;
    launch = n; launchT = 0;
    rating = perfect ? 'PERFECT' : 'NICE'; ratingT = 1;
    flash[n.lane] = 1;
    setStreak(streak + 1);
    tv.sfx(perfect ? 'perfect' : 'hit', perfect ? 0.6 : 0.75);
  }

  function tryHit(lane) {
    if (launch) return;
    let pick = null, bestD = GOOD;
    for (const n of notes) {
      if (!n.on || n.hit || (lane >= 0 && n.lane !== lane)) continue;
      const d = Math.abs(n.beat - beatNow);
      if (d <= bestD) { bestD = d; pick = n; }
    }
    if (pick) { take(pick, bestD <= PERFECT); return; }
    if (lane >= 0) { flash[lane] = 0.6; bad[lane] = 1; } else for (let i = 0; i < 4; i++) bad[i] = 0.6;
    missT = 1; setStreak(0);
    tv.sfx('miss', 0.5);
  }

  const upNext = () => {
    let pick = null;
    for (const n of notes) if (n.on && !n.hit && n.beat - beatNow > -0.3 && (!pick || n.beat < pick.beat)) pick = n;
    return pick;
  };

  function drawNote(g, n) {
    const d = n.beat - beatNow;
    let s = 1 / (1 + K * Math.max(d, -0.9));
    let a = d > AHEAD - 1 ? AHEAD - d : d < 0 ? 1 + d / 0.8 : 1;
    let x = VX + (laneX[n.lane] - VX) * s, y = VY + (LY - VY) * s;
    if (n.hit) {
      // caught: snap to the line, pop, then fly up to the centre as the work opens
      const t = n.hitT, fly = smooth(0.12, 0.5, t);
      s = (1 + 0.28 * easeOutBack(clamp(t / 0.16))) * (1 + fly * 0.9);
      x = laneX[n.lane] + (W / 2 - laneX[n.lane]) * fly; y = LY + (H / 2 - 40 - LY) * fly;
      a = 1;
    }
    if (a <= 0.01) return;
    const t = n.tile;
    g.save();
    g.globalAlpha = clamp(a);
    g.translate(x, y); g.scale(s, s);
    if (s > 0.5) { g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 14; g.shadowOffsetY = 8; }
    rr(g, -TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 14);
    g.fillStyle = t.dark; g.fill();
    g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.fillStyle = t.c; rr(g, -TILE_W / 2 + 6, -TILE_H / 2 + 6, TILE_W - 12, 12, 6); g.fill();
    g.lineWidth = n.hit ? 5 : 3; g.strokeStyle = n.hit === 2 ? C.goldHi : n.hit ? C.gold : t.mid;
    rr(g, -TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 14); g.stroke();
    if (s > 0.4) {
      g.fillStyle = C.cream; g.font = font(700, 22); g.textAlign = 'center'; g.textBaseline = 'middle';
      if (t.l2) { g.fillText(t.l1, 0, -2); g.fillText(t.l2, 0, 24); } else g.fillText(t.l1, 0, 11);
    }
    g.restore();
  }

  return {
    music: 'highway',
    enter() { reset(); },
    leave() { launch = null; },
    key(k) {
      const lane = LANE_KEYS.indexOf(k);
      if (lane >= 0) { tryHit(lane); return true; }
      if (k === 'ok') { tryHit(-1); return true; }
      if (k === 'menu') { tv.sfx('select', 0.8); tv.replace('list'); return true; }
      return false;
    },
    pointer(px, py, click) {
      if (!click || launch) return;
      const k = hints.hit(px, py) || listHint.hit(px, py);
      if (k) { tv.press(k); return; }
      // clicking a tile opens it, no timing required
      let pick = null;
      for (const n of notes) {
        if (!n.on || n.hit) continue;
        const s = 1 / (1 + K * Math.max(n.beat - beatNow, -0.9));
        const x = VX + (laneX[n.lane] - VX) * s, y = VY + (LY - VY) * s;
        if (Math.abs(px - x) <= TILE_W * s / 2 + 6 && Math.abs(py - y) <= TILE_H * s / 2 + 6 && (!pick || n.beat < pick.beat)) pick = n;
      }
      if (pick) { take(pick, Math.abs(pick.beat - beatNow) <= PERFECT); return; }
      if (py > 420) {
        const f = clamp((py - VY) / (LY - VY), 0.2, 1.4);
        tryHit(clamp(Math.floor(((px - VX) / f + VX - XL) / LANE_W), 0, 3));
      }
    },
    update(dt) {
      clock += dt;
      beatNow = now();
      while (nextBeat - beatNow < AHEAD) { spawn(nextBeat); nextBeat += EVERY; }
      for (const n of notes) {
        if (!n.on) continue;
        if (n.hit) n.hitT += dt;
        else if (beatNow - n.beat > 0.85) n.on = false;
      }
      for (let i = 0; i < 4; i++) { if (flash[i] > 0) flash[i] = Math.max(0, flash[i] - dt * 3.5); if (bad[i] > 0) bad[i] = Math.max(0, bad[i] - dt * 3); }
      if (ratingT > 0) ratingT = Math.max(0, ratingT - dt * 1.3);
      if (missT > 0) missT = Math.max(0, missT - dt * 2);
      if (catT > 0) catT -= dt;
      if (launch) {
        launchT += dt;
        if (launchT > 0.55) {
          const p = launch.tile.p;
          launch.on = false; launch = null;
          tv.sfx('launch', 0.6);
          tv.open('detail', p);
        }
      }
      return true;
    },
    draw(g) {
      backdrop(g, tv.img('bg_highway'), 0.12);
      const phase = beatNow - Math.floor(beatNow), pulse = (1 - phase) * (1 - phase);
      g.globalAlpha = 0.25 + pulse * 0.6; g.fillStyle = sun; g.fillRect(VX - 300, VY - 300, 600, 600); g.globalAlpha = 1;
      g.fillStyle = floor; g.fillRect(0, LY - 10, W, H - LY + 10);

      // lane rails converging on the vanishing point
      g.lineWidth = 2; g.strokeStyle = 'rgba(247,223,160,0.34)';
      g.beginPath();
      for (let i = 0; i <= 4; i++) {
        const x = XL + i * LANE_W, far = 0.16, near = 1.42;
        g.moveTo(VX + (x - VX) * far, VY + (LY - VY) * far); g.lineTo(VX + (x - VX) * near, VY + (LY - VY) * near);
      }
      g.stroke();

      // beat bars: one per beat, riding the runway down to the line
      g.strokeStyle = C.goldHi;
      for (let b = Math.ceil(beatNow); b < beatNow + AHEAD; b++) {
        const s = 1 / (1 + K * (b - beatNow)), y = VY + (LY - VY) * s;
        g.globalAlpha = (b % 4 === 0 ? 0.5 : 0.2) * s * s;
        g.lineWidth = b % 4 === 0 ? 3 : 2;
        g.beginPath(); g.moveTo(VX + (XL - VX) * s, y); g.lineTo(VX + (XR - VX) * s, y); g.stroke();
      }
      g.globalAlpha = 1;

      // the line + receptors
      g.shadowColor = C.gold; g.shadowBlur = 18 + pulse * 22;
      g.fillStyle = C.goldHi; g.fillRect(XL - 14, LY - 2.5, XR - XL + 28, 5);
      g.shadowBlur = 0;
      for (let i = 0; i < 4; i++) {
        const f = flash[i], b = bad[i], s = 1 + f * 0.16;
        g.save(); g.translate(laneX[i], LY); g.scale(s, s);
        rr(g, -78, -24, 156, 48, 14);
        g.fillStyle = 'rgba(7,12,26,0.72)'; g.fill();
        if (b > 0.02) { g.globalAlpha = 0.25 + b * 0.5; g.fillStyle = C.red; g.fill(); g.globalAlpha = 1; }
        else if (f > 0.02) { g.globalAlpha = 0.2 + f * 0.6; g.fillStyle = C.goldHi; g.fill(); g.globalAlpha = 1; }
        g.lineWidth = 2.5; g.strokeStyle = b > 0.02 ? C.red : C.gold; g.stroke();
        g.fillStyle = f > 0.3 && b < 0.02 ? C.navy : C.goldHi;
        arrow(g, 0, 0, 13, LANE_DIR[i]);
        g.restore();
      }

      // tiles, far to near (the pool is not sorted; two passes are cheaper than sorting)
      for (let pass = 0; pass < 2; pass++) for (const n of notes) {
        if (!n.on || n.hit) continue;
        const far = n.beat - beatNow > AHEAD / 2;
        if ((pass === 0) === far) drawNote(g, n);
      }
      if (launch) drawNote(g, launch);

      // HUD
      g.fillStyle = topShade; g.fillRect(0, 0, W, 200);
      tv.header(g, 'APPS', 'The Highway');
      listHint.draw(g);

      const nx = upNext();
      if (nx && !launch) {
        const t = nx.tile, d = nx.beat - beatNow, near = 1 - smooth(0, 3, d);
        rr(g, W / 2 - 400, 168, 800, 150, 20); g.fillStyle = 'rgba(7,12,26,0.6)'; g.fill();
        g.strokeStyle = t.c; g.lineWidth = 2; g.globalAlpha = 0.5 + near * 0.5; g.stroke(); g.globalAlpha = 1;
        g.textBaseline = 'alphabetic';
        g.fillStyle = C.gold; g.font = font(700, 20); tracked(g, 'UP NEXT', W / 2 - 22, 204, 6, 'center');
        g.fillStyle = C.goldHi; arrow(g, W / 2 + 62, 197, 9, LANE_DIR[nx.lane]);
        g.fillStyle = C.cream; g.font = serif(50, 600); g.textAlign = 'center'; g.fillText(t.big, W / 2, 256);
        g.fillStyle = t.lite; g.font = italic(30); g.fillText(t.type, W / 2, 296);
      }
      if (catT > 0) {
        g.globalAlpha = smooth(0, 0.4, catT) * smooth(0, 0.4, 3.4 - catT);
        g.fillStyle = catCol; g.font = font(700, 21); g.textBaseline = 'alphabetic';
        tracked(g, catName.toUpperCase(), W / 2, 150, 4, 'center', 900);
        g.globalAlpha = 1;
      }
      if (ratingT > 0) {
        const s = easeOutBack(clamp((1 - ratingT) / 0.22)) * (rating === 'PERFECT' ? 1.15 : 1);
        g.save(); g.translate(W / 2, 520); g.scale(s, s);
        g.globalAlpha = smooth(0, 0.35, ratingT);
        g.font = font(800, 64); g.textBaseline = 'middle';
        g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 16;
        g.fillStyle = rating === 'PERFECT' ? C.goldHi : C.cream;
        tracked(g, rating, 0, 0, 10, 'center');
        g.restore();
      } else if (missT > 0) {
        g.globalAlpha = missT; g.fillStyle = C.red; g.font = font(700, 30); g.textBaseline = 'middle';
        tracked(g, 'TOO EARLY, TOO LATE, OR NOT THERE', W / 2, 540, 5, 'center');
        g.globalAlpha = 1;
      }
      g.textBaseline = 'alphabetic';
      if (streakText) { g.fillStyle = C.goldHi; g.font = font(700, 26); tracked(g, streakText, 50, 176, 4, 'left'); }
      if (bestText) { g.fillStyle = C.creamDim; g.font = font(600, 20); tracked(g, bestText, 50, 206, 4, 'left'); }
      hints.draw(g);
    },
  };
}
