// SETTINGS -> "Control Room": a brass selector wheel mounted on the vault door. Turn it to a category, unlock it
// (a quick dial spin), then work the controls. Every control is wired to something real.
import { W, H, C, TAU, font, italic, serif, tracked, rr, clamp, damp, smooth, easeOutCubic, backdrop, makeHints, wrap, ready, arrow } from './draw.js';

const CX = 986, CY = 338;            // hub of the vault door in bg_controlroom.jpg at 1280x720
const ORBIT = 178, MEDAL = 46;
const STEP = TAU / 6;
const PX = 48, PW = 610, ROW_Y = 300, ROW_H = 76;
const PICTURE = ['Standard', 'Warm', 'Vivid'];
const SLEEP = [0, 1, 5, 15];
const SLEEP_LABEL = ['Off', '1 minute', '5 minutes', '15 minutes'];
const SWEEP = ['Calm', 'Eager'];

export function createControl(tv) {
  const g0 = tv.g;
  const { audio } = tv.env;
  const about = tv.env.byId['CK-083'];
  let sleepSel = 0;

  const onoff = (v) => (v ? 'ON' : 'OFF');
  const CATS = [
    { id: 'sound', icon: 'set_sound', title: 'Sound', blurb: 'One fader. It runs every speaker in the office.', items: [
      { type: 'fader', label: 'VOLUME', get: () => audio.volume, set: (v) => { audio.setVolume(v); if (audio.muted && v > 0) audio.setMuted(false); }, step: 0.05, min: 0, max: 1, fmt: (v) => String(Math.round(v * 100)) },
      { type: 'toggle', label: 'MUTE', get: () => audio.muted, set: (v) => audio.setMuted(v) },
    ] },
    { id: 'picture', icon: 'set_picture', title: 'Picture', blurb: 'How bright this particular rectangle gets.', items: [
      { type: 'fader', label: 'BRIGHTNESS', get: () => tv.settings.brightness, set: (v) => tv.set('brightness', v), step: 0.05, min: 0.5, max: 1.2, fmt: (v) => `${Math.round(v * 100)}%` },
      { type: 'choice', label: 'MODE', get: () => tv.settings.picture, set: (v) => tv.set('picture', v), n: 3, fmt: (v) => PICTURE[v] },
    ] },
    { id: 'sleep', icon: 'set_sleep', title: 'Sleep', blurb: 'For when the film has made its point.', items: [
      { type: 'choice', label: 'SLEEP TIMER', get: () => sleepSel, set: (v) => { sleepSel = v; tv.setSleep(SLEEP[v]); tv.sfx('repair', 0.4); tv.toast(v ? `Lights out in ${SLEEP_LABEL[v]}.` : 'Sleep timer off.'); }, n: 4, fmt: (v) => SLEEP_LABEL[v] },
      { type: 'action', label: 'SLEEP NOW', act: () => tv.env.power(false) },
    ] },
    { id: 'cast', icon: 'set_cast', title: 'Cast', blurb: 'This screen answers to “CITO Office”. It does not answer to much else.', items: [
      { type: 'choice', label: 'RADAR SWEEP', get: () => tv.settings.sweep, set: (v) => tv.set('sweep', v), n: 2, fmt: (v) => SWEEP[v] },
      { type: 'action', label: 'OPEN UPLINK', act: () => { tv.sfx('door', 0.55); tv.open('uplink'); } },
    ] },
    { id: 'about', icon: 'set_about', title: 'About', blurb: about ? `${about.id} · ${about.type}` : 'FortuiTV', items: [
      { type: 'text', text: about ? `${about.desc} ${about.metrics}. The set on this wall is that launcher, rebuilt on a canvas.` : 'A custom launcher for the office TV.' },
      { type: 'action', label: 'OPEN THE DOSSIER', act: () => { tv.sfx('launch', 0.6); tv.env.showProject(about ? about.id : 'CK-083'); } },
    ] },
    { id: 'fortuity', icon: 'set_fortuity', title: 'Fortuity', blurb: 'House rules for this launcher.', items: [
      { type: 'toggle', label: 'MENU GAMES', get: () => tv.settings.games, set: (v) => { tv.set('games', v); tv.toast(v ? 'Apps opens The Highway.' : 'Apps opens the calm list.'); } },
      { type: 'toggle', label: 'MENU SOUND', get: () => tv.settings.menuSound, set: (v) => tv.set('menuSound', v) },
      { type: 'toggle', label: 'FILM SOUND', get: () => tv.settings.filmSound, set: (v) => tv.set('filmSound', v) },
    ] },
  ];

  // layout: measure blurbs / text once, give every item its row
  for (const c of CATS) {
    g0.font = italic(31);
    c.blurbLines = wrap(g0, c.blurb, PW - 10, []).slice(0, 2);
    let y = ROW_Y + (c.blurbLines.length - 1) * 36;
    for (const it of c.items) {
      it.y = y; it.str = '';
      if (it.type === 'text') {
        g0.font = serif(29, 500);
        it.lines = wrap(g0, it.text, PW - 8, []);
        it.h = it.lines.length * 35 + 16;
      } else it.h = ROW_H;
      y += it.h;
      it.focusable = it.type !== 'text';
    }
    c.medal = null;
  }

  let sel = 0, rot = 0, rotV = 0;
  let mode = 'wheel';               // 'wheel' | 'unlock' | 'panel'
  let unlockT = 0, clicks = 0, dial = 0, focus = 0, focusY = ROW_Y, panelA = 0, lastVol = -1, lastMuted = null, pop = 0;

  const plate = g0.createLinearGradient(0, 0, 700, 0);
  plate.addColorStop(0, 'rgba(6,9,18,0.9)'); plate.addColorStop(0.78, 'rgba(6,9,18,0.78)'); plate.addColorStop(1, 'rgba(6,9,18,0)');
  const brass = g0.createLinearGradient(CX - ORBIT, CY - ORBIT, CX + ORBIT, CY + ORBIT);
  brass.addColorStop(0, '#f7dfa0'); brass.addColorStop(0.45, '#c79a4a'); brass.addColorStop(1, '#7a5a22');
  const knob = g0.createLinearGradient(0, -18, 0, 18);
  knob.addColorStop(0, '#fbe7b0'); knob.addColorStop(1, '#a97f36');
  const hintsWheel = makeHints(g0, [{ k: ['U', 'D'], t: 'turn the wheel' }, { k: ['OK'], t: 'unlock', key: 'ok' }, { k: ['BACK'], t: 'home', key: 'back' }], { x: 48, y: H - 40 });
  const backToWheel = { k: ['BACK'], t: 'the wheel', key: 'back' };
  const hintsFor = {
    fader: makeHints(g0, [{ k: ['U', 'D'], t: 'pick' }, { k: ['L', 'R'], t: 'slide' }, backToWheel], { x: 48, y: H - 40 }),
    choice: makeHints(g0, [{ k: ['U', 'D'], t: 'pick' }, { k: ['L', 'R'], t: 'change' }, backToWheel], { x: 48, y: H - 40 }),
    toggle: makeHints(g0, [{ k: ['U', 'D'], t: 'pick' }, { k: ['OK'], t: 'flip', key: 'ok' }, backToWheel], { x: 48, y: H - 40 }),
    action: makeHints(g0, [{ k: ['U', 'D'], t: 'pick' }, { k: ['OK'], t: 'do it', key: 'ok' }, backToWheel], { x: 48, y: H - 40 }),
  };
  const panelHints = () => hintsFor[CATS[sel].items[focus]?.type] || hintsFor.toggle;
  g0.font = font(700, 18);
  const LOCK_W = Math.ceil(g0.measureText('LOCKED').width + 5 * 3.5) + 68;

  function medal(c) {
    if (c.medal) return c.medal;
    const im = tv.img(c.icon);
    if (!ready(im)) return null;
    const cv = document.createElement('canvas'); cv.width = cv.height = 160;
    const m = cv.getContext('2d');
    m.beginPath(); m.arc(80, 80, 76, 0, TAU); m.clip();
    m.drawImage(im, 26, 26, 268, 268, 0, 0, 160, 160);
    const ring = m.createLinearGradient(0, 0, 160, 160);
    ring.addColorStop(0, '#fbe7b0'); ring.addColorStop(0.5, '#c79a4a'); ring.addColorStop(1, '#6e5220');
    m.lineWidth = 9; m.strokeStyle = ring; m.beginPath(); m.arc(80, 80, 73, 0, TAU); m.stroke();
    m.lineWidth = 2; m.strokeStyle = 'rgba(20,12,4,0.8)'; m.beginPath(); m.arc(80, 80, 67.5, 0, TAU); m.stroke();
    c.medal = cv;
    return cv;
  }

  function refresh() {
    for (const c of CATS) for (const it of c.items) {
      if (it.type === 'fader' || it.type === 'choice') it.str = it.fmt(it.get());
      else if (it.type === 'toggle') it.str = onoff(it.get());
    }
    lastVol = audio.volume; lastMuted = audio.muted;
    tv.dirty = true;
  }

  function turn(d) {
    sel = (sel + d + CATS.length) % CATS.length;
    rot -= d;                       // keep the spring continuous across the wrap
    while (rot > 3) rot -= 6; while (rot < -3) rot += 6;
    rotV += d * 2.5; pop = 1;
    tv.sfx('tumbler', 0.7);
  }
  function unlock() {
    if (mode !== 'wheel') return;
    mode = 'unlock'; unlockT = 0; clicks = 0;
    tv.sfx('tumbler', 0.8); clicks = 1;
  }
  function firstFocus() {
    const items = CATS[sel].items;
    focus = items.findIndex((it) => it.focusable);
    focusY = items[focus].y;
  }
  function moveFocus(d) {
    const items = CATS[sel].items;
    let i = focus + d;
    while (i >= 0 && i < items.length && !items[i].focusable) i += d;
    if (i < 0 || i >= items.length) { tv.sfx('miss', 0.3); return; }
    focus = i; tv.sfx('tick', 0.7);
  }
  function adjust(it, d) {
    if (it.type === 'fader') {
      const v = clamp(Math.round((it.get() + d * it.step) * 100) / 100, it.min, it.max);
      it.set(v); tv.sfx('tick', 0.7);
    } else if (it.type === 'choice') { it.set((it.get() + d + it.n) % it.n); tv.sfx('select', 0.7); }
    else if (it.type === 'toggle') { it.set(!it.get()); tv.sfx('select', 0.7); }
    else return;
    refresh();
  }
  function activate(it) {
    if (it.type === 'action') { tv.sfx('select', 0.8); it.act(); }
    else if (it.type === 'fader') adjust(it, it.get() >= it.max ? -100 : 2);
    else adjust(it, 1);
    refresh();
  }

  function drawItem(g, it, focused, alpha) {
    const y = it.y, mid = y + ROW_H / 2 - 4;
    g.globalAlpha = alpha;
    if (it.type === 'text') {
      g.fillStyle = C.cream; g.font = serif(29, 500); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      for (let i = 0; i < it.lines.length; i++) g.fillText(it.lines[i], PX + 4, y + 30 + i * 35);
      return;
    }
    g.textBaseline = 'middle';
    if (it.type === 'action') {
      rr(g, PX, y + 6, 330, ROW_H - 18, 14);
      g.fillStyle = focused ? 'rgba(216,178,90,0.26)' : 'rgba(246,238,220,0.07)'; g.fill();
      g.strokeStyle = focused ? C.goldHi : 'rgba(216,178,90,0.6)'; g.lineWidth = focused ? 3 : 2; g.stroke();
      g.fillStyle = focused ? C.goldHi : C.cream; g.font = font(700, 22);
      tracked(g, it.label, PX + 165, mid + 1, 4, 'center');
      return;
    }
    g.fillStyle = focused ? C.goldHi : C.cream; g.font = font(700, 22);
    tracked(g, it.label, PX + 6, mid + 1, 4, 'left');
    const x0 = PX + 250, x1 = PX + PW - 94;
    if (it.type === 'fader') {
      const f = clamp((it.get() - it.min) / (it.max - it.min));
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(246,238,220,0.22)'; g.lineWidth = 8; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x1, mid); g.stroke();
      g.strokeStyle = C.gold; g.beginPath(); g.moveTo(x0, mid); g.lineTo(x0 + (x1 - x0) * f, mid); g.stroke();
      g.lineCap = 'butt';
      g.strokeStyle = 'rgba(246,238,220,0.4)'; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i <= 10; i++) { const tx = x0 + (x1 - x0) * i / 10; g.moveTo(tx, mid + 12); g.lineTo(tx, mid + (i % 5 ? 18 : 23)); }
      g.stroke();
      g.save(); g.translate(x0 + (x1 - x0) * f, mid);
      rr(g, -11, -20, 22, 40, 7); g.fillStyle = knob; g.fill(); g.strokeStyle = '#4a3410'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#4a3410'; g.fillRect(-6, -1.5, 12, 3);
      g.restore();
      g.fillStyle = C.cream; g.font = font(600, 26); g.textAlign = 'right'; g.fillText(it.str, PX + PW - 8, mid + 1);
    } else if (it.type === 'toggle') {
      const on = it.get(), sx = PX + PW - 100;
      rr(g, sx, mid - 20, 84, 40, 20);
      g.fillStyle = on ? C.gold : 'rgba(246,238,220,0.14)'; g.fill();
      g.strokeStyle = on ? C.goldHi : 'rgba(246,238,220,0.45)'; g.lineWidth = 2; g.stroke();
      g.beginPath(); g.arc(on ? sx + 64 : sx + 20, mid, 15, 0, TAU); g.fillStyle = on ? C.navy : C.cream; g.fill();
      g.fillStyle = on ? C.goldHi : C.creamDim; g.font = font(700, 22); tracked(g, it.str, sx - 20, mid + 1, 3, 'right');
    } else if (it.type === 'choice') {
      const cx = (x0 + PX + PW - 10) / 2;
      g.fillStyle = focused ? C.goldHi : C.creamFaint;
      arrow(g, x0 + 8, mid, 10, 'L'); arrow(g, PX + PW - 18, mid, 10, 'R');
      g.fillStyle = C.cream; g.font = italic(33); g.textAlign = 'center'; g.fillText(it.str, cx, mid);
    }
  }

  return {
    music: 'control',
    enter(arg, back) {
      if (!back) { mode = 'wheel'; panelA = 0; }
      for (const c of CATS) tv.img(c.icon);
      refresh();
    },
    key(k) {
      if (mode === 'unlock') return true;
      const c = CATS[sel];
      if (mode === 'wheel') {
        if (k === 'up') { turn(-1); return true; }
        if (k === 'down') { turn(1); return true; }
        if (k === 'ok' || k === 'left') { unlock(); return true; }
        return k === 'right' || k === 'menu';
      }
      const it = c.items[focus];
      if (k === 'up') { moveFocus(-1); return true; }
      if (k === 'down') { moveFocus(1); return true; }
      if (k === 'left') { adjust(it, -1); return true; }
      if (k === 'right') { adjust(it, 1); return true; }
      if (k === 'ok') { activate(it); return true; }
      if (k === 'back') { mode = 'wheel'; tv.sfx('back'); return true; }
      return k === 'menu';
    },
    pointer(px, py, click) {
      if (mode === 'unlock') return;
      if (click) {
        const k = (mode === 'wheel' ? hintsWheel : panelHints()).hit(px, py);
        if (k) { tv.press(k); return; }
        const dx = px - CX, dy = py - CY, r = Math.hypot(dx, dy);
        if (r < 86) { if (mode === 'wheel') unlock(); else { mode = 'wheel'; tv.sfx('back'); } return; }
        if (r < ORBIT + MEDAL + 22) {
          for (let i = 0; i < CATS.length; i++) {
            const a = Math.PI - (i - sel - rot) * STEP;
            if (Math.hypot(px - CX - Math.cos(a) * ORBIT, py - CY - Math.sin(a) * ORBIT) < MEDAL + 10) {
              if (i === sel) { if (mode === 'wheel') unlock(); }
              else { mode = 'wheel'; let d = i - sel; if (d > 3) d -= 6; if (d < -3) d += 6; const s = Math.sign(d); for (let n = Math.abs(d); n > 0; n--) turn(s); }
              return;
            }
          }
          return;
        }
      }
      if (px > PX + PW + 20) return;
      const items = CATS[sel].items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it.focusable || py < it.y || py >= it.y + it.h) continue;
        if (mode === 'wheel') { if (click) unlock(); return; }
        if (i !== focus) { focus = i; tv.sfx('tick', 0.5); tv.dirty = true; }
        if (!click) return;
        if (it.type === 'fader') {
          const x0 = PX + 250, x1 = PX + PW - 94;
          if (px >= x0 - 20) { it.set(clamp(Math.round((it.min + clamp((px - x0) / (x1 - x0)) * (it.max - it.min)) * 20) / 20, it.min, it.max)); tv.sfx('tick', 0.7); refresh(); return; }
        }
        if (it.type === 'choice') { adjust(it, px < PX + 400 ? -1 : 1); return; }
        activate(it);
        return;
      }
    },
    update(dt) {
      let anim = false;
      // spring the wheel to the selected category (overshoot + settle)
      const acc = (0 - rot) * 150 - rotV * 15;
      rotV += acc * dt; rot += rotV * dt;
      if (Math.abs(rot) > 0.0015 || Math.abs(rotV) > 0.01) anim = true; else { rot = 0; rotV = 0; }
      if (pop > 0) { pop = Math.max(0, pop - dt * 3); anim = true; }
      if (mode === 'unlock') {
        unlockT += dt; anim = true;
        // dial: right, left, right — a tumbler click at each reversal
        const t = unlockT;
        dial = t < 0.16 ? easeOutCubic(t / 0.16) * 2.2 : t < 0.32 ? 2.2 - easeOutCubic((t - 0.16) / 0.16) * 1.5 : 0.7 + easeOutCubic((t - 0.32) / 0.2) * 0.9;
        if (clicks === 1 && t >= 0.16) { tv.sfx('tumbler', 0.8); clicks = 2; }
        if (clicks === 2 && t >= 0.32) { tv.sfx('tumbler', 0.8); clicks = 3; }
        if (t >= 0.52) { mode = 'panel'; firstFocus(); tv.sfx('unlock', 0.6); }
      }
      const pt = mode === 'panel' ? 1 : 0;
      if (Math.abs(panelA - pt) > 0.004) { panelA = damp(panelA, pt, 10, dt); anim = true; } else panelA = pt;
      if (mode === 'panel') {
        const fy = CATS[sel].items[focus].y;
        if (Math.abs(focusY - fy) > 0.3) { focusY = damp(focusY, fy, 22, dt); anim = true; } else focusY = fy;
      }
      if (audio.volume !== lastVol || audio.muted !== lastMuted) refresh();
      return anim;
    },
    draw(g) {
      backdrop(g, tv.img('bg_controlroom'), 0.1);
      g.fillStyle = plate; g.fillRect(0, 0, 720, H);
      const c = CATS[sel];

      // --- the wheel -------------------------------------------------------------
      const spin = rot * STEP + (mode === 'unlock' ? dial : mode === 'panel' ? 1.6 : 0);
      g.save(); g.translate(CX, CY);
      g.beginPath(); g.arc(0, 0, ORBIT + MEDAL + 16, 0, TAU); g.fillStyle = 'rgba(6,9,18,0.5)'; g.fill();
      g.rotate(spin);
      g.strokeStyle = brass; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, ORBIT, 0, TAU); g.stroke();
      g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, ORBIT + MEDAL + 12, 0, TAU); g.stroke();
      g.lineWidth = 3; g.beginPath();
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU, r0 = ORBIT + MEDAL + 12, r1 = r0 - (i % 5 ? 9 : 18);
        g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      }
      g.stroke();
      g.restore();
      for (let i = 0; i < CATS.length; i++) {
        if (i === sel) continue;
        const a = Math.PI - (i - sel - rot) * STEP, m = medal(CATS[i]);
        const x = CX + Math.cos(a) * ORBIT, y = CY + Math.sin(a) * ORBIT;
        g.globalAlpha = mode === 'wheel' ? 0.92 : 0.55;
        if (m) g.drawImage(m, x - MEDAL, y - MEDAL, MEDAL * 2, MEDAL * 2);
        else { g.beginPath(); g.arc(x, y, MEDAL, 0, TAU); g.fillStyle = C.ink; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 4; g.stroke(); }
      }
      g.globalAlpha = 1;
      {
        const a = Math.PI + rot * STEP, m = medal(c), r = MEDAL * (1.28 + pop * 0.16);
        const x = CX + Math.cos(a) * ORBIT, y = CY + Math.sin(a) * ORBIT;
        g.shadowColor = 'rgba(247,223,160,0.9)'; g.shadowBlur = 30;
        if (m) g.drawImage(m, x - r, y - r, r * 2, r * 2);
        else { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = C.ink; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 4; g.stroke(); }
        g.shadowBlur = 0;
      }
      // hub: the selected category, large, with a lock ring that opens
      {
        const m = medal(c), r = 84;
        g.beginPath(); g.arc(CX, CY, r + 10, 0, TAU); g.fillStyle = 'rgba(6,9,18,0.82)'; g.fill();
        if (m) g.drawImage(m, CX - r, CY - r, r * 2, r * 2);
        g.strokeStyle = mode === 'panel' ? C.goldHi : brass; g.lineWidth = 4;
        const open = panelA * 0.6;
        g.beginPath(); g.arc(CX, CY, r + 10, Math.PI + open, Math.PI * 3 - open); g.stroke();
      }
      // pointer
      g.fillStyle = C.goldHi; g.shadowColor = C.gold; g.shadowBlur = 12;
      arrow(g, CX - ORBIT - MEDAL * 1.28 - 26, CY, 15, 'R');
      g.shadowBlur = 0;

      // --- the panel -----------------------------------------------------------------
      tv.header(g, 'SETTINGS', 'Control Room');
      g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      g.fillStyle = C.goldHi; g.font = serif(76, 600);
      g.fillText(c.title, PX - 2, 222 - pop * 6);
      g.fillStyle = C.creamDim; g.font = italic(31);
      for (let i = 0; i < c.blurbLines.length; i++) g.fillText(c.blurbLines[i], PX + 2, 266 + i * 36);
      const pa = 0.5 + panelA * 0.5;
      if (mode === 'panel') {
        const it = c.items[focus];
        g.globalAlpha = panelA;
        if (it.type !== 'action') {
          rr(g, PX - 14, focusY + 2, PW + 22, ROW_H - 10, 14);
          g.fillStyle = 'rgba(216,178,90,0.13)'; g.fill();
          g.strokeStyle = C.gold; g.lineWidth = 2.5; g.stroke();
        }
      }
      for (let i = 0; i < c.items.length; i++) drawItem(g, c.items[i], mode === 'panel' && i === focus, c.items[i].type === 'text' ? 1 : pa);
      g.globalAlpha = 1; g.textBaseline = 'alphabetic';
      if (panelA < 0.98) {
        // brass tag with a padlock: the panel is a preview until the dial is spun
        const lx = PX + PW - LOCK_W + 6, ly = 44, sh = mode === 'unlock' ? Math.sin(unlockT * 60) * 3 : 0;
        g.globalAlpha = 1 - panelA;
        rr(g, lx + sh, ly, LOCK_W, 42, 21); g.fillStyle = 'rgba(6,9,18,0.86)'; g.fill();
        g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
        g.fillStyle = C.goldHi; rr(g, lx + sh + 18, ly + 19, 20, 15, 3); g.fill();
        g.strokeStyle = C.goldHi; g.lineWidth = 3; g.beginPath(); g.arc(lx + sh + 28, ly + 19, 6.5, Math.PI, 0); g.stroke();
        g.font = font(700, 18); g.textBaseline = 'middle';
        tracked(g, 'LOCKED', lx + sh + 50, ly + 22, 3.5, 'left');
        g.textBaseline = 'alphabetic';
        g.globalAlpha = 1;
      }
      (mode === 'panel' ? panelHints() : hintsWheel).draw(g);
      tv.corner(g);
    },
  };
}
