// CAST SCREEN -> "Uplink": a radar sweep that discovers "devices" — Chad's live public sites, taken from the
// project links. Each blip shows the work name and the hostname only. OK opens the work's dossier.
import { W, H, C, TAU, font, italic, tracked, rr, clamp, damp, smooth, backdrop, decoFrame, makeHints, fit } from './draw.js';

const SX = 318, SY = 404, SR = 226;          // radar scope
const PX = 632, PY = 132, PW = 600, PH = 520; // device panel
const ROW_H = 72, VIEW_Y = PY + 62, VIEW_H = PH - 76;
const SPEEDS = [TAU / 3.6, TAU / 1.9];

export function createUplink(tv) {
  const g0 = tv.g;
  const devices = [];
  for (const p of tv.env.PROJECTS) {
    const link = (p.links || []).find((l) => { try { return !/(^|\.)github\.com$/.test(new URL(l.url).hostname); } catch { return false; } });
    if (!link) continue;
    const host = new URL(link.url).hostname.replace(/^www\./, '');
    g0.font = font(600, 27);
    const name = fit(g0, p.name.replace(/\s*\([^)]*\)\s*$/, '') || p.name, PW - 96);
    g0.font = italic(27);
    const i = devices.length;
    const ang = (i * 2.39996 + 0.7) % TAU, rad = SR * (0.3 + 0.62 * ((i * 0.618034 + 0.2) % 1));
    devices.push({ p, name, host: fit(g0, host, PW - 96), ang, x: SX + Math.cos(ang) * rad, y: SY + Math.sin(ang) * rad, found: false, pulse: 0, slide: 0, order: -1 });
  }
  const found = [];
  let sweep = 0, t = 0, sel = 0, sc = 0, scT = 0, countText = '';

  // static scope face, rendered once
  const face = document.createElement('canvas'); face.width = face.height = SR * 2 + 40;
  {
    const f = face.getContext('2d'), c = SR + 20;
    f.beginPath(); f.arc(c, c, SR + 14, 0, TAU); f.fillStyle = 'rgba(6,10,24,0.8)'; f.fill();
    const rim = f.createLinearGradient(0, 0, c * 2, c * 2);
    rim.addColorStop(0, '#f7dfa0'); rim.addColorStop(0.5, '#c79a4a'); rim.addColorStop(1, '#7a5a22');
    f.strokeStyle = rim; f.lineWidth = 6; f.beginPath(); f.arc(c, c, SR + 12, 0, TAU); f.stroke();
    f.lineWidth = 1.5; f.beginPath(); f.arc(c, c, SR + 2, 0, TAU); f.stroke();
    f.strokeStyle = 'rgba(216,178,90,0.45)'; f.lineWidth = 1.5;
    for (let i = 1; i <= 3; i++) { f.beginPath(); f.arc(c, c, (SR * i) / 4, 0, TAU); f.stroke(); }
    f.beginPath(); f.moveTo(c - SR, c); f.lineTo(c + SR, c); f.moveTo(c, c - SR); f.lineTo(c, c + SR); f.stroke();
    f.strokeStyle = 'rgba(247,223,160,0.8)'; f.lineWidth = 2; f.beginPath();
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU, r0 = SR + 2, r1 = SR - (i % 6 ? 7 : 16);
      f.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); f.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    }
    f.stroke();
  }
  // sweep wedge, rendered once and rotated per frame
  const wedge = document.createElement('canvas'); wedge.width = wedge.height = SR * 2;
  {
    const f = wedge.getContext('2d');
    const span = 1.35;
    if (typeof f.createConicGradient === 'function') {
      // afterglow trailing the beam: brightest at the leading edge (angle 0), fading backwards over `span`
      const cg = f.createConicGradient(-span, SR, SR);
      const stops = 12;
      for (let i = 0; i <= stops; i++) { const k = i / stops; cg.addColorStop((k * span) / TAU, `rgba(247,223,160,${(k * k * 0.5).toFixed(3)})`); }
      cg.addColorStop(span / TAU + 0.0005, 'rgba(247,223,160,0)'); cg.addColorStop(1, 'rgba(247,223,160,0)');
      f.beginPath(); f.moveTo(SR, SR); f.arc(SR, SR, SR, -span, 0); f.closePath();
      f.fillStyle = cg; f.fill();
    } else {
      const N = 48;
      for (let i = 0; i < N; i++) {
        const a0 = -(i / N) * span, a1 = -((i + 1) / N) * span - 0.02, k = 1 - i / N;
        f.beginPath(); f.moveTo(SR, SR); f.arc(SR, SR, SR, a0, a1, true); f.closePath();
        f.fillStyle = `rgba(247,223,160,${(k * k * 0.42).toFixed(3)})`; f.fill();
      }
    }
    f.strokeStyle = 'rgba(255,240,200,0.95)'; f.lineWidth = 2.5; f.beginPath(); f.moveTo(SR, SR); f.lineTo(SR * 2, SR); f.stroke();
  }

  const hints = makeHints(g0, [{ k: ['U', 'D'], t: 'pick a signal' }, { k: ['OK'], t: 'open the work', key: 'ok' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: 48, y: H - 40 });
  const total = String(devices.length);

  function reveal() {
    const top = sel * ROW_H;
    if (top < scT) scT = top;
    if (top + ROW_H > scT + VIEW_H) scT = top + ROW_H - VIEW_H;
    scT = clamp(scT, 0, Math.max(0, found.length * ROW_H - VIEW_H));
  }
  function move(d) {
    if (!found.length) { tv.sfx('miss', 0.3); return; }
    const n = clamp(sel + d, 0, found.length - 1);
    if (n === sel) { tv.sfx('miss', 0.3); return; }
    sel = n; reveal(); tv.sfx('tick', 0.7);
  }
  function openSel() {
    if (!found.length) { tv.sfx('miss', 0.4); tv.toast('Nothing on the scope yet. Give the dish a second.'); return; }
    tv.sfx('launch', 0.6);
    tv.env.showProject(found[sel].p.id);
  }

  return {
    music: 'uplink',
    enter(arg, back) {
      if (back) return;
      for (const d of devices) { d.found = false; d.pulse = 0; d.slide = 0; }
      found.length = 0; sel = 0; sc = scT = 0; sweep = -Math.PI / 2; t = 0; countText = `0 / ${total}`;
    },
    key(k) {
      if (k === 'up' || k === 'left') { move(-1); return true; }
      if (k === 'down' || k === 'right') { move(1); return true; }
      if (k === 'ok') { openSel(); return true; }
      return k === 'menu';
    },
    pointer(px, py, click) {
      if (click) { const k = hints.hit(px, py); if (k) { tv.press(k); return; } }
      if (px >= PX && px < PX + PW && py >= VIEW_Y && py < VIEW_Y + VIEW_H) {
        const i = Math.floor((py - VIEW_Y + sc) / ROW_H);
        if (i >= 0 && i < found.length) {
          if (i !== sel) { sel = i; tv.sfx('tick', 0.5); tv.dirty = true; }
          if (click) openSel();
        }
        return;
      }
      // blips on the scope are clickable too
      for (let i = 0; i < found.length; i++) {
        const d = found[i];
        if (Math.hypot(px - d.x, py - d.y) < 24) {
          if (i !== sel) { sel = i; reveal(); tv.sfx('tick', 0.5); tv.dirty = true; }
          if (click) openSel();
          return;
        }
      }
    },
    update(dt) {
      t += dt;
      const prev = sweep;
      sweep += SPEEDS[tv.settings.sweep] * dt;
      for (const d of devices) {
        // did the beam cross this bearing during the step?
        let da = (d.ang - prev) % TAU; if (da < 0) da += TAU;
        if (da <= sweep - prev) {
          d.pulse = 1;
          if (!d.found) {
            d.found = true; d.order = found.length; found.push(d);
            countText = `${found.length} / ${total}`;
            tv.sfx('ping', 0.45);
          }
        }
        if (d.pulse > 0) d.pulse = Math.max(0, d.pulse - dt * 0.55);
        if (d.found && d.slide < 1) d.slide = Math.min(1, d.slide + dt * 3);
      }
      if (sweep > TAU * 4) sweep -= TAU * 4;
      sc = Math.abs(sc - scT) > 0.4 ? damp(sc, scT, 14, dt) : scT;
      return true;
    },
    draw(g) {
      backdrop(g, tv.img('bg_uplink'), 0.18);
      tv.header(g, 'CAST SCREEN', 'Uplink');
      tv.corner(g);

      // scope
      g.drawImage(face, SX - SR - 20, SY - SR - 20);
      g.save(); g.translate(SX, SY); g.rotate(sweep); g.drawImage(wedge, -SR, -SR); g.restore();
      for (let i = 0; i < found.length; i++) {
        const d = found[i], on = i === sel;
        const r = 6 + d.pulse * 5;
        if (d.pulse > 0.02) {
          g.globalAlpha = d.pulse * 0.8; g.strokeStyle = C.goldHi; g.lineWidth = 2;
          g.beginPath(); g.arc(d.x, d.y, 10 + (1 - d.pulse) * 34, 0, TAU); g.stroke();
          g.globalAlpha = 1;
        }
        g.fillStyle = on ? C.cream : C.goldHi;
        g.shadowColor = C.gold; g.shadowBlur = 10 + d.pulse * 14;
        g.beginPath(); g.arc(d.x, d.y, r, 0, TAU); g.fill();
        g.shadowBlur = 0;
        if (on) { g.strokeStyle = C.cream; g.lineWidth = 2.5; g.beginPath(); g.arc(d.x, d.y, 17 + Math.sin(t * 5) * 2, 0, TAU); g.stroke(); }
      }
      g.fillStyle = C.goldHi; g.beginPath(); g.arc(SX, SY, 5, 0, TAU); g.fill();

      // device panel
      rr(g, PX, PY, PW, PH, 18); g.fillStyle = 'rgba(6,10,24,0.8)'; g.fill();
      decoFrame(g, PX, PY, PW, PH, C.gold, 0.7);
      g.textBaseline = 'alphabetic';
      g.fillStyle = C.gold; g.font = font(700, 21); tracked(g, 'SIGNALS FOUND', PX + 30, PY + 44, 5, 'left');
      g.fillStyle = C.cream; g.font = font(600, 24); g.textAlign = 'right'; g.fillText(countText, PX + PW - 30, PY + 44);
      if (!found.length) {
        g.fillStyle = C.creamDim; g.font = italic(34); g.textAlign = 'center';
        g.fillText('Sweeping the hills for anything of mine…', PX + PW / 2, PY + PH / 2);
      }
      g.save();
      g.beginPath(); g.rect(PX + 10, VIEW_Y, PW - 20, VIEW_H); g.clip();
      g.textBaseline = 'middle';
      for (let i = 0; i < found.length; i++) {
        const d = found[i], y = VIEW_Y + i * ROW_H - sc;
        if (y > VIEW_Y + VIEW_H || y + ROW_H < VIEW_Y) continue;
        const on = i === sel, e = smooth(0, 1, d.slide), ox = (1 - e) * 40;
        g.globalAlpha = e;
        if (on) {
          rr(g, PX + 20, y + 3, PW - 40, ROW_H - 6, 12);
          g.fillStyle = 'rgba(216,178,90,0.17)'; g.fill();
          g.strokeStyle = C.gold; g.lineWidth = 2.5; g.stroke();
        }
        g.fillStyle = on ? C.cream : C.goldHi; g.beginPath(); g.arc(PX + 46 + ox, y + ROW_H / 2, on ? 7 : 5, 0, TAU); g.fill();
        g.fillStyle = on ? C.goldHi : C.cream; g.font = font(600, 27); g.textAlign = 'left';
        g.fillText(d.name, PX + 68 + ox, y + 24);
        g.fillStyle = on ? C.cream : C.creamDim; g.font = italic(27);
        g.fillText(d.host, PX + 68 + ox, y + 52);
      }
      g.restore();
      g.globalAlpha = 1; g.textBaseline = 'alphabetic';
      if (found.length * ROW_H > VIEW_H) {
        const th = VIEW_H * VIEW_H / (found.length * ROW_H);
        g.fillStyle = 'rgba(246,238,220,0.14)'; rr(g, PX + PW - 14, VIEW_Y, 4, VIEW_H, 2); g.fill();
        g.fillStyle = C.gold; rr(g, PX + PW - 15, VIEW_Y + (VIEW_H - th) * (sc / (found.length * ROW_H - VIEW_H)), 6, th, 3); g.fill();
      }
      hints.draw(g);
    },
  };
}
