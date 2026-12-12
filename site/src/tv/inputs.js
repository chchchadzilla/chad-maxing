// FortuiTV inputs: HDMI 1 (no signal + the bouncing mark), HDMI 2 (CHAD-PC), HDMI 3 (test pattern),
// MIRROR (nothing to mirror) and FILM (the Tuity film, full screen, with sound).
import { W, H, C, TAU, font, italic, serif, tracked, rr, clamp, smooth, easeOutBack, wordmark, makeHints, arrow } from './draw.js';

function badge(g, label, sub) {
  g.textBaseline = 'middle';
  g.font = font(700, 22);
  rr(g, 48, 40, 150, 46, 10); g.fillStyle = 'rgba(246,238,220,0.1)'; g.fill();
  g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
  g.fillStyle = C.goldHi; tracked(g, label, 123, 64, 3, 'center');
  g.fillStyle = C.creamDim; g.font = italic(30); g.textAlign = 'left';
  g.fillText(sub, 216, 64);
  g.textBaseline = 'alphabetic';
}

export function createInputs(tv) {
  const g0 = tv.g;
  const backHint = makeHints(g0, [{ k: ['BACK'], t: 'home', key: 'back' }], { x: 48 });

  // --- HDMI 1: no signal ---------------------------------------------------------------
  const TINTS = [C.cream, C.gold, '#9fc0ff', '#f0a27a', '#a8e0b8'];
  const MW = Math.round(54 * 5.27), MH = 54;
  const mark = { x: 300, y: 220, vx: 168, vy: 118, tint: 0, corner: 0, flash: 0 };
  let cornerText = '';
  const hdmi1 = {
    music: null,
    enter(arg, back) { if (!back) { mark.x = 180 + Math.random() * 600; mark.y = 150 + Math.random() * 300; } },
    key(k) {
      if (k === 'ok') { mark.vx *= -1; mark.tint = (mark.tint + 1) % TINTS.length; tv.sfx('hit', 0.5); return true; }
      return false;
    },
    pointer(x, y, click) { const k = click && backHint.hit(x, y); if (k) tv.press(k); else if (click) this.key('ok'); },
    update(dt) {
      mark.x += mark.vx * dt; mark.y += mark.vy * dt;
      let bx = false, by = false;
      if (mark.x < 0) { mark.x = 0; mark.vx = Math.abs(mark.vx); bx = true; }
      if (mark.x > W - MW) { mark.x = W - MW; mark.vx = -Math.abs(mark.vx); bx = true; }
      if (mark.y < 0) { mark.y = 0; mark.vy = Math.abs(mark.vy); by = true; }
      if (mark.y > H - MH) { mark.y = H - MH; mark.vy = -Math.abs(mark.vy); by = true; }
      if (bx || by) { mark.tint = (mark.tint + 1) % TINTS.length; tv.sfx('tick', 0.5); }
      if (bx && by) { mark.corner++; cornerText = `Corner hits: ${mark.corner}`; mark.flash = 1.6; tv.sfx('perfect', 0.7); }
      if (mark.flash > 0) mark.flash -= dt;
      return true;
    },
    draw(g) {
      g.fillStyle = C.black; g.fillRect(0, 0, W, H);
      badge(g, 'HDMI 1', 'Laptop cable');
      g.textAlign = 'center';
      g.fillStyle = C.creamFaint; g.font = font(600, 34);
      tracked(g, 'NO SIGNAL', W / 2, H / 2 - 6, 14, 'center');
      g.fillStyle = C.creamFaint; g.font = italic(32); g.textAlign = 'center';
      g.fillText('Nothing is plugged in. The cable is in a drawer somewhere.', W / 2, H / 2 + 40);
      wordmark(g, mark.x, mark.y, MH, TINTS[mark.tint], TINTS[mark.tint]);
      g.fillStyle = mark.flash > 0 ? C.goldHi : C.creamDim; g.font = italic(mark.flash > 0 ? 34 : 28); g.textAlign = 'right';
      g.fillText(mark.flash > 0 ? 'It hit the corner. Everybody saw it.' : mark.corner ? cornerText : 'Waiting for it to hit the corner. Like everybody else.', W - 48, H - 32);
      backHint.draw(g);
    },
  };

  // --- HDMI 2: CHAD-PC -------------------------------------------------------------------
  let t2 = 0;
  const hint2 = makeHints(g0, [{ k: ['OK'], t: 'walk over to the desk', key: 'ok' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: 48 });
  const glow2 = g0.createRadialGradient(330, 350, 20, 330, 350, 520);
  glow2.addColorStop(0, '#1b315e'); glow2.addColorStop(1, C.black);
  const hdmi2 = {
    music: null,
    enter() { t2 = 0; },
    key(k) {
      if (k === 'ok') { tv.sfx('launch', 0.7); tv.toast('Walking you to the desk. Mind the rug.'); tv.env.goDesk(); return true; }
      return false;
    },
    pointer(x, y, click) { if (!click) return; const k = hint2.hit(x, y); tv.press(k || 'ok'); },
    update(dt) { t2 += dt; return true; },
    draw(g) {
      const awake = tv.env.pcOn();
      g.fillStyle = glow2; g.fillRect(0, 0, W, H);
      badge(g, 'HDMI 2', awake ? 'CHAD-PC is awake' : 'CHAD-PC is asleep');
      // a chunky beige CRT, drawn in line art
      const cx = 330, cy = 372, bob = Math.sin(t2 * 1.6) * 4;
      g.save(); g.translate(cx, cy + bob);
      g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = C.cream;
      rr(g, -170, -150, 340, 270, 26); g.fillStyle = '#d9cfb4'; g.fill(); g.stroke();
      rr(g, -138, -122, 276, 196, 30); g.fillStyle = awake ? '#0f6d6b' : '#101a18'; g.fill(); g.stroke();
      g.fillStyle = '#d9cfb4'; rr(g, -70, 120, 140, 26, 6); g.fill(); g.stroke();
      rr(g, -120, 144, 240, 22, 8); g.fill(); g.stroke();
      g.fillStyle = awake ? '#7fd49a' : '#6a5a3a'; g.beginPath(); g.arc(140, 98, 6, 0, TAU); g.fill();
      if (awake) {
        g.fillStyle = C.cream; g.font = font(700, 30); g.textAlign = 'left';
        g.fillText('C:\\>', -112, -74);
        if (t2 % 1 < 0.55) g.fillRect(-30, -98, 18, 28);
      } else {
        g.fillStyle = C.creamDim; g.font = serif(54, 600); g.textAlign = 'center';
        for (let i = 0; i < 3; i++) {
          const ph = (t2 * 0.5 + i / 3) % 1;
          g.globalAlpha = Math.sin(ph * Math.PI) * 0.9;
          g.font = serif(34 + i * 14, 600);
          g.fillText('z', -40 + ph * 110, 20 - ph * 110);
        }
        g.globalAlpha = 1;
      }
      g.restore();
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      g.fillStyle = C.cream; g.font = font(700, 76); tracked(g, 'CHAD-PC', 610, 286, 6, 'left');
      g.fillStyle = C.gold; g.font = font(600, 24); tracked(g, '640 × 480 · 16 COLOURS ON A GOOD DAY', 614, 334, 3, 'left');
      g.fillStyle = C.cream; g.font = italic(40); g.textAlign = 'left';
      g.fillText(awake ? 'It booted. Go look before it changes its mind.' : 'It is over by the window, asleep.', 612, 408, 620);
      g.fillStyle = C.creamDim;
      g.fillText(awake ? 'All 105 works are filed on that hard drive.' : 'Everything worth seeing is on its hard drive.', 612, 458, 620);
      const pulse = 0.5 + 0.5 * Math.sin(t2 * 3.2);
      rr(g, 612, 500, 468, 64, 14);
      g.fillStyle = 'rgba(216,178,90,0.14)'; g.fill();
      g.strokeStyle = C.gold; g.lineWidth = 2 + pulse * 1.5; g.stroke();
      g.fillStyle = C.goldHi; g.font = font(700, 24); g.textBaseline = 'middle';
      tracked(g, 'OK · GO SIT AT THE DESK', 846, 533, 4, 'center');
      g.textBaseline = 'alphabetic';
      hint2.draw(g);
    },
  };

  // --- HDMI 3: test pattern ----------------------------------------------------------------
  const BARS = ['#c4c4c4', '#c4c412', '#12c4c4', '#12c412', '#c412c4', '#c41212', '#1212c4'];
  const BARS2 = ['#1212c4', '#111111', '#c412c4', '#111111', '#12c4c4', '#111111', '#c4c4c4'];
  const BARS3 = ['#082a4c', '#ffffff', '#32106a', '#111111', '#080808', '#111111', '#1b1b1b'];
  const hdmi3 = {
    music: null,
    enter() {},
    key(k) { if (k === 'ok') { tv.sfx('ping', 0.5); tv.toast('Yep. Those are colours.'); return true; } return false; },
    pointer(x, y, click) { const k = click && backHint.hit(x, y); if (k) tv.press(k); else if (click) this.key('ok'); },
    update() { return false; },
    draw(g) {
      const bw = W / 7;
      for (let i = 0; i < 7; i++) {
        g.fillStyle = BARS[i]; g.fillRect(Math.floor(i * bw), 0, Math.ceil(bw) + 1, 470);
        g.fillStyle = BARS2[i]; g.fillRect(Math.floor(i * bw), 470, Math.ceil(bw) + 1, 60);
        g.fillStyle = BARS3[i]; g.fillRect(Math.floor(i * bw), 530, Math.ceil(bw) + 1, 190);
      }
      rr(g, W / 2 - 370, 176, 740, 150, 14); g.fillStyle = 'rgba(5,7,13,0.92)'; g.fill();
      g.strokeStyle = C.cream; g.lineWidth = 2; g.stroke();
      g.textBaseline = 'alphabetic';
      g.fillStyle = C.cream; g.font = font(700, 40); tracked(g, 'HDMI 3 · TEST PATTERN', W / 2, 238, 5, 'center');
      g.fillStyle = C.creamDim; g.font = italic(32); g.textAlign = 'center';
      g.fillText('If you can read this, the TV works. That was the test.', W / 2, 290);
      g.fillStyle = C.cream; g.font = font(600, 30); g.textAlign = 'right';
      const s = tv.seconds;
      g.fillText(`${tv.clock}:${s < 10 ? '0' : ''}${s}`, W - 48, 690);
      rr(g, 34, H - 66, 176, 52, 12); g.fillStyle = 'rgba(5,7,13,0.9)'; g.fill();
      backHint.draw(g);
    },
  };

  // --- MIRROR ----------------------------------------------------------------------------------
  const QUIPS = ['Still nothing.', 'Checked again. Nope.', 'Persistence noted. Phone not found.', 'Have you tried being in the room?'];
  let tm = 0, quip = 0, wob = 0;
  const glowM = g0.createRadialGradient(360, 360, 30, 360, 360, 620);
  glowM.addColorStop(0, '#1d335f'); glowM.addColorStop(1, C.ink);
  const glassM = g0.createLinearGradient(-140, -210, 140, 200);   // mirror-local coordinates
  glassM.addColorStop(0, '#31508c'); glassM.addColorStop(0.5, '#172a55'); glassM.addColorStop(1, '#0c1834');
  const rimM = g0.createLinearGradient(-150, -220, 150, 300);
  rimM.addColorStop(0, C.goldHi); rimM.addColorStop(0.5, C.gold); rimM.addColorStop(1, C.goldDk);
  const hintM = makeHints(g0, [{ k: ['OK'], t: 'look again', key: 'ok' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: 48 });
  const mirror = {
    music: null,
    enter() { tm = 0; wob = 0; },
    key(k) {
      if (k === 'ok') { tv.sfx('miss', 0.5); tv.toast(QUIPS[quip % QUIPS.length]); quip++; wob = 1; return true; }
      return false;
    },
    pointer(x, y, click) { if (!click) return; const k = hintM.hit(x, y); tv.press(k || 'ok'); },
    update(dt) { tm += dt; if (wob > 0) wob = Math.max(0, wob - dt * 1.4); return true; },
    draw(g) {
      g.fillStyle = glowM; g.fillRect(0, 0, W, H);
      badge(g, 'MIRROR', 'Screen mirroring');
      const tilt = Math.sin(tm * 9) * wob * 0.09;
      g.save(); g.translate(350, 338); g.rotate(-0.06 + tilt); g.scale(0.86, 0.86);
      // handle + frame
      g.fillStyle = rimM; rr(g, -22, 196, 44, 124, 18); g.fill();
      g.strokeStyle = C.goldDk; g.lineWidth = 3; g.stroke();
      g.beginPath(); g.ellipse(0, 0, 168, 218, 0, 0, TAU); g.fill();
      g.stroke();
      g.save();
      g.beginPath(); g.ellipse(0, 0, 144, 194, 0, 0, TAU); g.clip();
      g.fillStyle = glassM; g.fillRect(-190, -230, 380, 460);
      // sheen sweeping across the glass
      const sx = ((tm * 0.22) % 1) * 700 - 350;
      g.rotate(0.5); g.fillStyle = 'rgba(255,255,255,0.13)'; g.fillRect(sx, -320, 46, 640); g.fillRect(sx + 66, -320, 14, 640);
      g.restore();
      g.strokeStyle = 'rgba(247,223,160,0.6)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(0, 0, 144, 194, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(246,238,220,0.5)'; g.font = serif(150, 600); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', 0, 6);
      g.restore();
      g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      g.fillStyle = C.cream; g.font = serif(84, 600);
      g.fillText('Nothing to mirror.', 610, 300);
      g.fillStyle = C.creamDim; g.font = italic(40);
      g.fillText('Your phone is not in this room.', 612, 368);
      g.fillText('Neither are you, technically.', 612, 418);
      g.fillStyle = C.gold; g.font = font(600, 24);
      tracked(g, 'CAST SCREEN WORKS, THOUGH', 614, 492, 4, 'left');
      hintM.draw(g);
    },
  };

  // --- FILM ---------------------------------------------------------------------------------------
  let tf = 0, shown = 0, lastTime = 0, icon = '', iconT = 0;
  const lower = g0.createLinearGradient(0, 470, 0, H);
  lower.addColorStop(0, 'rgba(6,10,22,0)'); lower.addColorStop(1, 'rgba(6,10,22,0.9)');
  const hintF = makeHints(g0, [{ k: ['OK'], t: 'pause', key: 'ok' }, { k: ['L', 'R'], t: 'skip 10 seconds' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: W - 48, align: 'right', y: H - 74 });
  const film = {
    usesFilm: true,
    music: null,
    enter() { tf = 0; shown = 4.5; lastTime = 0; iconT = 0; tv.env.film.restart(); },
    leave() { tv.env.film.resume(); },
    key(k) {
      const f = tv.env.film;
      if (k === 'ok') { f.toggle(); icon = f.paused ? 'pause' : 'play'; iconT = 0.9; shown = 3; tv.sfx('select', 0.7); return true; }
      if (k === 'left' || k === 'right') { f.seek(k === 'left' ? -10 : 10); lastTime = f.time; icon = k; iconT = 0.7; shown = 3; tv.sfx('tick', 0.7); return true; }
      if (k === 'up' || k === 'down' || k === 'menu') { shown = 3; return true; }
      return false;
    },
    pointer(x, y, click) {
      if (!click) { if (shown < 1.2) { shown = 1.2; tv.dirty = true; } return; }
      const k = hintF.hit(x, y);
      tv.press(k || 'ok');
    },
    update(dt) {
      tf += dt;
      const f = tv.env.film;
      const t = f.time;
      if (t < lastTime - 2 && tf > 2) { tv.back(); lastTime = t; return true; }   // the film ended: back to Home
      lastTime = t;
      if (f.paused) shown = Math.max(shown, 0.6);
      let anim = false;
      if (shown > 0) { shown -= dt; anim = true; }
      if (iconT > 0) { iconT -= dt; anim = true; }
      return anim;
    },
    draw(g) {
      tv.drawFilm(g);
      const f = tv.env.film;
      const a = clamp(shown / 0.6);
      if (a > 0.01) {
        g.globalAlpha = a;
        g.fillStyle = lower; g.fillRect(0, 470, W, 250);
        g.textBaseline = 'alphabetic'; g.textAlign = 'left';
        g.fillStyle = C.gold; g.font = font(700, 22); tracked(g, 'FORTUITV FILM', 50, 610, 6, 'left');
        g.fillStyle = C.cream; g.font = serif(58, 600); g.fillText('Tuity Clocks In', 48, 664);
        hintF.draw(g, 1);
        const dur = f.duration || 60, p = clamp(f.time / dur);
        g.fillStyle = 'rgba(246,238,220,0.25)'; g.fillRect(48, 690, W - 96, 4);
        g.fillStyle = C.gold; g.fillRect(48, 690, (W - 96) * p, 4);
        g.beginPath(); g.arc(48 + (W - 96) * p, 692, 7, 0, TAU); g.fill();
        g.globalAlpha = 1;
      }
      if (iconT > 0) {
        const s = easeOutBack(1 - clamp(iconT - 0.4, 0, 0.3) / 0.3);
        g.globalAlpha = smooth(0, 0.35, iconT);
        g.save(); g.translate(W / 2, H / 2); g.scale(s, s);
        g.beginPath(); g.arc(0, 0, 62, 0, TAU); g.fillStyle = 'rgba(7,12,26,0.78)'; g.fill();
        g.strokeStyle = C.gold; g.lineWidth = 3; g.stroke();
        g.fillStyle = C.cream;
        if (icon === 'pause') { g.fillRect(-20, -24, 14, 48); g.fillRect(6, -24, 14, 48); }
        else if (icon === 'play') arrow(g, 3, 0, 28, 'R');
        else { const d = icon === 'left' ? 'L' : 'R', o = icon === 'left' ? -1 : 1; arrow(g, -12 * o, 0, 20, d); arrow(g, 14 * o, 0, 20, d); }
        g.restore();
        g.globalAlpha = 1;
      }
    },
  };

  return { hdmi1, hdmi2, hdmi3, mirror, film };
}
