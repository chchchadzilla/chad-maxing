// Software renderer for the Chadows 95 first-person games: a DDA raycaster with textured walls, sliding doors,
// per-cell lit and textured floors/ceilings, z-buffered billboard sprites and distance fog, drawn into a 320x200
// Uint32Array (ABGR). No allocations per frame.
//
//   const R = createRenderer(sim, { textures: [img | img[]], sprites: [img], fog, fogDist, jamb, glowTex, spriteLight });
//   R.view(time)            draw the 3D view into R.fb rows 0..VH-1
//   R.automap(x, y, cell)   overlay the explored map
//   R.fb, R.W, R.H, R.VH
import { MAPW, MAPH, TYPE, ST } from './fps-sim.js';
import { rect, dim } from './pix.js';

export const W = 320, H = 200, VH = 168, FOV = 0.66, WALLSCALE = (W / 2) / FOV;

export function createRenderer(sim, o) {
  const fb = new Uint32Array(W * H), zbuf = new Float32Array(W);
  const texDefs = o.textures, sprites = o.sprites;
  const cur = new Array(texDefs.length + 1).fill(null); // current frame of each texture (index = id; 0 unused)
  const order = new Int16Array(sim.ents.length), depth = new Float32Array(sim.ents.length);
  const fogR = o.fog & 255, fogG = (o.fog >> 8) & 255, fogB = (o.fog >> 16) & 255, fogCol = (0xff000000 | o.fog) >>> 0;
  const fogDist = o.fogDist || 14, jamb = o.jamb || 0;
  const glowTex = o.glowTex || new Uint8Array(texDefs.length + 1); // texture ids that light themselves (screens, signs)
  const spriteLight = o.spriteLight ?? 24, FX_MAX = 84;             // effects never fill the view, even point-blank
  const R = { fb, W, H, VH, zbuf, pitch: 0, flashWhite: 0xffffffff >>> 0 };
  const { wallTex, floorTex, ceilTex, light, doorIdx, doors, seen, ents } = sim;

  const shadeOf = (d) => { const s = 256 - ((d - 0.8) / (fogDist - 0.8)) * 256; return s >= 256 ? 256 : s <= 0 ? 0 : (s & ~7); };

  R.view = (time) => {
    const p = sim.player;
    for (let i = 0; i < texDefs.length; i++) { const t = texDefs[i]; cur[i + 1] = Array.isArray(t) ? t[((time * (t.fps || 3)) | 0) % t.length].px : t.px; }
    const dirX = Math.cos(p.a), dirY = Math.sin(p.a), planeX = -dirY * FOV, planeY = dirX * FOV;
    const horizon = ((VH >> 1) + R.pitch) | 0;

    // --- floor and ceiling ---------------------------------------------------------------------------------------
    const rx0 = dirX - planeX, ry0 = dirY - planeY, rx1 = dirX + planeX, ry1 = dirY + planeY;
    const camZ = WALLSCALE * 0.5;
    for (let y = 0; y < VH; y++) {
      const isFloor = y >= horizon; const pp = isFloor ? y - horizon + 0.5 : horizon - y - 0.5;
      const rowD = camZ / pp; const fogS = shadeOf(rowD); let off = y * W;
      if (fogS <= 0) { for (let x = 0; x < W; x++) fb[off++] = fogCol; continue; }
      const stX = rowD * (rx1 - rx0) / W, stY = rowD * (ry1 - ry0) / W; let fx = p.x + rowD * rx0, fy = p.y + rowD * ry0;
      const grid = isFloor ? floorTex : ceilTex;
      for (let x = 0; x < W; x++) {
        const cx = fx | 0, cy = fy | 0; const ci = ((cy & 31) << 5) | (cx & 31);
        const c = cur[grid[ci]][((((fy - cy) * 64) & 63) << 6) | (((fx - cx) * 64) & 63)];
        const s = (fogS * light[ci]) >> 8;
        fb[off++] = (0xff000000 | ((fogB + ((((c >> 16) & 255) - fogB) * s >> 8)) << 16) | ((fogG + ((((c >> 8) & 255) - fogG) * s >> 8)) << 8) | (fogR + (((c & 255) - fogR) * s >> 8))) >>> 0;
        fx += stX; fy += stY;
      }
    }

    // --- walls ---------------------------------------------------------------------------------------------------
    const pcx = p.x | 0, pcy = p.y | 0;
    for (let x = 0; x < W; x++) {
      const camX = 2 * x / W - 1; const rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      let mx = pcx, my = pcy;
      const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
      const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
      let sdx = rdx < 0 ? (p.x - mx) * ddx : (mx + 1 - p.x) * ddx, sdy = rdy < 0 ? (p.y - my) * ddy : (my + 1 - p.y) * ddy;
      let side = 0, perp = 0, texId = 0, wallX = 0, lit = (my << 5) | mx, prev = lit, hit = false, isDoor = false;
      for (let n = 0; n < 72 && !hit; n++) {
        prev = (my << 5) | mx;
        if (sdx < sdy) { sdx += ddx; mx += stepX; side = 0; } else { sdy += ddy; my += stepY; side = 1; }
        if (mx < 0 || my < 0 || mx >= MAPW || my >= MAPH) break;
        const idx = (my << 5) | mx; seen[idx] = 1;
        const wt = wallTex[idx];
        if (wt) {
          hit = true; perp = side === 0 ? sdx - ddx : sdy - ddy;
          wallX = side === 0 ? p.y + perp * rdy : p.x + perp * rdx; wallX -= Math.floor(wallX);
          if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) wallX = 1 - wallX;
          const pd = doorIdx[prev]; texId = pd >= 0 && !doors[pd].secret && jamb ? jamb : wt; lit = prev;
        } else {
          const di = doorIdx[idx];
          if (di >= 0) {
            const d = doors[di];
            if (d.vert === (side === 0)) {
              const offs = d.secret ? 0 : 0.5;
              const pd = side === 0 ? sdx - ddx + ddx * offs : sdy - ddy + ddy * offs;
              const wx = (side === 0 ? p.y + pd * rdy - my : p.x + pd * rdx - mx);
              if (wx >= 0 && wx < 1 && wx >= d.open) { hit = true; isDoor = true; perp = pd; wallX = wx - d.open; if ((side === 0 && rdx < 0) || (side === 1 && rdy > 0)) wallX = 1 - wallX; texId = d.tex; lit = prev; }
            }
          }
        }
      }
      if (!hit) { zbuf[x] = 1e9; continue; }
      if (perp < 0.02) perp = 0.02;
      zbuf[x] = perp;
      const lineH = WALLSCALE / perp; const top = horizon - lineH * 0.5;
      let y0 = Math.ceil(top), y1 = Math.floor(horizon + lineH * 0.5);
      if (y0 < 0) y0 = 0; if (y1 >= VH) y1 = VH - 1;
      let s;
      if (glowTex[texId]) { s = shadeOf(perp * 0.6); if (s < 150) s = 150; }
      else { s = (shadeOf(perp) * light[lit]) >> 8; if (side === 1 && !isDoor) s = (s * 200) >> 8; else if (isDoor) s = (s * 236) >> 8; }
      const t = cur[texId]; let tx = (wallX * 64) | 0; if (tx > 63) tx = 63; else if (tx < 0) tx = 0; const tStep = 64 / lineH; let tp = (y0 - top) * tStep;
      let off = y0 * W + x;
      for (let y = y0; y <= y1; y++) {
        const c = t[((tp & 63) << 6) | tx]; tp += tStep;
        fb[off] = (0xff000000 | ((fogB + ((((c >> 16) & 255) - fogB) * s >> 8)) << 16) | ((fogG + ((((c >> 8) & 255) - fogG) * s >> 8)) << 8) | (fogR + (((c & 255) - fogR) * s >> 8))) >>> 0;
        off += W;
      }
    }

    // --- sprites (far to near) -----------------------------------------------------------------------------------
    let n = 0;
    for (let i = 0; i < ents.length; i++) {
      const e = ents[i]; if (!e.active) continue;
      const sx = e.x - p.x, sy = e.y - p.y; const dz = sx * dirX + sy * dirY;
      if (dz < 0.12 || dz > fogDist + 2) continue;
      let j = n++; while (j > 0 && depth[order[j - 1]] < dz) { order[j] = order[j - 1]; j--; }
      order[j] = i; depth[i] = dz;
    }
    for (let q = 0; q < n; q++) {
      const e = ents[order[q]]; const k = e.k; const dz = depth[order[q]];
      const sx = e.x - p.x, sy = e.y - p.y; const lat = sy * dirX - sx * dirY;
      const scr = (W / 2) * (1 + lat / (dz * FOV)); const unit = WALLSCALE / dz; let size = unit * k.scale;
      let bottom = horizon + unit * (0.5 - e.lift);
      if (k.type === TYPE.FX && size > FX_MAX) { bottom -= (size - FX_MAX) / 2; size = FX_MAX; }
      const x0 = scr - size / 2; if (x0 >= W || x0 + size < 0) continue;
      const top = bottom - size;
      const img = sprites[e.frame].px;
      const ci = (((e.y | 0) & 31) << 5) | ((e.x | 0) & 31);
      const s = k.bright ? 256 : (shadeOf(dz) * (k.type === TYPE.FX ? 255 : Math.min(255, light[ci] + spriteLight))) >> 8;
      const flash = e.flash > 0 && e.type === TYPE.ENEMY && e.st < ST.DEAD;
      const step = 64 / size;
      let xa = Math.ceil(x0), xb = Math.floor(x0 + size - 0.001); if (xa < 0) xa = 0; if (xb >= W) xb = W - 1;
      let ya = Math.ceil(top), yb = Math.floor(bottom - 0.001); if (ya < 0) ya = 0; if (yb >= VH) yb = VH - 1;
      for (let x = xa; x <= xb; x++) {
        if (dz >= zbuf[x]) continue;
        const tx = ((x - x0) * step) & 63; let tp = (ya - top) * step; let off = ya * W + x;
        for (let y = ya; y <= yb; y++) {
          const c = img[((tp & 63) << 6) | tx]; tp += step;
          if (c >>> 24) fb[off] = flash ? (0xffc0c0c0 + ((c >>> 2) & 0x3f3f3f)) >>> 0 : s >= 256 ? c : (0xff000000 | ((fogB + ((((c >> 16) & 255) - fogB) * s >> 8)) << 16) | ((fogG + ((((c >> 8) & 255) - fogG) * s >> 8)) << 8) | (fogR + (((c & 255) - fogR) * s >> 8))) >>> 0;
          off += W;
        }
      }
    }
  };

  /** Explored map, `cell` px per tile, centred on the player. Colours come from the episode. */
  R.automap = (x, y, size, cell, colors) => {
    const p = sim.player; const half = (size / cell / 2) | 0; const pcx = p.x | 0, pcy = p.y | 0;
    dim(fb, W, H, x, y, size, size, 70);
    for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) {
      const cx = pcx + i, cy = pcy + j; if (cx < 0 || cy < 0 || cx >= MAPW || cy >= MAPH) continue;
      const idx = (cy << 5) | cx; if (!seen[idx]) continue;
      const px = x + (i + half) * cell, py = y + (j + half) * cell; if (px + cell > x + size || py + cell > y + size) continue;
      const di = doorIdx[idx]; const sp = sim.special[idx];
      const c = sp === 1 ? colors.exit : sp >= 2 ? (sim.switches[sp - 2].on ? colors.swOn : colors.sw) : wallTex[idx] ? colors.wall
        : di >= 0 ? (doors[di].secret ? (doors[di].open > 0 ? colors.door : colors.wall) : doors[di].locked ? colors.locked : colors.door) : colors.floor;
      rect(fb, W, H, px, py, cell, cell, c);
    }
    const cxp = x + half * cell + ((p.x - pcx) * cell | 0), cyp = y + half * cell + ((p.y - pcy) * cell | 0);
    rect(fb, W, H, cxp - 1, cyp - 1, 3, 3, colors.you);
    rect(fb, W, H, cxp + Math.round(Math.cos(p.a) * 3), cyp + Math.round(Math.sin(p.a) * 3), 1, 1, colors.you);
    rect(fb, W, H, cxp + Math.round(Math.cos(p.a) * 2), cyp + Math.round(Math.sin(p.a) * 2), 1, 1, colors.you);
  };

  return R;
}
