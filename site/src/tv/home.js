// FortuiTV Home: the Tuity film full-bleed, the wordmark, a live clock, one italic hint line and the dock.
import { W, H, C, font, italic, tracked, rr, damp, clamp, wordmark, ICON } from './draw.js';

const TILES = [
  { id: 'cast', label: 'CAST SCREEN', sub: 'CITO Office', icon: 'cast', wide: true, go: 'uplink', sfx: 'door',
    hint: 'Uplink. Sweep for the sites that are live on the internet right now.' },
  { id: 'hdmi1', label: 'HDMI 1', sub: 'Laptop cable', icon: 'hdmi', go: 'hdmi1', sfx: 'cable',
    hint: 'The laptop cable. Nobody has seen the other end since March.' },
  { id: 'hdmi2', label: 'HDMI 2', sub: 'CHAD-PC', icon: 'hdmi', go: 'hdmi2', sfx: 'cable',
    hint: 'CHAD-PC. The beige one by the window. It still boots.' },
  { id: 'hdmi3', label: 'HDMI 3', sub: 'Spare', icon: 'hdmi', go: 'hdmi3', sfx: 'cable',
    hint: 'Reserved for whoever shows up with the wrong adapter.' },
  { id: 'mirror', label: 'MIRROR', sub: 'Phone', icon: 'mirror', go: 'mirror', sfx: 'ping',
    hint: 'Mirror your phone to the big screen. Bold move.' },
  { id: 'film', label: 'FILM', sub: 'Tuity', icon: 'film', go: 'film', sfx: 'launch',
    hint: 'The Tuity film, from the top, with the sound on.' },
  { id: 'apps', label: 'APPS', sub: 'The Highway', icon: 'apps', go: 'apps', sfx: 'door',
    hint: 'The Highway. All 105 works, served on the beat.' },
  { id: 'settings', label: 'SETTINGS', sub: 'Control Room', icon: 'settings', go: 'control', sfx: 'door',
    hint: 'The Control Room. Brass knobs, every one of them wired to something.' },
];

const DOCK_Y = 566, TILE_H = 112, TILE_W = 118, WIDE_W = 274, GAP = 12, X0 = 48;

export function createHome(tv) {
  const g0 = tv.g;
  let x = X0;
  for (const t of TILES) { t.x = x; t.w = t.wide ? WIDE_W : TILE_W; t.f = 0; x += t.w + GAP; }
  let focus = 6;            // APPS: the works are why anyone is here
  let chrome = 1, pop = 0;

  const top = g0.createLinearGradient(0, 0, 0, 230);
  top.addColorStop(0, 'rgba(6,10,22,0.78)'); top.addColorStop(1, 'rgba(6,10,22,0)');
  const bottom = g0.createLinearGradient(0, 330, 0, H);
  bottom.addColorStop(0, 'rgba(6,10,22,0)'); bottom.addColorStop(0.5, 'rgba(6,10,22,0.62)'); bottom.addColorStop(1, 'rgba(6,10,22,0.94)');
  const vignette = g0.createRadialGradient(W / 2, H / 2, 300, W / 2, H / 2, 800);
  vignette.addColorStop(0, 'rgba(6,10,22,0)'); vignette.addColorStop(1, 'rgba(6,10,22,0.4)');

  function setFocus(i, quiet) {
    i = clamp(i, 0, TILES.length - 1);
    if (i === focus) return false;
    focus = i; pop = 1;
    if (!quiet) tv.sfx('select', 0.75);
    return true;
  }

  function launch(t) {
    tv.sfx('select', 0.8);
    tv.sfx(t.sfx, 0.55);
    tv.open(t.go === 'apps' ? (tv.settings.games ? 'highway' : 'list') : t.go);
  }

  function drawTile(g, t, focused) {
    const f = t.f, s = 1 + f * 0.1, cx = t.x + t.w / 2, cy = DOCK_Y + TILE_H / 2 - f * 8;
    g.save();
    g.translate(cx, cy); g.scale(s, s);
    const w = t.w, h = TILE_H;
    if (f > 0.02) { g.shadowColor = 'rgba(216,178,90,0.75)'; g.shadowBlur = 26 * f; }
    rr(g, -w / 2, -h / 2, w, h, 16);
    g.fillStyle = focused ? 'rgba(13,24,50,0.9)' : 'rgba(10,18,38,0.58)';
    g.fill();
    g.shadowBlur = 0;
    g.lineWidth = 1.5 + f * 2;
    g.strokeStyle = f > 0.5 ? C.gold : 'rgba(246,238,220,0.5)';
    g.stroke();
    const col = f > 0.5 ? C.goldHi : C.cream;
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.6; g.lineJoin = 'round'; g.lineCap = 'round';
    g.textBaseline = 'alphabetic';
    if (t.wide) {
      g.save(); g.translate(-w / 2 + 52, 0); g.scale(1.2, 1.2); ICON[t.icon](g); g.restore();
      g.font = font(700, 19); tracked(g, t.label, -w / 2 + 96, -3, 2.4, 'left');
      g.fillStyle = C.creamDim; g.font = italic(22); g.textAlign = 'left'; g.fillText(t.sub, -w / 2 + 96, 23);
    } else {
      g.save(); g.translate(0, -19); ICON[t.icon](g); g.restore();
      g.font = font(700, 16); tracked(g, t.label, 0, 22, 2, 'center');
      g.fillStyle = C.creamDim; g.font = italic(19); g.textAlign = 'center'; g.fillText(t.sub, 0, 43, w - 12);
    }
    g.restore();
  }

  return {
    usesFilm: true,
    music: null,
    enter() { chrome = tv.chromeHidden ? 0 : 1; for (const t of TILES) t.f = 0; pop = 0; },
    key(k) {
      if (k === 'left') { if (!setFocus(focus - 1)) tv.sfx('miss', 0.3); return true; }
      if (k === 'right') { if (!setFocus(focus + 1)) tv.sfx('miss', 0.3); return true; }
      if (k === 'ok') { launch(TILES[focus]); return true; }
      if (k === 'menu') { tv.sfx('select', 0.8); tv.sfx('door', 0.55); tv.open('control'); return true; }
      if (k === 'back') { tv.idle = 1e6; return true; }   // Back on Home: put the chrome away, just the film
      if (k === 'home') { setFocus(6); return true; }
      return false;                                       // up / down are left to the page, so arrow keys can still walk on
    },
    pointer(px, py, click) {
      if (py < DOCK_Y - 14 || py > DOCK_Y + TILE_H + 12) return;
      for (let i = 0; i < TILES.length; i++) {
        const t = TILES[i];
        if (px >= t.x - GAP / 2 && px < t.x + t.w + GAP / 2) { setFocus(i); if (click) launch(t); return; }
      }
    },
    update(dt) {
      let anim = false;
      const target = tv.chromeHidden ? 0 : 1;
      if (Math.abs(chrome - target) > 0.004) { chrome = damp(chrome, target, target ? 9 : 2.2, dt); anim = true; } else chrome = target;
      for (let i = 0; i < TILES.length; i++) {
        const t = TILES[i], tg = i === focus ? 1 : 0;
        if (Math.abs(t.f - tg) > 0.004) { t.f = damp(t.f, tg, 16, dt); anim = true; } else t.f = tg;
      }
      if (pop > 0) { pop = Math.max(0, pop - dt * 3.2); anim = true; }
      return anim;
    },
    draw(g) {
      tv.drawFilm(g);
      g.fillStyle = vignette; g.fillRect(0, 0, W, H);
      if (chrome < 0.01) return;
      g.globalAlpha = chrome;
      g.fillStyle = top; g.fillRect(0, 0, W, 230);
      g.fillStyle = bottom; g.fillRect(0, 330, W, H - 330);

      wordmark(g, 48, 40, 58);

      g.textBaseline = 'alphabetic'; g.textAlign = 'right';
      g.fillStyle = C.cream; g.font = font(300, 78);
      g.fillText(tv.clock, W - 46, 104);
      g.font = font(500, 21); g.fillStyle = C.creamDim;
      tracked(g, tv.date, W - 48, 136, 4, 'right');
      if (tv.sleepLeft) { g.fillStyle = C.gold; tracked(g, 'SLEEP', W - 48 - 78, 166, 4, 'right'); g.textAlign = 'right'; g.fillText(tv.sleepLeft, W - 48, 166); }

      const t = TILES[focus];
      const slide = pop * pop * 10;
      g.globalAlpha = chrome * (1 - pop * 0.6);
      g.fillStyle = C.gold; g.font = font(700, 24);
      tracked(g, t.label, 50, 500 + slide, 6, 'left');
      g.fillStyle = C.cream; g.font = italic(36); g.textAlign = 'left';
      g.fillText(t.hint, 49, 540 + slide, W - 100);
      g.globalAlpha = chrome;

      for (let i = 0; i < TILES.length; i++) if (i !== focus) drawTile(g, TILES[i], false);
      drawTile(g, TILES[focus], true);
      g.globalAlpha = 1;
    },
  };
}
