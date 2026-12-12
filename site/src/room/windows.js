// North window wall: floor-to-ceiling glazing, roller shades (one per bay), a wall keypad, and the
// Southern-California vista beyond the glass (painted layers at real depths, so walking the room gives parallax).
//
// API (ctx.room.windows):
//   setShade(i, t, opts)   t: 0 = fully up … 1 = fully down. opts: { animate=true, duration, delay, silent }
//   setAll(t, opts)        opts also takes { stagger } (seconds between bays, west → east)
//   toggleShade(i)
//   openness               getter, 0..1 average of how open the shades are
//   setTimeOfDay(hour, { animate })   0..24, tints sky, vista and the sun
//   cycleTime()            easter egg: next of day → golden hour → dusk → night
//   timeOfDay / timeName   getters
//   mainLevel              0..1, owned by room/lights.js: how far the ceiling lights are up. With them off the
//                          ambient falls to what the hour gives through the glass (and turns moonlight-blue at night)
//   daylight               getter, 0 (night) .. 1 (noon)
//   group, shades[], vista
// Bus: emits "shades" (openness) whenever it changes, and "timeofday" (name, hour).
// Interactives: shade-0 … shade-4, shades-up, shades-half, shades-down, window-glass.

import { sunSafe } from './shell.js';
import { bake } from '../core/bake.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export async function build(ctx) {
  const { THREE, T, L, engine, interact, scroll, audio, bus, ui, gsap } = ctx;
  const R = L.ROOM, WN = L.WINDOWS, PAL = T.PAL;
  const z0 = WN.z, width = R.x1 - R.x0, bays = WN.bays, bayW = width / bays;
  const sill = WN.sill, head = WN.head, glassH = head - sill;
  const zc = z0 - R.wallT / 2;

  const g = T.group('windows');
  const frame = T.group('window-frame');
  g.add(frame);

  // -------------------------------------------------------------------------------------------
  // Painting toolkit (canvas, storyboard watercolour: flat washes, soft blotches, brown ink lines)
  // -------------------------------------------------------------------------------------------
  const INK = '#3a2618';
  const pick = (r, arr) => arr[(r() * arr.length) | 0];

  function circlePath(c2, list, pad, k = 1, ox = 0, oy = 0) {
    c2.beginPath();
    for (let i = 0; i < list.length; i++) {
      const q = list[i], rr = q[2] * k + pad, x = q[0] + q[2] * ox, y = q[1] + q[2] * oy;
      c2.moveTo(x + rr, y); c2.arc(x, y, rr, 0, TAU);
    }
  }

  /** A clump of leaves: union of circles with an ink rim, a lit side, a shaded side and a few leaf scallops. */
  function foliage(c2, r, cx, cy, w, h, col, lw = 2.5) {
    const list = [[cx, cy, h * 0.36]];
    const n = Math.max(6, Math.round((w / h) * 6));
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = 0.25 + Math.sqrt(r()) * 0.5;
      list.push([cx + Math.cos(a) * d * w * 0.5, cy + Math.sin(a) * d * h * 0.42, h * (0.2 + r() * 0.15)]);
    }
    if (lw > 0) { c2.fillStyle = col.ink || INK; circlePath(c2, list, lw); c2.fill(); }
    c2.fillStyle = col.base; circlePath(c2, list, 0); c2.fill();
    c2.save();
    c2.globalAlpha = 0.55; c2.fillStyle = col.light; circlePath(c2, list, 0, 0.6, -0.22, -0.3); c2.fill();
    c2.globalAlpha = 0.3; c2.fillStyle = col.dark; circlePath(c2, list, 0, 0.55, 0.24, 0.34); c2.fill();
    if (lw > 0) {
      c2.globalAlpha = 0.42; c2.strokeStyle = col.ink || INK; c2.lineWidth = Math.max(1, lw * 0.6); c2.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const q = list[1 + ((r() * n) | 0)];
        c2.beginPath(); c2.arc(q[0], q[1] + q[2] * 0.15, q[2] * 0.5, Math.PI * (1.05 + r() * 0.2), Math.PI * (1.6 + r() * 0.3)); c2.stroke();
      }
    }
    c2.restore();
  }

  /** Italian cypress: a tall green flame. */
  function cypress(c2, r, x, by, h, w, col, lw = 2) {
    const lean = (r() - 0.5) * w * 0.3;
    const shape = (k, dx) => {
      c2.beginPath(); c2.moveTo(x - (w / 2) * k + dx, by);
      c2.bezierCurveTo(x - w * 0.66 * k + dx, by - h * 0.45, x - w * 0.22 * k + dx + lean, by - h * 0.9, x + lean + dx, by - h * (0.985 + 0.015 * k));
      c2.bezierCurveTo(x + w * 0.22 * k + dx + lean, by - h * 0.9, x + w * 0.66 * k + dx, by - h * 0.45, x + (w / 2) * k + dx, by);
      c2.closePath();
    };
    shape(1, 0); c2.fillStyle = col.base; c2.fill();
    c2.save(); c2.clip();
    c2.globalAlpha = 0.5; c2.fillStyle = col.light; shape(0.55, -w * 0.2); c2.fill();
    c2.globalAlpha = 0.32; c2.fillStyle = col.dark; shape(0.5, w * 0.24); c2.fill();
    c2.globalAlpha = 0.35; c2.strokeStyle = col.ink || INK; c2.lineWidth = Math.max(1, lw * 0.6); c2.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const yy = by - h * (0.12 + r() * 0.7), xx = x + (r() - 0.5) * w * 0.5;
      c2.beginPath(); c2.moveTo(xx, yy); c2.quadraticCurveTo(xx + w * 0.08, yy - h * 0.05, xx - w * 0.02, yy - h * 0.1); c2.stroke();
    }
    c2.restore();
    if (lw > 0) { shape(1, 0); c2.strokeStyle = col.ink || INK; c2.lineWidth = lw; c2.lineJoin = 'round'; c2.stroke(); }
  }

  function frond(c2, cx, cy, ang, len, droop, fill, lw, inkCol) {
    const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
    const tx = cx + dx, ty = cy + dy + droop;
    const mx = cx + dx * 0.5, my = cy + dy * 0.5 - len * 0.24;
    const thick = len * 0.2, steps = 11;
    c2.beginPath(); c2.moveTo(cx, cy); c2.quadraticCurveTo(mx, my, tx, ty);
    for (let i = steps - 1; i >= 0; i--) {
      const u = i / steps, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
      const qx = a * cx + b * mx + c * tx, qy = a * cy + b * (my + thick * 1.7) + c * ty;
      c2.lineTo(qx, qy + (i % 2 ? 1 : 0.35) * thick * 0.6 * Math.sin(u * Math.PI));
    }
    c2.closePath();
    c2.fillStyle = fill; c2.fill();
    if (lw > 0) { c2.strokeStyle = inkCol; c2.lineWidth = lw; c2.lineJoin = 'round'; c2.stroke(); }
    c2.save(); c2.globalAlpha = 0.45; c2.strokeStyle = '#e6f2a8'; c2.lineWidth = Math.max(1, lw * 0.8);
    c2.beginPath(); c2.moveTo(cx, cy); c2.quadraticCurveTo(mx, my + thick * 0.5, tx, ty); c2.stroke(); c2.restore();
  }

  /** Palm crown centred on (cx, cy) with frond length rad. */
  function palmCrown(c2, r, cx, cy, rad, col, lw = 3) {
    const n = 11, order = [];
    for (let i = 0; i < n; i++) order.push(i);
    order.sort((a, b) => Math.abs(b - (n - 1) / 2) - Math.abs(a - (n - 1) / 2)); // outer (drooping) fronds first, upright ones on top
    for (const i of order) {
      const u = i / (n - 1);
      const ang = -Math.PI * 1.14 + u * Math.PI * 1.28 + (r() - 0.5) * 0.14;
      const side = Math.abs(Math.cos(ang));
      const len = rad * (0.74 + r() * 0.26) * (0.86 + 0.14 * side);
      const fill = i % 3 === 0 ? col.dark : i % 3 === 1 ? col.base : col.light;
      frond(c2, cx, cy, ang, len, rad * (0.16 + 0.5 * side * side), fill, lw, col.ink || INK);
    }
    c2.fillStyle = '#8a6238'; c2.strokeStyle = col.ink || INK; c2.lineWidth = lw * 0.8;
    for (const [ox, oy] of [[-0.06, 0.05], [0.05, 0.07], [0, 0.0]]) {
      c2.beginPath(); c2.arc(cx + ox * rad, cy + oy * rad, rad * 0.055, 0, TAU); c2.fill(); if (lw > 0) c2.stroke();
    }
  }

  /** Palm trunk from (bx, by) up to (tx, ty), slightly bowed. */
  function palmTrunk(c2, r, bx, by, tx, ty, w, lw = 3, col = '#b98f62') {
    const cxm = (bx + tx) / 2 + (tx - bx) * 0.6 + w * 0.5, cym = (by + ty) / 2;
    const L1 = [], L2 = [], steps = 16;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
      const x = a * bx + b * cxm + c * tx, y = a * by + b * cym + c * ty;
      const hw = (w / 2) * (1 - 0.38 * u) * (i === 0 ? 1.25 : 1);
      L1.push([x - hw, y]); L2.push([x + hw, y]);
    }
    c2.beginPath(); c2.moveTo(L1[0][0], L1[0][1]);
    for (const p of L1) c2.lineTo(p[0], p[1]);
    for (let i = L2.length - 1; i >= 0; i--) c2.lineTo(L2[i][0], L2[i][1]);
    c2.closePath(); c2.fillStyle = col; c2.fill();
    c2.save(); c2.clip();
    c2.globalAlpha = 0.28; c2.fillStyle = '#5a3a1c';
    c2.beginPath(); c2.moveTo(L2[0][0], L2[0][1]);
    for (const p of L2) c2.lineTo(p[0], p[1]);
    for (let i = L1.length - 1; i >= 0; i--) c2.lineTo(L1[i][0] + w * 0.62, L1[i][1]);
    c2.closePath(); c2.fill();
    c2.globalAlpha = 0.4; c2.strokeStyle = '#6b4526'; c2.lineWidth = Math.max(1, lw * 0.6);
    for (let i = 1; i < steps; i++) {
      c2.beginPath(); c2.moveTo(L1[i][0], L1[i][1] + (r() - 0.5) * 3);
      c2.quadraticCurveTo((L1[i][0] + L2[i][0]) / 2, L1[i][1] + w * 0.22, L2[i][0], L2[i][1] + (r() - 0.5) * 3); c2.stroke();
    }
    c2.restore();
    if (lw > 0) {
      c2.strokeStyle = INK; c2.lineWidth = lw; c2.lineJoin = 'round';
      c2.beginPath(); c2.moveTo(L1[0][0], L1[0][1]); for (const p of L1) c2.lineTo(p[0], p[1]); c2.stroke();
      c2.beginPath(); c2.moveTo(L2[0][0], L2[0][1]); for (const p of L2) c2.lineTo(p[0], p[1]); c2.stroke();
    }
  }

  /** Watercolour bloom: soft light/dark blotches that only touch what is already painted. */
  function blotch(c2, r, w, h, n, strength) {
    c2.save(); c2.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, rad = h * (0.1 + r() * 0.3), dark = r() > 0.5, a = strength * (0.4 + r() * 0.6);
      for (let ox = -w; ox <= w; ox += w) {
        const gr = c2.createRadialGradient(x + ox, y, 0, x + ox, y, rad);
        gr.addColorStop(0, dark ? `rgba(70,50,20,${a})` : `rgba(255,248,214,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c2.fillStyle = gr; c2.fillRect(x + ox - rad, y - rad, rad * 2, rad * 2);
      }
    }
    c2.restore();
  }

  /** Paint the same thing three times, shifted by one tile, so the texture wraps seamlessly. */
  function tiled(c2, w, seed, fn) {
    for (let ox = -w; ox <= w; ox += w) {
      c2.save(); c2.translate(ox, 0); fn(T.rng(seed), ox === 0); c2.restore();
    }
  }

  const GREENS = {
    near: { base: '#6f9d47', light: '#a7cb63', dark: '#3f6d2e', ink: '#35301a' },
    mid: { base: '#7ba353', light: '#aacd72', dark: '#4c7a3a', ink: '#3f3a22' },
    olive: { base: '#8ea35a', light: '#b9c97c', dark: '#5f7d44', ink: '#4a4428' },
    deep: { base: '#55833f', light: '#86ad55', dark: '#33592b', ink: '#2c3018' },
    far: { base: '#86a777', light: '#aec695', dark: '#5f8463', ink: '#55604a' },
  };

  // ------------------------------------------------------------------ layer painters ----------
  const G_Y = -3.2; // ground level outside (the office sits a storey up, so treetops fill the lower glass)

  function paintFarHills(c2, w, h) {
    const ridge = (x, base, a, p) => base + a * (Math.sin((x / w) * TAU * 2 + p) * 0.5 + Math.sin((x / w) * TAU * 5 + p * 2.3) * 0.3 + Math.sin((x / w) * TAU * 11 + p * 4.1) * 0.12);
    const band = (base, amp, phase, top, bot, inkA) => {
      c2.beginPath(); c2.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) c2.lineTo(x, ridge(x, base, amp, phase));
      c2.lineTo(w, h); c2.closePath();
      const gr = c2.createLinearGradient(0, base - amp, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot);
      c2.fillStyle = gr; c2.fill();
      c2.beginPath();
      for (let x = 0; x <= w; x += 8) { const y = ridge(x, base, amp, phase); if (x === 0) c2.moveTo(x, y); else c2.lineTo(x, y); }
      c2.strokeStyle = `rgba(88,74,116,${inkA})`; c2.lineWidth = 1.6; c2.stroke();
    };
    band(h * 0.5, h * 0.2, 0.6, '#aaa6d2', '#d8d8ea', 0.55);
    band(h * 0.62, h * 0.13, 2.9, '#b7b3d0', '#e3e2ec', 0.45);
    const r = T.rng(11);
    c2.strokeStyle = 'rgba(110,98,150,0.2)'; c2.lineWidth = 1.2; c2.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = ridge(x, h * 0.5, h * 0.2, 0.6) + 6 + r() * h * 0.2, len = 8 + r() * 16;
      c2.beginPath(); c2.moveTo(x, y); c2.lineTo(x + len * 0.6, y + len); c2.stroke();
    }
    blotch(c2, T.rng(12), w, h, 26, 0.12);
  }

  function paintNearHills(c2, w, h) {
    const ridge = (x, base, a, p) => base + a * (Math.sin((x / w) * TAU * 3 + p) * 0.5 + Math.sin((x / w) * TAU * 7 + p * 1.7) * 0.28 + Math.sin((x / w) * TAU * 16 + p * 3.3) * 0.1);
    const trace = (base, amp, phase) => { for (let x = 0; x <= w; x += 6) { const y = ridge(x, base, amp, phase); if (x === 0) c2.moveTo(x, y); else c2.lineTo(x, y); } };
    const band = (base, amp, phase, top, bot) => {
      c2.beginPath(); c2.moveTo(0, h); c2.lineTo(0, ridge(0, base, amp, phase)); trace(base, amp, phase); c2.lineTo(w, h); c2.closePath();
      const gr = c2.createLinearGradient(0, base - amp, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot);
      c2.fillStyle = gr; c2.fill();
      c2.beginPath(); trace(base, amp, phase); c2.strokeStyle = 'rgba(86,74,44,0.6)'; c2.lineWidth = 1.8; c2.stroke();
    };
    band(h * 0.42, h * 0.2, 1.1, '#c2bd88', '#a9b683');
    tiled(c2, w, 21, (r) => {
      for (let i = 0; i < 46; i++) {
        const x = r() * w, y = ridge(x, h * 0.42, h * 0.2, 1.1) + 5 + r() * h * 0.16, s = 7 + r() * 9;
        foliage(c2, r, x, y, s * 2.4, s, GREENS.far, 1);
      }
      for (let i = 0; i < 9; i++) { // hillside homes: a white dot with a red lid
        const x = r() * w, y = ridge(x, h * 0.42, h * 0.2, 1.1) + 12 + r() * h * 0.1, s = 9 + r() * 5;
        c2.fillStyle = '#f6ecd6'; c2.fillRect(x, y - s * 0.6, s * 1.5, s * 0.6);
        c2.fillStyle = '#c66a44'; c2.beginPath(); c2.moveTo(x - 2, y - s * 0.6); c2.lineTo(x + s * 0.4, y - s); c2.lineTo(x + s * 1.1, y - s); c2.lineTo(x + s * 1.5 + 2, y - s * 0.6); c2.closePath(); c2.fill();
        c2.strokeStyle = 'rgba(70,50,30,0.55)'; c2.lineWidth = 1; c2.strokeRect(x, y - s * 0.6, s * 1.5, s * 0.6);
      }
    });
    band(h * 0.64, h * 0.12, 4.0, '#a5b672', '#8fa868');
    tiled(c2, w, 22, (r) => {
      for (let i = 0; i < 60; i++) {
        const x = r() * w, y = ridge(x, h * 0.64, h * 0.12, 4.0) + 2 + r() * h * 0.3, s = 9 + r() * 12;
        if (r() > 0.82) cypress(c2, r, x, y + s * 0.4, s * 2.6, s * 0.7, GREENS.far, 1);
        else foliage(c2, r, x, y, s * 2.6, s, GREENS.olive, 1.2);
      }
    });
    blotch(c2, T.rng(23), w, h, 30, 0.1);
  }

  const midWindows = []; // [x, y, w, h] px in the mid-band canvas: reused by the night-lights overlay
  function house(c2, r, x, by, w, h, collect) {
    const wallC = pick(r, ['#f7ecd4', '#f3dfc4', '#f0e8dc', '#f5dcbc', '#ece4cf', '#f9e7cf']);
    const roofC = pick(r, ['#c9643e', '#bb573a', '#d2734b', '#c26a48']);
    const lw = 2.2;
    c2.lineJoin = 'round'; c2.strokeStyle = INK; c2.lineWidth = lw;
    c2.fillStyle = wallC; c2.fillRect(x, by - h, w, h);
    c2.fillStyle = 'rgba(128,84,60,0.17)'; c2.fillRect(x + w * 0.64, by - h, w * 0.36, h);
    c2.strokeRect(x, by - h, w, h);
    const rh = h * (0.36 + r() * 0.14), ov = w * 0.07, gable = r() > 0.6;
    const roofPath = () => {
      c2.beginPath();
      if (gable) { c2.moveTo(x - ov, by - h); c2.lineTo(x + w / 2, by - h - rh * 1.25); c2.lineTo(x + w + ov, by - h); }
      else { c2.moveTo(x - ov, by - h); c2.lineTo(x + w * 0.2, by - h - rh); c2.lineTo(x + w * 0.8, by - h - rh); c2.lineTo(x + w + ov, by - h); }
      c2.closePath();
    };
    roofPath(); c2.fillStyle = roofC; c2.fill();
    c2.save(); c2.clip();
    c2.fillStyle = 'rgba(255,214,170,0.28)'; c2.fillRect(x - ov, by - h - rh * 1.3, w * 0.5, rh * 1.3);
    c2.strokeStyle = 'rgba(96,40,20,0.4)'; c2.lineWidth = 1.2;
    for (let yy = by - h - rh * 1.25 + 7; yy < by - h - 2; yy += 7) {
      c2.beginPath();
      for (let xx = x - ov; xx < x + w + ov; xx += 9) { c2.moveTo(xx, yy); c2.quadraticCurveTo(xx + 4.5, yy + 3.2, xx + 9, yy); }
      c2.stroke();
    }
    c2.restore();
    roofPath(); c2.strokeStyle = INK; c2.lineWidth = lw; c2.stroke();
    if (r() > 0.45) { // chimney
      const cx = x + w * (0.25 + r() * 0.5), ch = rh * 0.7;
      c2.fillStyle = wallC; c2.fillRect(cx, by - h - rh - ch * 0.5, w * 0.07, ch); c2.strokeRect(cx, by - h - rh - ch * 0.5, w * 0.07, ch);
    }
    const cols = w > 190 ? 4 : 3, floors = h > 100 ? 2 : 1;
    const ww = w * 0.13, wh = Math.min(h * 0.24, ww * 1.5);
    const doorCol = (r() * cols) | 0;
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const wx = x + w * (0.12 + (c / (cols - 1)) * 0.76) - ww / 2, wy = by - h + h * (floors === 2 ? 0.13 + f * 0.47 : 0.24);
      if (f === floors - 1 && c === doorCol) {
        const dh = (by - wy) * 0.96;
        c2.fillStyle = '#7d5232'; c2.beginPath(); c2.moveTo(wx, by); c2.lineTo(wx, by - dh + ww / 2); c2.arc(wx + ww / 2, by - dh + ww / 2, ww / 2, Math.PI, 0); c2.lineTo(wx + ww, by); c2.closePath(); c2.fill(); c2.stroke();
        continue;
      }
      c2.fillStyle = '#6b8ea4'; c2.fillRect(wx, wy, ww, wh);
      c2.fillStyle = 'rgba(255,255,255,0.35)'; c2.beginPath(); c2.moveTo(wx, wy + wh); c2.lineTo(wx, wy + wh * 0.4); c2.lineTo(wx + ww * 0.6, wy); c2.lineTo(wx + ww, wy); c2.closePath(); c2.fill();
      c2.strokeStyle = '#fbf4e2'; c2.lineWidth = 3; c2.strokeRect(wx, wy, ww, wh);
      c2.strokeStyle = INK; c2.lineWidth = 1.4; c2.strokeRect(wx - 1.5, wy - 1.5, ww + 3, wh + 3);
      c2.beginPath(); c2.moveTo(wx + ww / 2, wy); c2.lineTo(wx + ww / 2, wy + wh); c2.stroke();
      c2.lineWidth = lw;
      if (collect) midWindows.push([wx, wy, ww, wh]);
    }
  }

  function paintMid(c2, w, h, ppm) {
    const Y = (m) => h - (m - G_Y) * ppm;
    tiled(c2, w, 31, (r, collect) => {
      // back row: tall trees and distant palms poking over the roofs
      for (let i = 0; i < 20; i++) {
        const x = r() * w, top = 0.1 + r() * 2.0, k = r();
        if (k > 0.72) cypress(c2, r, x, Y(-2), (top + 2.4) * ppm, (0.8 + r() * 0.4) * ppm, GREENS.deep, 2);
        else if (k > 0.5) {
          const ty = Y(top + 1.5), tx = x + (r() - 0.5) * 26;
          palmTrunk(c2, r, x, Y(-2), tx, ty, 0.2 * ppm, 1.6, '#b0895f');
          palmCrown(c2, r, tx, ty, (0.85 + r() * 0.35) * ppm, GREENS.deep, 1.6);
        } else foliage(c2, r, x, Y(top - 0.8), (2.8 + r() * 2.2) * ppm, (1.7 + r() * 1.0) * ppm, GREENS.mid, 2.2);
      }
      // houses stepping down the street
      let x = 20;
      while (x < w - 60) {
        const hw = (2.5 + r() * 1.9) * ppm, hh = (1.25 + r() * 1.05) * ppm, base = Y(-2.2 + r() * 0.9);
        house(c2, r, x, base, hw, hh, collect);
        x += hw + (0.5 + r() * 1.7) * ppm;
        if (r() > 0.35) foliage(c2, r, x - 0.6 * ppm, base - 0.7 * ppm, 1.9 * ppm, 1.35 * ppm, GREENS.mid, 2.2);
        if (r() > 0.7) cypress(c2, r, x - 0.3 * ppm, base, (2.3 + r() * 1.2) * ppm, 0.62 * ppm, GREENS.deep, 2);
      }
      // front hedge + garden trees that anchor the houses
      for (let i = 0; i < 26; i++) {
        const xx = r() * w;
        foliage(c2, r, xx, Y(-2.45 + r() * 0.45), (2.0 + r() * 1.8) * ppm, (1.0 + r() * 0.6) * ppm, r() > 0.5 ? GREENS.mid : GREENS.olive, 2.2);
      }
    });
    c2.fillStyle = '#5f8a45'; c2.fillRect(0, Y(-2.75), w, h - Y(-2.75));
    blotch(c2, T.rng(33), w, h, 34, 0.1);
  }

  function paintMidLights(c2, w, h) {
    const r = T.rng(34);
    c2.globalCompositeOperation = 'lighter';
    for (const [wx, wy, ww, wh] of midWindows) {
      if (r() > 0.72) continue;
      const warm = r() > 0.25;
      for (let ox = -w; ox <= w; ox += w) {
        const cx = wx + ww / 2 + ox, cy = wy + wh / 2, rad = ww * 2.6;
        const gr = c2.createRadialGradient(cx, cy, 0, cx, cy, rad);
        gr.addColorStop(0, warm ? 'rgba(255,196,110,0.5)' : 'rgba(170,205,255,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c2.fillStyle = gr; c2.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
        c2.fillStyle = warm ? '#ffdf9c' : '#cfe4ff'; c2.fillRect(wx + ox + 1, wy + 1, ww - 2, wh - 2);
      }
    }
  }

  function paintTreeline(c2, w, h, ppm) {
    const Y = (m) => h - (m - G_Y) * ppm;
    const crest = (x) => -0.75 + 0.85 * Math.sin((x / w) * TAU * 2 + 0.8) + 0.4 * Math.sin((x / w) * TAU * 5 + 2.2); // metres: where the canopy tops out
    tiled(c2, w, 41, (r) => {
      for (let i = 0; i < 9; i++) { // spires behind the canopy
        const x = r() * w;
        cypress(c2, r, x, Y(-2.6), (crest(x) + 3.2 + r() * 1.3) * ppm, (0.9 + r() * 0.4) * ppm, GREENS.deep, 2.6);
      }
      for (let row = 0; row < 3; row++) {
        const n = 13 + row * 3;
        for (let i = 0; i < n; i++) {
          const x = ((i + r() * 0.8) / n) * w;
          const top = crest(x) - row * 0.95 + (r() - 0.5) * 0.6;
          const cw = (3.4 + r() * 2.4) * ppm, ch = (2.1 + r() * 0.9) * ppm;
          foliage(c2, r, x, Y(top) + ch * 0.45, cw, ch, row === 0 ? GREENS.mid : row === 1 ? GREENS.near : GREENS.deep, 2.8);
        }
      }
    });
    c2.fillStyle = '#4a7836'; c2.fillRect(0, Y(-2.6), w, h - Y(-2.6));
    blotch(c2, T.rng(43), w, h, 40, 0.11);
  }

  function paintHedge(c2, w, h, ppm) {
    const Y = (m) => h - (m - G_Y) * ppm;
    tiled(c2, w, 51, (r) => {
      for (let row = 0; row < 2; row++) {
        const n = 9 + row * 2;
        for (let i = 0; i < n; i++) {
          const x = ((i + r() * 0.7) / n) * w;
          const top = -1.5 + 0.4 * Math.sin((x / w) * TAU * 3 + 1.4) - row * 0.5 + (r() - 0.5) * 0.3;
          const cw = (1.7 + r() * 1.1) * ppm, ch = (1.0 + r() * 0.5) * ppm;
          foliage(c2, r, x, Y(top) + ch * 0.45, cw, ch, row === 0 ? GREENS.near : GREENS.deep, 3.2);
          if (r() > 0.45) { // bougainvillea
            const fx = x + (r() - 0.5) * cw * 0.5, fy = Y(top) + ch * (0.3 + r() * 0.3);
            for (let k = 0; k < 16; k++) {
              c2.fillStyle = pick(r, ['#e2478f', '#f06aa9', '#c93a7c', '#f7a1c8']);
              c2.beginPath(); c2.arc(fx + (r() - 0.5) * cw * 0.42, fy + (r() - 0.5) * ch * 0.4, 3 + r() * 4, 0, TAU); c2.fill();
            }
          }
        }
      }
    });
    c2.fillStyle = '#3f6d2e'; c2.fillRect(0, Y(-2.45), w, h - Y(-2.45));
    blotch(c2, T.rng(53), w, h, 30, 0.12);
  }

  // Cloud sheet for the sky shader. Channels: R = coverage, G = light (1 lit top … 0.5 underside), B = ink rim.
  function paintClouds(c2, w, h) {
    c2.fillStyle = '#000'; c2.fillRect(0, 0, w, h);
    tiled(c2, w, 61, (r) => {
      for (let i = 0; i < 17; i++) {
        const v = Math.pow(r(), 1.25);
        const cy = h * (0.93 - v * 0.74), cw = (110 + r() * 190) * (0.5 + v * 0.95), ch = cw * (0.2 + r() * 0.1), cx = r() * w;
        const list = [], n = 5 + ((r() * 4) | 0);
        for (let k = 0; k < n; k++) {
          const u = k / (n - 1), arch = Math.sin(u * Math.PI), rad = ch * (0.36 + 0.6 * arch * (0.7 + r() * 0.5));
          list.push([cx + (u - 0.5) * cw * 0.8, cy - rad * 0.7, rad]);
        }
        c2.save(); c2.beginPath(); c2.rect(cx - cw, cy - ch * 5, cw * 2, ch * 5 + 2.5); c2.clip();
        c2.fillStyle = 'rgb(255,170,255)'; circlePath(c2, list, 2.5); c2.fill();
        c2.restore();
        c2.save(); c2.beginPath(); c2.rect(cx - cw, cy - ch * 5, cw * 2, ch * 5); c2.clip();
        c2.fillStyle = 'rgb(255,255,0)'; circlePath(c2, list, 0); c2.fill();
        circlePath(c2, list, 0); c2.clip();
        const gr = c2.createLinearGradient(0, cy - ch * 1.1, 0, cy);
        gr.addColorStop(0, 'rgba(255,110,0,0)'); gr.addColorStop(1, 'rgba(255,110,0,0.95)');
        c2.fillStyle = gr; c2.fillRect(cx - cw, cy - ch * 1.1, cw * 2, ch * 1.1);
        c2.restore();
      }
    });
  }

  // ------------------------------------------------------------------ time of day -------------
  const COLS = ['top', 'mid', 'hor', 'sunGlow', 'cloud', 'cloudShade', 'tFar', 'tMid', 'tNear', 'tOut', 'light'];
  const NUMS = ['glow', 'stars', 'lamps', 'sk', 'hk', 'el', 'az', 'fab', 'off', 'dl']; // off = ambient left with the ceiling lights out; dl = daylight 0..1
  const mk = (h, o) => { const k = { h }; for (const c of COLS) k[c] = new THREE.Color(o[c]); for (const n of NUMS) k[n] = o[n]; return k; };
  const NIGHT = { top: '#0a0f2c', mid: '#18214f', hor: '#3b4278', sunGlow: '#9fb4ff', cloud: '#5b6696', cloudShade: '#2c3564', tFar: '#3d4673', tMid: '#3a4370', tNear: '#2b345c', tOut: '#414a78', light: '#9db6ff', glow: 0.0, stars: 1, lamps: 1, sk: 0.22, hk: 0.8, el: -20, az: -30, fab: 0.03, off: 0.2, dl: 0 };
  const DAY = { top: '#3f8fdd', mid: '#93c9f1', hor: '#e2f1f4', sunGlow: '#fff6dc', cloud: '#f1f2ef', cloudShade: '#bccde0', tFar: '#ffffff', tMid: '#ffffff', tNear: '#ffffff', tOut: '#ffffff', light: '#fff0d0', glow: 0.75, stars: 0, lamps: 0, sk: 0.62, hk: 1, el: 38, az: -24, fab: 0.42, off: 0.42, dl: 1 };
  const GOLD = { top: '#4f86cf', mid: '#f1c58c', hor: '#ffb765', sunGlow: '#ffd08a', cloud: '#ffe3bd', cloudShade: '#e89a78', tFar: '#ffcfa2', tMid: '#ffdcae', tNear: '#f6d09c', tOut: '#ffe2b4', light: '#ffc27c', glow: 0.8, stars: 0, lamps: 0.1, sk: 0.8, hk: 0.96, el: 8.5, az: -30, fab: 0.55, off: 0.4, dl: 0.8 };
  const DUSK = { top: '#2c2f6b', mid: '#a0608f', hor: '#ff8d5c', sunGlow: '#ff9a62', cloud: '#f09a8c', cloudShade: '#7a4f8c', tFar: '#8d6c9c', tMid: '#8a6a8f', tNear: '#6f5a80', tOut: '#8f789c', light: '#ff9d86', glow: 0.72, stars: 0.3, lamps: 0.85, sk: 0.36, hk: 0.86, el: -1.5, az: -34, fab: 0.16, off: 0.27, dl: 0.35 };
  const DAWN = { ...DUSK, mid: '#e9a3a0', hor: '#ffd3a0', top: '#5676bd', cloud: '#ffd4c4', lamps: 0.4, stars: 0.12, sk: 0.5, az: 34, light: '#ffc4a8', tFar: '#c9a6b4', tMid: '#c8aab0', tNear: '#b49aa6', tOut: '#d9bcc0', fab: 0.3, off: 0.3, dl: 0.45 };
  const KEYS = [mk(0, NIGHT), mk(5.2, NIGHT), mk(6.5, DAWN), mk(8.5, DAY), mk(15.8, DAY), mk(17.7, GOLD), mk(19.25, DUSK), mk(20.75, NIGHT), mk(24, NIGHT)];
  const cur = mk(12, DAY);
  const PRESETS = [
    { id: 'day', h: 12.5, toast: 'Noon. Peak productivity. Allegedly.' },
    { id: 'golden', h: 17.7, toast: 'Golden hour. Every spreadsheet looks like a pitch deck.' },
    { id: 'dusk', h: 19.25, toast: 'Dusk. Also known as “one last thing” o’clock.' },
    { id: 'night', h: 23, toast: 'Night shift. The good ideas and the terrible ones clock in.' },
  ];
  const tod = { h: 12 };
  const nameOf = (h) => (h < 5.6 || h >= 20.2 ? 'night' : h < 7.6 ? 'dawn' : h < 16.6 ? 'day' : h < 18.5 ? 'golden' : 'dusk');

  function sampleTod(hour) {
    const h = ((hour % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    let u = clamp01((h - a.h) / (b.h - a.h)); u = u * u * (3 - 2 * u);
    for (let k = 0; k < COLS.length; k++) cur[COLS[k]].copy(a[COLS[k]]).lerp(b[COLS[k]], u);
    for (let k = 0; k < NUMS.length; k++) cur[NUMS[k]] = a[NUMS[k]] + (b[NUMS[k]] - a[NUMS[k]]) * u;
    cur.h = h;
  }

  // ------------------------------------------------------------------ vista -------------------
  const vista = T.group('vista');
  vista.position.set(0, 0, z0);
  const tinted = { far: [], mid: [], near: [] };

  const dirFrom = (azDeg, elDeg, out) => out.set(Math.sin(azDeg * DEG) * Math.cos(elDeg * DEG), Math.sin(elDeg * DEG), -Math.cos(azDeg * DEG) * Math.cos(elDeg * DEG));
  const cloudTex = T.canvasTex(2048, 512, paintClouds, { srgb: false, aniso: 4 });
  cloudTex.wrapS = THREE.RepeatWrapping; cloudTex.wrapT = THREE.ClampToEdgeWrapping; cloudTex.needsUpdate = true;
  const skyU = {
    cTop: { value: new THREE.Color() }, cMid: { value: new THREE.Color() }, cHor: { value: new THREE.Color() },
    cSun: { value: new THREE.Color() }, cCloud: { value: new THREE.Color() }, cShade: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: dirFrom(21, 9.5, new THREE.Vector3()) }, moonCut: { value: dirFrom(22.3, 10.1, new THREE.Vector3()) },
    glow: { value: 1 }, stars: { value: 0 }, time: { value: 0 }, drift: { value: 0 }, tCloud: { value: cloudTex },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(62, 40, 20, Math.PI * 1.5 - 1.75, 3.5, 0, Math.PI * 0.6),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: skyU,
      vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform vec3 cTop, cMid, cHor, cSun, cCloud, cShade, sunDir, moonDir, moonCut;
        uniform float glow, stars, time, drift; uniform sampler2D tCloud;
        varying vec3 vDir;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          vec3 d = normalize(vDir);
          float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1.0, 1.0));
          vec3 col = mix(cHor, cMid, smoothstep(-0.02, 0.2, d.y));
          col = mix(col, cTop, smoothstep(0.1, 0.72, d.y));
          // watercolour wash: big soft blooms in the paper
          float wash = vnoise(vec2(az * 3.0, el * 5.0)) * 0.6 + vnoise(vec2(az * 9.0 + 4.0, el * 14.0)) * 0.4;
          col *= 0.93 + 0.13 * wash;
          float s = max(dot(d, sunDir), 0.0);
          col += cSun * glow * (smoothstep(0.9990, 0.9996, s) * 0.9 + pow(s, 80.0) * 0.4 + pow(s, 12.0) * 0.2 + pow(s, 3.0) * 0.1);
          // stars + a crescent moon
          vec2 sp = vec2(az, el) * 70.0, ip = floor(sp), fp = fract(sp) - 0.5;
          float hs = hash(ip);
          float star = step(0.86, hs) * smoothstep(0.11, 0.0, length(fp - (vec2(hash(ip + 1.3), hash(ip + 2.7)) - 0.5) * 0.7));
          col += vec3(1.0, 0.96, 0.86) * star * stars * (0.55 + 0.45 * sin(time * 2.4 + hs * 60.0)) * smoothstep(0.0, 0.2, d.y) * (0.5 + hs);
          float md = dot(d, moonDir);
          float moon = smoothstep(0.99925, 0.99945, md) * (1.0 - smoothstep(0.99905, 0.99935, dot(d, moonCut)));
          col += vec3(1.0, 0.95, 0.78) * stars * (moon * 1.25 + pow(max(md, 0.0), 900.0) * 0.22);
          // two decks of drifting clouds
          vec4 k1 = texture2D(tCloud, vec2(az / 1.5708 + drift, (el - 0.015) / 0.3927));
          vec4 k2 = texture2D(tCloud, vec2(az / 3.1416 + 0.37 + drift * 0.55, (el - 0.19) / 0.7854));
          float a1 = k1.r * smoothstep(0.0, 0.07, el), a2 = k2.r * 0.92;
          vec3 c1 = mix(mix(cShade, cCloud, k1.g), cShade * 0.82, k1.b * 0.55);
          vec3 c2 = mix(mix(cShade, cCloud, k2.g), cShade * 0.82, k2.b * 0.55);
          c1 += cSun * glow * pow(s, 6.0) * 0.1; c2 += cSun * glow * pow(s, 6.0) * 0.1;
          col = mix(col, c2, a2);
          col = mix(col, c1, a1);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
  sky.position.y = 1.5; sky.renderOrder = -20; sky.frustumCulled = false;
  vista.add(sky);

  const groundTex = T.canvasTex(256, 256, (c2, w, h) => {
    c2.fillStyle = '#4f7c3a'; c2.fillRect(0, 0, w, h);
    const r = T.rng(8);
    for (let i = 0; i < 40; i++) { c2.fillStyle = r() > 0.5 ? 'rgba(120,160,70,0.25)' : 'rgba(40,80,30,0.25)'; c2.beginPath(); c2.arc(r() * w, r() * h, 10 + r() * 30, 0, TAU); c2.fill(); }
  }, { repeat: [10, 10] });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 40, 0, Math.PI), T.flat('#ffffff', { map: groundTex, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = G_Y; ground.renderOrder = -19;
  vista.add(ground); tinted.near.push(ground.material);

  /** One painted layer wrapped on an arc around the window wall. */
  function arcLayer({ radius, y0, y1, w, h, paint, order, group: grp, span = 3.5, blending }) {
    const ppm = h / (y1 - y0);
    const tex = T.canvasTex(w, h, (c2, cw, chh) => paint(c2, cw, chh, ppm), { aniso: 8 });
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set((radius * span * ppm) / w, 1); tex.needsUpdate = true;
    const mat = T.flat('#ffffff', { map: tex, transparent: true, depthWrite: false, side: THREE.BackSide });
    if (blending) mat.blending = blending;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, y1 - y0, 56, 1, true, Math.PI - span / 2, span), mat);
    mesh.position.y = (y0 + y1) / 2; mesh.renderOrder = order;
    vista.add(mesh);
    if (grp) tinted[grp].push(mat);
    return mesh;
  }
  arcLayer({ radius: 50, y0: G_Y, y1: G_Y + 16, w: 2048, h: 256, paint: paintFarHills, order: -17, group: 'far' });
  arcLayer({ radius: 36, y0: G_Y, y1: G_Y + 11, w: 2048, h: 256, paint: paintNearHills, order: -16, group: 'far' });
  arcLayer({ radius: 21, y0: G_Y, y1: G_Y + 9, w: 2048, h: 512, paint: paintMid, order: -15, group: 'mid' });
  const cityLights = arcLayer({ radius: 20.9, y0: G_Y, y1: G_Y + 9, w: 2048, h: 512, paint: paintMidLights, order: -14, blending: THREE.AdditiveBlending });
  arcLayer({ radius: 11.5, y0: G_Y, y1: G_Y + 8, w: 2048, h: 512, paint: paintTreeline, order: -13, group: 'mid' });
  arcLayer({ radius: 6.4, y0: G_Y, y1: G_Y + 3.7, w: 2048, h: 512, paint: paintHedge, order: -11, group: 'near' });

  // Near palms: separate cut-outs (trunk + crown) so they can sway and slide against everything behind them.
  const crownTex = [71, 72].map((seed) => T.canvasTex(512, 512, (c2) => palmCrown(c2, T.rng(seed), 256, 268, 232, GREENS.near, 5)));
  const trunkTex = [73, 74].map((seed, i) => T.canvasTex(128, 1024, (c2) => palmTrunk(c2, T.rng(seed), 64 - (i ? 26 : -22), 1024, 64 + (i ? 26 : -22), 14, 38, 5)));
  const palms = [];
  const PALMS = [[-52, 10, 3.0, 3.2], [-31, 7.6, 3.3, 3.4], [-12, 9.6, 2.2, 3.0], [13, 8.2, 3.6, 3.4], [37, 9.2, 2.6, 3.2], [57, 8.6, 3.3, 3.3], [-70, 9, 3.5, 3.3], [74, 10, 2.9, 3.2]];
  PALMS.forEach(([az, rad, crownY, size], i) => {
    const v = i % 2, pg = new THREE.Group();
    pg.position.set(Math.sin(az * DEG) * rad, G_Y, -Math.cos(az * DEG) * rad);
    pg.rotation.y = -az * DEG;
    const th = crownY - G_Y, tw = th * 0.125;
    const tm = T.flat('#ffffff', { map: trunkTex[v], transparent: true, depthWrite: false });
    const trunk = T.plane(tw, th, tm); trunk.position.y = th / 2; trunk.renderOrder = -12;
    const cm = T.flat('#ffffff', { map: crownTex[(i + 1) % 2], transparent: true, depthWrite: false });
    const crown = T.plane(size, size, cm);
    crown.position.set(tw * (v ? 0.2 : -0.17), th - 0.05, 0.02); crown.renderOrder = -12;
    if (i % 3 === 0) crown.scale.x = -1;
    pg.add(trunk, crown); vista.add(pg);
    tinted.near.push(tm, cm);
    palms.push({ g: pg, crown, ph: i * 1.7, sp: 0.5 + (i % 3) * 0.13, sx: crown.scale.x });
  });
  // Things that cross the sky: a small flock of gulls now and then, and one very slow blimp.
  const birdTex = T.canvasTex(128, 64, (c2, w, h) => {
    c2.strokeStyle = '#3a3040'; c2.lineWidth = 9; c2.lineCap = 'round'; c2.lineJoin = 'round';
    c2.beginPath(); c2.moveTo(8, 44); c2.quadraticCurveTo(34, 6, 64, 36); c2.quadraticCurveTo(94, 6, 120, 44); c2.stroke();
  });
  const birdM = T.flat('#ffffff', { map: birdTex, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const flock = new THREE.Group(); flock.visible = false;
  const birds = [];
  for (let i = 0; i < 5; i++) {
    const b = T.plane(1.0, 0.5, birdM); b.renderOrder = -15.5;
    b.position.set(-Math.abs(i - 2) * 1.5 - (i % 2) * 0.4, (i - 2) * 0.55 + (i % 2) * 0.3, 0);
    flock.add(b); birds.push(b);
  }
  vista.add(flock);
  const fly = { t: -1, wait: 6, dir: 1, y: 6, r: 29 };
  const blimpTex = T.canvasTex(512, 256, (c2, w, h) => {
    c2.lineJoin = 'round'; c2.lineCap = 'round'; c2.strokeStyle = INK; c2.lineWidth = 6;
    c2.fillStyle = '#c9a24b'; // tail fins behind the hull
    for (const s of [-1, 1]) { c2.beginPath(); c2.moveTo(96, 112 + s * 14); c2.lineTo(34, 112 + s * 74); c2.lineTo(22, 112 + s * 30); c2.lineTo(60, 112 + s * 6); c2.closePath(); c2.fill(); c2.stroke(); }
    c2.beginPath(); c2.ellipse(264, 112, 216, 78, 0, 0, TAU); c2.fillStyle = '#f6ecd6'; c2.fill();
    c2.save(); c2.clip();
    c2.fillStyle = '#1b2a4a'; c2.fillRect(0, 142, w, 80);
    c2.fillStyle = 'rgba(120,84,60,0.16)'; c2.beginPath(); c2.ellipse(264, 176, 230, 70, 0, 0, TAU); c2.fill();
    c2.fillStyle = '#d8b25a'; c2.fillRect(0, 136, w, 9);
    c2.restore();
    c2.beginPath(); c2.ellipse(264, 112, 216, 78, 0, 0, TAU); c2.stroke();
    c2.fillStyle = '#8a5527'; c2.beginPath(); c2.roundRect(214, 190, 104, 30, 9); c2.fill(); c2.stroke(); // gondola
    c2.fillStyle = '#cfe9f3'; for (let k = 0; k < 4; k++) c2.fillRect(226 + k * 21, 197, 13, 9);
    c2.fillStyle = INK; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.font = '54px "Patrick Hand", "Comic Sans MS", cursive';
    c2.fillText('CHADOWS 95', 268, 98);
  });
  const blimp = T.plane(5.2, 2.6, T.flat('#ffffff', { map: blimpTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  blimp.renderOrder = -16.5;
  vista.add(blimp); tinted.far.push(blimp.material); tinted.mid.push(birdM);
  T.noOutline(vista);
  g.add(vista);

  function applyTod(hour) {
    sampleTod(hour);
    skyU.cTop.value.copy(cur.top); skyU.cMid.value.copy(cur.mid); skyU.cHor.value.copy(cur.hor);
    skyU.cSun.value.copy(cur.sunGlow); skyU.cCloud.value.copy(cur.cloud); skyU.cShade.value.copy(cur.cloudShade);
    skyU.glow.value = cur.glow; skyU.stars.value = cur.stars;
    dirFrom(cur.az, cur.el, skyU.sunDir.value);
    for (let i = 0; i < tinted.far.length; i++) tinted.far[i].color.copy(cur.tFar);
    for (let i = 0; i < tinted.mid.length; i++) tinted.mid[i].color.copy(cur.tMid);
    for (let i = 0; i < tinted.near.length; i++) tinted.near[i].color.copy(cur.tNear);
    glassM.color.copy(cur.tFar);
    for (let i = 0; i < outdoor.length; i++) outdoor[i].m.color.copy(outdoor[i].base).multiply(cur.tOut);
    cityLights.material.color.setScalar(cur.lamps);
    cityLights.visible = cur.lamps > 0.01;
  }

  // ------------------------------------------------------------------ the wall ----------------
  // every near-white surface on this wall sits in direct sun: sunSafe() rolls the highlight off to cream
  const trimM = sunSafe(T.toon(PAL.trim));
  const trimShadeM = sunSafe(T.toon('#efe6cf'));
  const wallM = sunSafe(T.toon('#ffffff', { map: T.washTex(PAL.wall, { repeat: [3, 1] }) }));

  // header wall up to the ceiling + a stepped white head casing
  frame.add(T.at(T.box(width + 0.2, R.h - head - 0.07, R.wallT + 0.02, wallM), 0, (head + 0.07 + R.h) / 2, zc));
  frame.add(T.at(T.box(width, 0.075, 0.2, trimM, 0.012), 0, head + 0.036, z0 - 0.045));
  frame.add(T.at(T.box(width, 0.03, 0.235, trimM, 0.01), 0, head + 0.082, z0 - 0.04));
  // sill: a low curb with a rounded stool nosing into the room, and an exterior ledge
  frame.add(T.at(T.box(width, sill - 0.012, 0.19, trimShadeM), 0, (sill - 0.012) / 2, z0 - 0.055));
  frame.add(T.at(T.box(width, 0.03, 0.27, trimM, 0.012), 0, sill - 0.012, z0 - 0.03));
  const ledgeM = sunSafe(T.toon('#b9a783'));
  frame.add(T.at(T.box(width + 0.2, 0.06, 0.62, ledgeM), 0, -0.035, z0 - 0.44));

  const mullX = [];
  for (let i = 0; i <= bays; i++) {
    const edge = i === 0 || i === bays;
    const x = R.x0 + i * bayW + (i === 0 ? 0.04 : i === bays ? -0.04 : 0);
    mullX.push(x);
    const wM = edge ? 0.08 : 0.104;
    frame.add(T.at(T.box(wM, glassH, 0.15, trimM), x, sill + glassH / 2, zc));
  }
  const RAIL_LOW = 0.64, RAIL_HIGH = 2.16;
  const glassM = T.glass('#ffffff', 1);
  glassM.map = T.canvasTex(256, 512, (c2, w, h) => {
    c2.clearRect(0, 0, w, h);
    const gr = c2.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(190,226,244,0.1)'); gr.addColorStop(0.5, 'rgba(206,234,243,0.03)'); gr.addColorStop(1, 'rgba(214,236,240,0.1)');
    c2.fillStyle = gr; c2.fillRect(0, 0, w, h);
    const streak = (x, wd, a) => {
      const sg = c2.createLinearGradient(x, 0, x + wd, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, `rgba(255,255,255,${a})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
      c2.save(); c2.transform(1, 0, -0.42, 1, h * 0.21, 0); c2.fillStyle = sg; c2.fillRect(x, h * 0.06, wd, h * 0.62); c2.restore();
    };
    streak(52, 34, 0.2); streak(96, 12, 0.16); streak(150, 22, 0.1);
  });
  const glassPanes = T.group('window-glass');
  for (let i = 0; i < bays; i++) {
    const xa = mullX[i], xb = mullX[i + 1], cx = (xa + xb) / 2, w = xb - xa - 0.08;
    for (const y of [RAIL_LOW, RAIL_HIGH]) {
      const hgt = y === RAIL_LOW ? 0.085 : 0.06;
      frame.add(T.at(T.box(w, hgt, 0.12, trimM), cx, y, zc));
    }
    const pane = T.plane(w, glassH, glassM);
    pane.position.set(cx, sill + glassH / 2, zc);
    glassPanes.add(pane);
  }
  T.shadows(frame);
  T.noOutline(glassPanes);
  g.add(glassPanes);

  // planter boxes on the outside ledge: the nearest thing to the glass, so they slide the most as you walk
  const planters = T.group('planters');
  const outdoor = []; // lit materials that live outside the glass: tinted by the hour
  {
    const r = T.rng(81);
    const potM = T.toon('#c8754a'), potRim = T.toon('#d98a5c'), soilM = T.toon('#5a3d28');
    const leafM = [T.toon(PAL.leaf), T.toon(PAL.leafDark), T.toon('#8fbf58')];
    const bloomM = [T.toon('#e2478f'), T.toon('#f487b6'), T.toon('#f6c343')];
    const agaveM = T.toon('#7fae8e');
    const blob = new THREE.IcosahedronGeometry(1, 1), petal = new THREE.IcosahedronGeometry(1, 0), spike = new THREE.ConeGeometry(0.028, 0.34, 5);
    spike.translate(0, 0.17, 0);
    for (let i = 0; i < bays; i++) {
      const cx = (mullX[i] + mullX[i + 1]) / 2 + (r() - 0.5) * 0.1, pw = bayW - 0.34, pz = z0 - 0.42;
      const p = new THREE.Group(); p.position.set(cx, 0, pz); p.rotation.y = (r() - 0.5) * 0.05;
      p.add(T.at(T.box(pw, 0.2, 0.3, potM, 0.03), 0, 0.095, 0));
      p.add(T.at(T.box(pw + 0.04, 0.045, 0.34, potRim, 0.018), 0, 0.2, 0));
      p.add(T.at(T.box(pw - 0.06, 0.02, 0.24, soilM), 0, 0.222, 0));
      if (i % 2 === 1) { // agave rosette
        for (let a = 0; a < 2; a++) {
          const ag = new THREE.Group(); ag.position.set((a ? 0.3 : -0.28) + (r() - 0.5) * 0.1, 0.22, (r() - 0.5) * 0.05);
          for (let k = 0; k < 11; k++) {
            const s = new THREE.Mesh(spike, agaveM), ang = (k / 11) * TAU + r() * 0.3, tilt = k < 4 ? 0.25 : 0.75 + r() * 0.3;
            s.rotation.set(Math.cos(ang) * tilt, 0, Math.sin(ang) * tilt); s.scale.setScalar(0.8 + r() * 0.5); ag.add(s);
          }
          p.add(ag);
        }
      }
      const n = i % 2 === 1 ? 3 : 7;
      for (let k = 0; k < n; k++) {
        const bx = (k / (n - 1) - 0.5) * (pw - 0.25) + (r() - 0.5) * 0.08, s = 0.1 + r() * 0.07;
        const b = new THREE.Mesh(blob, leafM[(r() * 3) | 0]);
        b.position.set(bx, 0.25 + s * 0.6, (r() - 0.5) * 0.1); b.scale.set(s * 1.25, s, s * 1.1); b.rotation.set(r(), r() * 3, r());
        p.add(b);
        const bm = bloomM[(i + k) % 3];
        for (let f = 0; f < 4; f++) {
          const a = r() * TAU, e = 0.2 + r() * 1.1;
          const fl = new THREE.Mesh(petal, bm); fl.scale.setScalar(0.022 + r() * 0.012);
          fl.position.set(bx + Math.cos(a) * Math.sin(e) * s * 1.2, 0.25 + s * 0.6 + Math.cos(e) * s * 0.95, b.position.z + Math.sin(a) * Math.sin(e) * s);
          p.add(fl);
        }
      }
      planters.add(p);
    }
    T.shadows(planters);
    g.add(planters);
    for (const m of [potM, potRim, soilM, agaveM, ledgeM, ...leafM, ...bloomM]) outdoor.push({ m, base: m.color.clone() });
  }

  // ------------------------------------------------------------------ shades ------------------
  const linen = T.canvasTex(256, 256, (c2, w, h) => {
    const r = T.rng(5);
    c2.fillStyle = '#eadcbc'; c2.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { c2.fillStyle = `rgba(140,104,62,${0.1 + r() * 0.12})`; c2.fillRect(0, y, w, 1.5); }
    for (let x = 0; x < w; x += 4) { c2.fillStyle = `rgba(255,250,236,${0.1 + r() * 0.14})`; c2.fillRect(x, 0, 1.5, h); }
    for (let i = 0; i < 90; i++) { c2.fillStyle = `rgba(128,92,56,${0.14 + r() * 0.16})`; c2.fillRect(r() * w, r() * h, 8 + r() * 34, 1.6); } // slubs
    for (let i = 0; i < 5; i++) { // soft horizontal bands where the roll has taken a set
      const y = r() * h, gr = c2.createLinearGradient(0, y - 14, 0, y + 14);
      gr.addColorStop(0, 'rgba(120,90,50,0)'); gr.addColorStop(0.5, 'rgba(120,90,50,0.09)'); gr.addColorStop(1, 'rgba(120,90,50,0)');
      c2.fillStyle = gr; c2.fillRect(0, y - 14, w, 28); c2.fillRect(0, y - 14 + (y < h / 2 ? h : -h), w, 28);
    }
  });
  linen.wrapS = linen.wrapT = THREE.RepeatWrapping;
  const hemM = sunSafe(T.toon('#dccba4')), stitchM = T.toon('#b79f72');
  const cassM = sunSafe(T.toon('#f6eedb')), capM = sunSafe(T.toon(PAL.steel)), barM = sunSafe(T.toon('#d7bd8c')), tabM = T.toon(PAL.brass), cordM = sunSafe(T.toon('#f8f1e0'));
  const SH_W = bayW - 0.1, TOP_Y = head - 0.055, BAR_UP = head - 0.15, BAR_DOWN = sill + 0.03, TRAVEL = BAR_UP - BAR_DOWN;
  const shades = [];
  const grabM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const startDown = !(scroll.p >= L.P.SHADES_START);
  for (let i = 0; i < bays; i++) {
    const x = (mullX[i] + mullX[i + 1]) / 2;
    const sg = T.group(`shade-${i}`);
    sg.position.set(x, 0, z0);
    // cassette / valance at the head, with end brackets and a shadow reveal
    sg.add(T.at(T.box(SH_W + 0.035, 0.118, 0.105, cassM, 0.022), 0, head - 0.052, 0.082));
    sg.add(T.at(T.box(SH_W + 0.02, 0.014, 0.085, T.toon('#e2d6ba')), 0, head - 0.112, 0.08));
    for (const s of [-1, 1]) sg.add(T.at(T.box(0.014, 0.128, 0.115, capM, 0.004), s * (SH_W / 2 + 0.024), head - 0.052, 0.082));
    const tex = linen.clone(); tex.needsUpdate = true;
    const fabM = sunSafe(T.toon('#ffffff', { map: tex, emissive: '#ffe6bd', emissiveMap: tex, emissiveIntensity: 0.3 }), 0.6, 0.92);
    const fabGeo = new THREE.BoxGeometry(SH_W, 1, 0.008); fabGeo.translate(0, -0.5, 0);
    const fabric = new THREE.Mesh(fabGeo, fabM); fabric.position.set(0, TOP_Y, 0.034);
    const bar = new THREE.Group();
    bar.add(T.box(SH_W + 0.012, 0.042, 0.026, barM, 0.012));
    bar.add(T.at(T.box(SH_W, 0.034, 0.012, hemM), 0, 0.036, -0.004));                  // doubled hem above the bar
    bar.add(T.at(T.box(SH_W - 0.03, 0.004, 0.004, stitchM), 0, 0.05, 0.003));
    for (const s of [-1, 1]) bar.add(T.at(T.box(0.016, 0.05, 0.032, capM, 0.006), s * (SH_W / 2 + 0.008), 0, 0));
    const pull = new THREE.Group(); pull.position.set(0, -0.02, 0.008);
    pull.add(T.at(T.cyl(0.0035, 0.0035, 0.075, cordM, 6), 0, -0.037, 0));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0065, 8, 18), tabM); ring.position.y = -0.093;
    pull.add(ring);
    bar.add(pull);
    bar.position.z = 0.04;
    sg.add(fabric, bar);
    T.shadows(sg);
    // a generous invisible grab zone under the cassette, so a fully raised shade is still easy to catch
    const grab = T.at(T.box(SH_W, 0.42, 0.02, grabM), 0, head - 0.21, 0.06);
    T.noOutline(grab); sg.add(grab);
    g.add(sg);
    const s = { i, x, t: startDown ? 1 : 0, target: startDown ? 1 : 0, b: 0, swing: 0, dirty: true, group: sg, fabric, bar, pull, tex, mat: fabM, drag: null, lastTick: 0 };
    shades.push(s);
    interact.add(sg, {
      id: `shade-${i}`, label: 'Roller shade', cursor: 'ns-resize', highlight: [fabric, bar],
      hint: () => (s.target > 0.5 ? 'Click to roll up · drag to set' : 'Click to pull down · drag to set'),
      onDown: () => { s.drag = { mpp: metresPerPixel(s), moved: 0 }; },
      onDrag: (e) => {
        const d = s.drag; if (!d) return;
        d.moved += Math.abs(e.dy);
        if (d.moved < 6) return;
        if (!d.live) { d.live = true; gsap.killTweensOf(s); s.b = 0; }
        s.t = s.target = clamp01(s.t + (e.dy * d.mpp) / TRAVEL); s.dirty = true;
        if (Math.abs(s.t - s.lastTick) > 0.035) { s.lastTick = s.t; audio.sfx('shade-tick'); }
      },
      onUp: () => { const d = s.drag; s.drag = null; if (d && d.live) { settle(s, s.t > 0.5 ? -1 : 1, 0.5); audio.sfx('shade-stop'); } },
      onClick: () => api.toggleShade(i),
    });
  }

  const _v = new THREE.Vector3(), _f = new THREE.Vector3();
  function metresPerPixel(s) {
    const cam = engine.camera;
    cam.getWorldDirection(_f);
    const depth = Math.max(0.3, _v.set(s.x, 1.4, z0).sub(cam.position).dot(_f));
    return (2 * depth * Math.tan((cam.fov * DEG) / 2)) / innerHeight;
  }

  /** End-of-travel bounce: the bar overshoots a touch and the pull ring swings. dir = +1 bounces downward. */
  function settle(s, dir, amount = 1) {
    gsap.killTweensOf(s, 'b,swing');
    gsap.fromTo(s, { b: 0.045 * dir * amount }, { b: 0, duration: 0.85, ease: 'elastic.out(1.1, 0.32)', onUpdate: () => { s.dirty = true; } });
    gsap.fromTo(s, { swing: 0.55 * amount }, { swing: 0, duration: 1.5, ease: 'elastic.out(1, 0.22)', onUpdate: () => { s.dirty = true; } });
  }

  let openCache = -1, lastEmit = -1;
  function layoutShades() {
    let sum = 0, any = false;
    for (let i = 0; i < shades.length; i++) {
      const s = shades[i];
      sum += 1 - s.t;
      if (!s.dirty) continue;
      s.dirty = false; any = true;
      const barY = Math.min(BAR_UP + 0.012, Math.max(BAR_DOWN - 0.012, BAR_UP - s.t * TRAVEL - s.b));
      const len = TOP_Y - barY;
      s.fabric.scale.y = len;
      s.tex.repeat.set(2.6, len * 1.9);
      s.bar.position.y = barY;
      s.pull.rotation.x = s.swing;
      s.bar.rotation.z = s.b * 0.25;
    }
    openCache = sum / shades.length;
    if (any && Math.abs(openCache - lastEmit) > 0.0015) { lastEmit = openCache; bus.emit('shades', openCache); }
  }

  audio.define('shade-tick', () => audio.noise({ dur: 0.022, vol: 0.09, freq: 1500 + Math.random() * 500, q: 4 }));
  audio.define('shade-stop', () => { audio.tone({ freq: 150, dur: 0.1, vol: 0.2, slide: -50, type: 'triangle' }); audio.noise({ dur: 0.05, vol: 0.16, freq: 700, q: 1.2 }); });
  audio.define('shade-roll', (dur = 1) => {
    audio.noise({ dur, vol: 0.085, freq: 620, q: 3.5, slide: 380 });
    for (let k = 0; k < Math.round(dur * 9); k++) audio.noise({ dur: 0.018, vol: 0.045, freq: 1900, q: 6, at: 0.06 + k * (dur / (dur * 9 + 1)) });
  });
  audio.define('time-skip', () => { [523, 659, 784, 1047].forEach((f, k) => audio.tone({ freq: f, dur: 0.5, vol: 0.07, at: k * 0.07 })); audio.noise({ dur: 0.5, vol: 0.05, freq: 900, q: 0.8, slide: 2600 }); });

  // ------------------------------------------------------------------ keypad ------------------
  const KP_X = mullX.reduce((best, x) => (Math.abs(x - 0.72) < Math.abs(best - 0.72) ? x : best), mullX[0]);
  const keypad = T.group('shade-keypad');
  keypad.position.set(KP_X, 1.3, zc + 0.075);
  keypad.scale.setScalar(1.38); // chunky, and easier to hit from across the room
  keypad.add(T.at(T.box(0.068, 0.178, 0.012, T.toon('#fbf6ea'), 0.009), 0, 0, 0.006));
  keypad.add(T.at(T.box(0.056, 0.166, 0.004, T.toon('#e9e0cc'), 0.006), 0, 0, 0.0125));
  const kpLed = T.at(T.sphere(0.0045, T.glow('#7dffa0', 1.8), 10, 8), 0, 0.074, 0.0155);
  T.noOutline(kpLed); keypad.add(kpLed);
  const iconTex = (kind) => T.canvasTex(64, 48, (c2, w, h) => {
    c2.clearRect(0, 0, w, h);
    c2.strokeStyle = INK; c2.fillStyle = INK; c2.lineWidth = 5; c2.lineCap = 'round'; c2.lineJoin = 'round';
    c2.beginPath();
    if (kind === 'up') { c2.moveTo(16, 31); c2.lineTo(32, 15); c2.lineTo(48, 31); c2.stroke(); }
    else if (kind === 'down') { c2.moveTo(16, 17); c2.lineTo(32, 33); c2.lineTo(48, 17); c2.stroke(); }
    else { c2.moveTo(16, 18); c2.lineTo(48, 18); c2.moveTo(16, 30); c2.lineTo(48, 30); c2.stroke(); }
  });
  const KEYS3 = [
    { id: 'shades-up', kind: 'up', y: 0.047, t: 0, hint: 'All shades up' },
    { id: 'shades-half', kind: 'half', y: 0, t: 0.5, hint: 'All shades to half' },
    { id: 'shades-down', kind: 'down', y: -0.047, t: 1, hint: 'All shades down' },
  ];
  for (const k of KEYS3) {
    const btn = new THREE.Group(); btn.position.set(0, k.y, 0.0145);
    btn.add(T.at(T.box(0.046, 0.037, 0.009, T.toon('#fffdf6'), 0.0045), 0, 0, 0.0045));
    const icon = T.plane(0.03, 0.0225, T.flat('#ffffff', { map: iconTex(k.kind), transparent: true, depthWrite: false }));
    icon.position.z = 0.0097; T.noOutline(icon); btn.add(icon);
    keypad.add(btn);
    interact.add(btn, {
      id: k.id, label: 'Shade keypad', hint: k.hint,
      onClick: () => {
        audio.sfx('click');
        gsap.fromTo(btn.position, { z: 0.0085 }, { z: 0.0145, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
        gsap.fromTo(kpLed.scale, { x: 2.4, y: 2.4, z: 2.4 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'power2.out' });
        api.setAll(k.t, { stagger: 0.09 });
      },
    });
  }
  T.shadows(keypad, false, true);
  g.add(keypad);

  // ------------------------------------------------------------------ glass: look through, click to skip time
  interact.add(glassPanes, {
    id: 'window-glass', label: 'The view', hint: 'Click to fast-forward the day', cursor: 'grab', highlight: false, touchScroll: true,
    onDown: () => document.body.classList.add('is-looking'),
    onDrag: (e) => { if (e.dx || e.dy) bus.emit('lookdrag', e.dx, e.dy); },   // the glass is most of the view: keep drag-to-look working on it
    onUp: () => { document.body.classList.remove('is-looking'); bus.emit('lookdrag:end'); },
    onClick: () => api.cycleTime(),
  });

  // ------------------------------------------------------------------ API ---------------------
  const sun = engine.lights.sun, hemi = engine.lights.hemi;
  const baseSun = sun.intensity, baseHemi = hemi.intensity;
  const hemiSky = hemi.color.clone(), hemiGround = hemi.groundColor.clone();
  const moonSky = new THREE.Color('#8499f0'), moonGround = new THREE.Color('#45477f'); // ambient with the lights out at night
  let rollSfxAt = -10;

  const api = {
    group: g, shades, vista, keypad,
    mainLevel: 1,
    get daylight() { return cur.dl; },
    get openness() { return openCache < 0 ? shades.reduce((a, s) => a + 1 - s.t, 0) / shades.length : openCache; },
    get timeOfDay() { return cur.h; },
    get timeName() { return nameOf(cur.h); },

    setShade(i, t, opts = {}) {
      const s = shades[i]; if (!s) return;
      const { animate = true, delay = 0, silent = false } = opts;
      t = clamp01(t);
      s.target = t;
      gsap.killTweensOf(s);
      if (!animate) { s.t = t; s.b = 0; s.swing = 0; s.dirty = true; return; }
      const dist = Math.abs(t - s.t);
      if (dist < 0.004) { s.t = t; s.dirty = true; return; }
      const dur = opts.duration ?? 0.45 + dist * 0.95, dir = t > s.t ? -1 : 1;
      gsap.to(s, {
        t, duration: dur, delay, ease: 'power2.inOut',
        onStart: () => { if (!silent && engine.time - rollSfxAt > 0.12) { rollSfxAt = engine.time; audio.sfx('shade-roll', dur); } },
        onUpdate: () => { s.dirty = true; },
        onComplete: () => { settle(s, dir); if (!silent) audio.sfx('shade-stop'); },
      });
    },
    setAll(t, opts = {}) {
      const { stagger = 0, ...rest } = opts;
      for (let i = 0; i < shades.length; i++) api.setShade(i, t, { ...rest, delay: (rest.delay || 0) + i * stagger });
    },
    toggleShade(i) { const s = shades[i]; if (s) api.setShade(i, s.target > 0.5 ? 0 : 1); },

    setTimeOfDay(hour, { animate = false, duration = 1.8 } = {}) {
      hour = ((Number(hour) % 24) + 24) % 24;
      gsap.killTweensOf(tod);
      if (!animate) { tod.h = hour; applyTod(hour); bus.emit('timeofday', nameOf(hour), hour); return; }
      let to = hour; if (to < tod.h) to += 24;
      gsap.to(tod, { h: to, duration, ease: 'power2.inOut', onUpdate: () => applyTod(tod.h), onComplete: () => { tod.h = hour; applyTod(hour); bus.emit('timeofday', nameOf(hour), hour); } });
    },
    cycleTime() {
      const h = ((tod.h % 24) + 24) % 24;
      const next = PRESETS.find((p) => p.h > h + 0.6) || PRESETS[0];
      audio.sfx('time-skip');
      ui.toast(next.toast);
      api.setTimeOfDay(next.h, { animate: true });
      return next.id;
    },
  };

  // local time decides the first look
  const now = new Date();
  tod.h = now.getHours() + now.getMinutes() / 60;
  // draw-call diet (core/bake.js): all five planters become one vertex-coloured mesh (tinted by the hour like the
  // materials it replaces); the frame and the fixed parts of each shade fold per material. The vista animates per mesh.
  vista.userData.keep = true; kpLed.userData.keep = true;
  for (const p of planters.children) { p.userData.fold = true; for (const q of p.children) if (q.isGroup) q.userData.fold = true; }
  const plantVc = new Map();
  bake(planters, { vc: plantVc });
  for (const m of plantVc.values()) outdoor.push({ m, base: new THREE.Color(1, 1, 1) });
  bake(g, { interact, keep: new Set([planters]) });
  applyTod(tod.h);
  layoutShades();

  // story: shades are down while the visitor is in the hallway; they roll up west → east as the door swings open
  scroll.cross(L.P.SHADES_START, (dir) => {
    if (dir > 0) api.setAll(0, { stagger: 0.24, duration: 1.25 });
    else api.setAll(1, { stagger: 0.07, duration: 0.7, silent: true });
  });

  engine.onUpdate((dt, t) => {
    layoutShades();
    // light rig follows the shades and the hour (never fully dark)
    const k = 1 - Math.exp(-dt * 3.2), open = openCache;
    sun.intensity += (baseSun * cur.sk * (0.14 + 0.86 * open) - sun.intensity) * k;
    const main = clamp01(api.mainLevel), amb = cur.off + (cur.hk - cur.off) * main;
    hemi.intensity += (baseHemi * amb * (0.8 + 0.2 * open) - hemi.intensity) * k;
    const moon = (1 - main) * (1 - cur.dl);
    hemi.color.copy(hemiSky).lerp(moonSky, moon); hemi.groundColor.copy(hemiGround).lerp(moonGround, moon);
    sun.color.copy(cur.light);
    const fabGlow = 0.05 + cur.fab;
    for (let i = 0; i < shades.length; i++) shades[i].mat.emissiveIntensity = fabGlow;
    // sky + palms
    skyU.drift.value = t * 0.0011;
    skyU.time.value = t;
    // blimp: one lap of the visible sky every ~7 minutes, bobbing a little
    const ba = ((t * 0.0052 + 0.3) % 1) * 2.6 - 1.3;
    blimp.position.set(Math.sin(ba) * 43, 6.7 + Math.sin(t * 0.31) * 0.3, -Math.cos(ba) * 43);
    blimp.rotation.set(0, -ba, Math.sin(t * 0.23) * 0.03);
    // gulls: wait, cross, wait
    if (fly.t < 0) {
      fly.wait -= dt;
      if (fly.wait <= 0 && cur.stars < 0.5) { fly.t = 0; fly.dir = -fly.dir; fly.y = 5.4 + ((t * 7.3) % 3); flock.visible = true; flock.scale.x = fly.dir; }
    } else {
      fly.t += dt / 19;
      const fa = (fly.t * 2.3 - 1.15) * fly.dir;
      flock.position.set(Math.sin(fa) * fly.r, fly.y + Math.sin(fly.t * 9) * 0.4, -Math.cos(fa) * fly.r);
      flock.rotation.y = -fa;
      for (let i = 0; i < birds.length; i++) birds[i].scale.y = Math.cos(t * 7.5 + i * 1.3) * 0.85 + 0.15;
      if (fly.t >= 1) { fly.t = -1; fly.wait = 14 + ((t * 3.1) % 16); flock.visible = false; }
    }
    for (let i = 0; i < palms.length; i++) {
      const p = palms[i], w = Math.sin(t * p.sp + p.ph);
      p.g.rotation.z = w * 0.011;
      p.crown.rotation.z = w * 0.035 + Math.sin(t * p.sp * 2.3 + p.ph) * 0.014;
      p.crown.scale.set(p.sx * (1 + w * 0.012), 1 - w * 0.012, 1);
    }
  });

  ctx.scene.add(g);
  return api;
}
