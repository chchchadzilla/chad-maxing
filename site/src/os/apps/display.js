// Display Properties (Background · Screen Saver · Appearance · Settings) and the screen saver engine.
//
//   os.launch('display', { tab: 0..3 | 'background' | 'saver' | 'appearance' | 'settings' })
//
//   os.screensaver.savers                 [{ id, name, blurb, make(w, h, env) → draw(c2d, dt, t) }]  ('none' has no make)
//   os.screensaver.register(def)          add an original saver (same shape as above)
//   os.screensaver.start(id?)             full screen, any input dismisses it         .stop()        .active
//   os.screensaver.preview(canvas, id)    run a saver live in a small canvas → stop()
//
// A saver's make() does all its allocating up front; the draw function it returns must not allocate per frame.
import { monitorArt, drawPawn, drawWordmark } from '../icons.js';
import { SCHEMES, applyScheme } from '../settings.js';

const TAU = Math.PI * 2;
const sprite = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h)); draw(cv.getContext('2d'), cv); return cv; };

// ---------------------------------------------------------------------------------------------------------------
// Savers — all original
// ---------------------------------------------------------------------------------------------------------------
const SAVERS = [
  { id: 'none', name: '(None)', blurb: 'No screen saver. The desktop just sits there, burning itself into the glass.' },

  {
    id: 'pawns', name: 'Golden Pawns', blurb: 'The Fortuity pawn, promoted to screen saver. They drift, they bob, they never take a piece.',
    make(w, h) {
      const k = h / 600; const N = 11;
      const sizes = [170, 120, 84, 60].map((s) => Math.max(12, Math.round(s * k)));
      const sprites = sizes.map((s) => sprite(s * 0.74, s * 1.08, (c) => drawPawn(c, s * 0.37, s * 1.03, s, { shadow: false })));
      const bg = sprite(w, h, (c) => {
        c.fillStyle = '#04060f'; c.fillRect(0, 0, w, h);
        let seed = 4207; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 90; i++) { c.fillStyle = rnd() < 0.3 ? '#5a4a1c' : '#252c4a'; const r = rnd() < 0.15 ? 2 : 1; c.fillRect((rnd() * w) | 0, (rnd() * h) | 0, r, r); }
      });
      const x = new Float32Array(N), y = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N), ph = new Float32Array(N), sq = new Float32Array(N); const si = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        si[i] = i < 2 ? 0 : i < 5 ? 1 : i < 8 ? 2 : 3;
        x[i] = Math.random() * w; y[i] = Math.random() * h; ph[i] = Math.random() * TAU;
        const sp = (26 + Math.random() * 30) * k * (1 + si[i] * 0.25); const a = Math.random() * TAU;
        vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp * 0.7;
      }
      return (c, dt, t) => {
        c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(bg, 0, 0);
        for (let pass = 3; pass >= 0; pass--) for (let i = 0; i < N; i++) { // far (small) pawns first
          if (si[i] !== pass) continue;
          const sp = sprites[pass]; const hw = sp.width / 2, hh = sp.height / 2;
          x[i] += vx[i] * dt; y[i] += vy[i] * dt; sq[i] = Math.max(0, sq[i] - dt * 3.2);
          if (x[i] < hw) { x[i] = hw; vx[i] = Math.abs(vx[i]); sq[i] = 1; } else if (x[i] > w - hw) { x[i] = w - hw; vx[i] = -Math.abs(vx[i]); sq[i] = 1; }
          if (y[i] < hh) { y[i] = hh; vy[i] = Math.abs(vy[i]); sq[i] = 1; } else if (y[i] > h - hh) { y[i] = h - hh; vy[i] = -Math.abs(vy[i]); sq[i] = 1; }
          const rot = Math.sin(t * 0.9 + ph[i]) * 0.24 + vx[i] * 0.0016 / k;
          const s = Math.sin(sq[i] * Math.PI) * 0.16; // squash on a bounce, then settle
          const cs = Math.cos(rot), sn = Math.sin(rot); const sx = 1 + s, sy = 1 - s;
          c.setTransform(cs * sx, sn * sx, -sn * sy, cs * sy, Math.round(x[i]), Math.round(y[i] + Math.sin(t * 1.3 + ph[i] * 2) * 5 * k));
          c.drawImage(sp, -hw, -hh);
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
      };
    },
  },

  {
    id: 'starfield', name: 'Warp Commute', blurb: 'Stars streaking past at the speed of a Monday. No seat belt required.',
    make(w, h) {
      const k = h / 600; const N = 190; const cx = w / 2, cy = h / 2;
      const x = new Float32Array(N), y = new Float32Array(N), z = new Float32Array(N);
      const spawn = (i, far) => { x[i] = (Math.random() * 2 - 1) * 1.4; y[i] = (Math.random() * 2 - 1) * 1.4; z[i] = far ? 1 : 0.05 + Math.random() * 0.95; };
      for (let i = 0; i < N; i++) spawn(i, false);
      const shades = ['#31396a', '#5560a0', '#8792c8', '#b8c2ea', '#dfe6ff', '#ffffff', '#fff4c0'];
      return (c, dt, t) => {
        c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000208'; c.fillRect(0, 0, w, h);
        const speed = 0.32 + Math.sin(t * 0.23) * 0.14;
        for (let i = 0; i < N; i++) {
          const z0 = z[i]; z[i] -= speed * dt;
          if (z[i] <= 0.012) { spawn(i, true); continue; }
          const px = cx + (x[i] / z[i]) * cx, py = cy + (y[i] / z[i]) * cy;
          if (px < -20 || px > w + 20 || py < -20 || py > h + 20) { spawn(i, true); continue; }
          const ox = cx + (x[i] / z0) * cx, oy = cy + (y[i] / z0) * cy;
          const near = 1 - z[i]; const lw = Math.max(1, Math.round((0.6 + near * near * 3.4) * k * 1.4));
          c.strokeStyle = shades[Math.min(shades.length - 1, (near * shades.length) | 0)]; c.lineWidth = lw;
          c.beginPath(); c.moveTo(ox, oy); c.lineTo(px + 0.01, py + 0.01); c.stroke();
        }
      };
    },
  },

  {
    id: 'wordmark', name: 'Bouncing Wordmark', options: true, blurb: 'The logo bounces. One day it will hit the corner exactly. You will not be watching.',
    make(w, h, env) {
      const k = h / 600; const size = Math.max(9, Math.round(74 * k));
      const custom = String(env.text || '').trim().slice(0, 28);
      const tints = [['#ffffff', '#f4c542'], ['#7fe0ff', '#ffffff'], ['#ff8ad8', '#fff2a8'], ['#9dff8a', '#ffffff'], ['#ffb347', '#fff2a8'], ['#b9a2ff', '#ffffff']];
      let sw = 10; const sh = Math.ceil(size * 1.3);
      const sprites = tints.map(([m, n]) => sprite(size * 9, sh, (c, cv) => {
        if (custom) { c.font = `800 ${size}px "Archivo", "Arial Black", Arial, sans-serif`; c.textBaseline = 'alphabetic'; c.fillStyle = m; c.fillText(custom, 2, size); sw = Math.min(cv.width, Math.ceil(c.measureText(custom).width) + 4); }
        else sw = Math.min(cv.width, Math.ceil(drawWordmark(c, 4, size, size, { main: m, num: n, shadow: null })) + 6);
      }));
      let x = Math.random() * (w - sw), y = Math.random() * (h - sh), vx = 96 * k * (Math.random() < 0.5 ? -1 : 1), vy = 71 * k * (Math.random() < 0.5 ? -1 : 1);
      let tint = 0, corners = 0, flash = 0, label = '';
      const font = `${Math.max(6, Math.round(18 * k))}px "VT323", monospace`;
      return (c, dt) => {
        x += vx * dt; y += vy * dt; let hx = false, hy = false;
        if (x <= 0) { x = 0; vx = Math.abs(vx); hx = true; } else if (x >= w - sw) { x = w - sw; vx = -Math.abs(vx); hx = true; }
        if (y <= 0) { y = 0; vy = Math.abs(vy); hy = true; } else if (y >= h - sh) { y = h - sh; vy = -Math.abs(vy); hy = true; }
        if (hx || hy) tint = (tint + 1) % sprites.length;
        if (hx && hy) { corners++; flash = 0.45; label = `CORNER HITS: ${corners}`; if (env.full) env.os.sound.play('tada'); }
        flash = Math.max(0, flash - dt);
        c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = flash > 0 && ((flash * 14) | 0) % 2 === 0 ? '#2a2408' : '#000000'; c.fillRect(0, 0, w, h);
        c.drawImage(sprites[tint], 0, 0, sw, sh, Math.round(x), Math.round(y), sw, sh);
        if (corners) { c.font = font; c.fillStyle = '#6a6a6a'; c.textBaseline = 'alphabetic'; c.fillText(label, 8 * k, h - 8 * k); }
      };
    },
  },

  {
    id: 'works', name: 'Works Marquee', blurb: 'Every work on this machine, one at a time, with the receipts. Screen burn-in you can learn from.',
    make(w, h, env) {
      const k = h / 600; const list = (env.ctx.PROJECTS || []).slice();
      for (let i = list.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const tmp = list[i]; list[i] = list[j]; list[j] = tmp; }
      const fName = `800 ${Math.max(7, Math.round(40 * k))}px "Archivo", "Arial Black", Arial, sans-serif`, fBody = `${Math.max(6, Math.round(22 * k))}px "VT323", monospace`;
      const lh = Math.max(6, Math.round(22 * k)); const boxW = Math.round(w * 0.62);
      const lines = []; let n = -1, cur = null, age = 99, x = 0, y = 0, dx = 0, meta = '', foot = '', color = '#ffffff', boxH = 0;
      const HOLD = 6.5, FADE = 0.7;
      const measure = sprite(4, 4, () => {}).getContext('2d');
      const next = () => { // allocation happens here, once per work, never per frame
        if (!list.length) { cur = { name: 'No works found', desc: 'Somebody unplugged drive C:.' }; } else { n = (n + 1) % list.length; cur = list[n]; }
        lines.length = 0; measure.font = fBody;
        const words = String(cur.desc || '').split(/\s+/); let line = '';
        for (const wd of words) { const tryLine = line ? line + ' ' + wd : wd; if (measure.measureText(tryLine).width > boxW && line) { lines.push(line); line = wd; } else line = tryLine; if (lines.length >= 4) break; }
        if (line && lines.length < 5) lines.push(line);
        meta = [cur.type, cur.category].filter(Boolean).join('  ·  '); foot = [cur.id, cur.status].filter(Boolean).join('  ·  ');
        color = /^#[0-9a-f]{6}$/i.test(cur.color || '') ? cur.color : '#f4c542';
        boxH = Math.round(46 * k + lh * (lines.length + 3));
        x = Math.round(Math.random() * Math.max(1, w - boxW - 30 * k) + 12 * k); y = Math.round(Math.random() * Math.max(1, h - boxH - 30 * k) + 14 * k);
        dx = (Math.random() < 0.5 ? -1 : 1) * 7 * k; age = 0;
      };
      return (c, dt) => {
        age += dt; if (age > HOLD || !cur) next();
        const a = Math.min(1, age / FADE, (HOLD - age) / FADE);
        c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000000'; c.fillRect(0, 0, w, h);
        c.globalAlpha = Math.max(0, a); const px = Math.round(x + dx * age); let py = y;
        c.fillStyle = color; c.fillRect(px, py, Math.max(2, Math.round(5 * k)), boxH);
        const tx = px + Math.round(16 * k);
        c.textBaseline = 'top'; c.font = fName; c.fillStyle = '#ffffff'; c.fillText(cur.name, tx, py); py += Math.round(48 * k);
        c.font = fBody; c.fillStyle = color; c.fillText(meta, tx, py); py += Math.round(lh * 1.35);
        c.fillStyle = '#c8c8c8'; for (let i = 0; i < lines.length; i++) { c.fillText(lines[i], tx, py); py += lh; }
        c.fillStyle = '#7a7a7a'; c.fillText(foot, tx, py + Math.round(lh * 0.35));
        c.globalAlpha = 1;
      };
    },
  },
];

function createScreensaver(os, ctx) {
  const S = os.settings; const h = os.h;
  let run = null; let visible = true;
  const def = (id) => SAVERS.find((s) => s.id === id) || null;
  const env = (full) => ({ os, ctx, full, text: S.get('display.screensaverText', '') });

  /** Drive `draw` on `canvas` at ~30 fps until the returned function is called. */
  function loop(canvas, draw, isLive) {
    const c = canvas.getContext('2d'); let raf = 0, last = 0, t = 0, dead = false;
    const frame = (now) => {
      if (dead) return;
      raf = requestAnimationFrame(frame);
      if (!isLive()) { last = 0; return; }
      if (now - last < 30) return;
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.033; last = now; t += dt;
      try { draw(c, dt, t); } catch (e) { dead = true; cancelAnimationFrame(raf); console.error('[os.screensaver] saver crashed', e); }
    };
    raf = requestAnimationFrame(frame);
    return () => { dead = true; cancelAnimationFrame(raf); };
  }

  const api = {
    savers: SAVERS,
    get active() { return !!run; },
    register(d) { if (d && d.id && typeof d.make === 'function' && !def(d.id)) SAVERS.push(d); },
    preview(canvas, id) {
      const d = def(id); const c = canvas.getContext('2d');
      if (!d || !d.make) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height); return () => {}; }
      let draw; try { draw = d.make(canvas.width, canvas.height, env(false)); } catch (e) { console.error('[os.screensaver] make failed', e); return () => {}; }
      return loop(canvas, draw, () => !document.hidden && canvas.isConnected && canvas.offsetParent !== null);
    },
    start(id = S.get('display.screensaver')) {
      const d = def(id);
      if (run || !d || !d.make || os.state !== 'desktop') return false;
      os.menu.close(); os.shell?.closePopups?.();
      const canvas = h('canvas', { width: os.width, height: os.height });
      const el = h('div', { class: 'os-saver' }, canvas);
      let draw; try { draw = d.make(os.width, os.height, env(true)); } catch (e) { console.error('[os.screensaver] make failed', e); return false; }
      const born = performance.now(); let p0 = null;
      const wake = (e) => {
        if (performance.now() - born < 450) return;
        if (e.type === 'pointermove') { p0 ??= { x: e.clientX, y: e.clientY }; if (Math.abs(e.clientX - p0.x) + Math.abs(e.clientY - p0.y) < 6) return; }
        e.preventDefault?.(); e.stopPropagation?.(); api.stop();
      };
      for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) el.addEventListener(ev, wake, { passive: false });
      os.layers.fullscreen.append(el);
      run = { el, stop: loop(canvas, draw, () => visible && !document.hidden) };
      os.emit('screensaver', true);
      return true;
    },
    stop() {
      if (!run) return false;
      run.stop(); run.el.remove(); run = null;
      os._lastInput = performance.now();
      os.emit('screensaver', false);
      return true;
    },
  };

  // idle watchdog: one cheap check per second
  setInterval(() => {
    if (run || os.state !== 'desktop' || ctx.ui?.modalOpen) return;
    const id = S.get('display.screensaver'); if (!id || id === 'none') return;
    const wait = Math.max(1, Number(S.get('display.screensaverWait')) || 3) * 60000;
    if (os.idleMs() >= wait && !os.layers.fullscreen.childElementCount) api.start(id);
  }, 1000);
  os.on('state', (s) => { if (s !== 'desktop') api.stop(); });
  ctx.bus?.on('os:active', (on) => { if (on) api.stop(); });
  ctx.bus?.on('os:visible', (v) => { visible = v !== false; });
  return api;
}

// ---------------------------------------------------------------------------------------------------------------
// Display Properties
// ---------------------------------------------------------------------------------------------------------------
const TABS = ['background', 'saver', 'appearance', 'settings'];
const DEPTHS = [{ value: '16', label: '16 Color' }, { value: '256', label: '256 Color' }, { value: 'high', label: 'High Color (16 bit)' }];
const SCHEME_BLURB = {
  'Chadows Standard': 'Factory silver and navy. Nobody was ever fired for choosing it.',
  'Fortuity Gold': 'Cream, navy and brass, like the office this PC lives in.',
  'Pacific Fog': 'Cool greys for people who own more than one fleece vest.',
  'Pumpkin Spice': 'Seasonal. Limited time. Stays installed until March.',
  'Midnight Shift': 'For the 2 a.m. deploy. Easy on the eyes, hard on the sleep schedule.',
  'High Contrast Black': 'Maximum legibility. Minimum subtlety.',
  'Gas Station Nachos': 'You were warned.',
};

export default function install(os, ctx) {
  const h = os.h, S = os.settings, ui = os.ui;
  os.screensaver = createScreensaver(os, ctx);
  let monitorUrl = null;
  const monitor = (screen) => h('div', { class: 'dp-monitor' }, screen, h('img', { alt: '', draggable: 'false', src: (monitorUrl ??= monitorArt().toDataURL()) }));

  /** Scaled-down live copy of the desktop, used inside the little monitor. */
  function miniDesktop() {
    const pat = h('i', { class: 'dp-pat' }), wall = h('i', { class: 'dp-wall' });
    const icons = h('div', { class: 'dp-mini-icons' }, ['computer', 'folder', 'recycle-empty'].map((n) => h('img', { alt: '', draggable: 'false', src: os.icons.url(n, 32) })));
    const bar = h('div', { class: 'dp-mini-bar' }, h('b', {}, h('img', { alt: '', src: os.icons.url('start', 16) }), 'Start'), h('span'), h('em'));
    const inner = h('div', { class: 'dp-mini' }, pat, wall, icons, bar);
    const screen = h('div', { class: 'dp-screen' }, inner);
    const api = {
      el: screen, inner,
      size(w, hh) { Object.assign(inner.style, { width: w + 'px', height: hh + 'px', transform: `scale(${152 / w}, ${112 / hh})` }); },
      wallpaper(id, mode, pattern) {
        const url = os.shell.wallpaperUrl(id); const art = os.shell.wallpapers().find((x) => x.id === id)?.art;
        Object.assign(wall.style, { backgroundImage: url ? `url("${url}")` : 'none', backgroundRepeat: mode === 'tile' ? 'repeat' : 'no-repeat', backgroundSize: mode === 'stretch' ? '100% 100%' : 'auto', backgroundPosition: mode === 'tile' ? '0 0' : 'center', imageRendering: art ? 'pixelated' : 'auto' });
        const pu = pattern && pattern !== 'none' ? os.shell.patternUrl(pattern) : null; pat.style.backgroundImage = pu ? `url(${pu})` : 'none';
      },
      scheme(name) { applyScheme(screen, name); },
    };
    api.size(os.width, os.height);
    return api;
  }

  function launch(args = {}) {
    const snap = () => ({
      wallpaper: S.get('display.wallpaper'), wallpaperMode: S.get('display.wallpaperMode'), pattern: S.get('display.pattern'),
      screensaver: S.get('display.screensaver'), screensaverWait: S.get('display.screensaverWait'),
      scheme: S.get('display.scheme'), fullDrag: !!S.get('desktop.fullDrag'),
      resolution: `${os.width}x${os.height}`, colors: S.get('display.colors'),
    });
    const draft = snap(); let applied = snap();
    let picture = { b: S.get('display.brightness'), c: S.get('display.contrast'), g: S.get('display.gamma') }; // what Cancel goes back to
    let win = null, applyBtn = null, stopPreview = null, tabIndex = 0;
    const dirty = () => { applyBtn.disabled = false; };

    // ---- Background ------------------------------------------------------------------------------------------
    const bgMini = miniDesktop();
    const paintBg = () => bgMini.wallpaper(draft.wallpaper, draft.wallpaperMode, draft.pattern);
    const patList = ui.list(os.shell.patterns().map((p) => ({ value: p.id, label: p.name })), { value: draft.pattern, style: { height: '74px' }, onSelect: (it) => { draft.pattern = it.value; paintBg(); dirty(); } });
    const wallItems = () => os.shell.wallpapers().map((x) => ({ value: x.id, label: x.name, mode: x.mode }));
    const wallList = ui.list(wallItems(), { value: draft.wallpaper, style: { height: '74px' }, onSelect: (it) => {
      if (draft.wallpaper !== it.value && it.mode) { draft.wallpaperMode = it.mode; for (const r of modeRadios) r.input.checked = r.input.value === it.mode; }
      draft.wallpaper = it.value; paintBg(); dirty();
    } });
    const rname = 'dpm' + Math.random().toString(36).slice(2, 7);
    const modeRadios = [['tile', '&Tile'], ['center', '&Center'], ['stretch', '&Stretch']].map(([v, l]) => ui.radio(rname, v, l.replace('&', ''), draft.wallpaperMode === v, (val) => { draft.wallpaperMode = val; paintBg(); dirty(); }));
    const browse = typeof os.dialog.openFile === 'function' ? ui.button('Browse...', async () => {
      const path = await os.dialog.openFile({ title: 'Browse for Wallpaper', dir: os.fs.isDir('C:\\Chadows\\Wallpaper') ? 'C:\\Chadows\\Wallpaper' : 'C:\\', filters: [{ name: 'Pictures', ext: ['bmp', 'jpg', 'jpeg', 'png', 'gif', 'webp'] }], parent: win });
      if (!path) return;
      const id = 'fs:' + path;
      if (!os.shell.wallpaperUrl(id)) { os.dialog.alert({ title: 'Display', icon: 'warning', text: `"${os.fs.basename(path)}" is not a picture this monitor can show.`, parent: win }); return; }
      if (!wallList.items.some((x) => x.value === id)) wallList.setItems([...wallList.items, { value: id, label: os.fs.basename(path).replace(/\.[^.]+$/, ''), mode: 'stretch' }]);
      wallList.select(id); draft.wallpaper = id; paintBg(); dirty();
    }, { cls: 'small' }) : null;
    const pageBg = h('div', { class: 'dp-page' }, monitor(bgMini.el),
      h('div', { class: 'dp-row' },
        ui.group('Pattern', patList), ui.group('Wallpaper', wallList, h('div', { class: 'w95-field-row dp-modes' }, h('span', { text: 'Display:' }), modeRadios, browse))));
    pageBg.querySelectorAll('.w95-group')[0].style.flex = '0 0 128px'; pageBg.querySelectorAll('.w95-group')[1].style.flex = '1 1 auto';

    // ---- Screen Saver ----------------------------------------------------------------------------------------
    const savers = os.screensaver.savers;
    const saverCanvas = h('canvas', { width: 152, height: 112 });
    const saverBlurb = h('div', { class: 'dp-blurb' });
    const optBtn = ui.button('Se&ttings...'.replace('&', ''), saverOptions);
    const prevBtn = ui.button('Preview', () => { stopSaverPreview(); if (!os.screensaver.start(draft.screensaver)) startSaverPreview(); else { const off = os.on('screensaver', (on) => { if (!on) { off(); if (!win.closed && tabIndex === 1) startSaverPreview(); } }); } });
    function startSaverPreview() { stopSaverPreview(); stopPreview = os.screensaver.preview(saverCanvas, draft.screensaver); }
    function stopSaverPreview() { stopPreview?.(); stopPreview = null; }
    const paintSaver = () => {
      const d = savers.find((s) => s.id === draft.screensaver) || savers[0];
      saverBlurb.textContent = d.blurb || ''; prevBtn.disabled = !d.make; optBtn.disabled = !d.make;
      if (tabIndex === 1) startSaverPreview();
    };
    async function saverOptions() {
      const d = savers.find((s) => s.id === draft.screensaver);
      if (!d?.options) { os.dialog.alert({ title: d?.name || 'Screen Saver', icon: 'info', text: 'This screen saver has no options that you can set.\n\nIt is perfect the way it is.', parent: win }); return; }
      const v = await os.dialog.prompt({ title: 'Bouncing Wordmark Setup', text: 'Text to bounce (leave it empty for the Chadows 95 logo):', value: S.get('display.screensaverText', ''), parent: win });
      if (v == null) return;
      S.set('display.screensaverText', v.trim().slice(0, 28)); paintSaver();
    }
    const saverSel = ui.select(savers.map((s) => ({ value: s.id, label: s.name })), savers.some((s) => s.id === draft.screensaver) ? draft.screensaver : 'none', (v) => { draft.screensaver = v; paintSaver(); dirty(); }, { style: { width: '150px' } });
    const waitSpin = ui.spin({ min: 1, max: 60, value: draft.screensaverWait, onchange: (v) => { draft.screensaverWait = v; dirty(); } });
    const pageSaver = h('div', { class: 'dp-page' }, monitor(saverCanvas),
      ui.group('Screen Saver',
        h('div', { class: 'w95-field-row' }, saverSel, optBtn, prevBtn),
        saverBlurb,
        h('div', { class: 'w95-field-row', style: { marginTop: '4px' } }, h('span', { text: 'Wait:' }), waitSpin, h('span', { text: 'minutes of nobody touching anything' }))));

    // ---- Appearance ------------------------------------------------------------------------------------------
    const tb = (cls) => h('button', { class: 'w95-tb ' + cls, tabindex: '-1', disabled: false, style: { pointerEvents: 'none' } });
    const mockWin = (title, active, style, body, onlyClose = false) => h('div', { class: 'w95-window' + (active ? ' active' : ''), style: { pointerEvents: 'none', ...style } },
      h('div', { class: 'w95-titlebar' }, h('span', { class: 'w95-title-text', text: title }), h('div', { class: 'w95-title-btns' }, onlyClose ? null : [tb('w95-tb-min'), tb('w95-tb-max')], tb('w95-tb-close'))), body);
    const mock = h('div', { class: 'dp-mock' },
      mockWin('Inactive Window', false, { left: '10px', top: '10px', width: '262px', height: '90px' }),
      mockWin('Active Window', true, { left: '22px', top: '36px', width: '300px', height: '128px' }, [
        h('div', { class: 'w95-menubar' }, h('div', { class: 'w95-menubar-item', text: 'Normal' }), h('div', { class: 'w95-menubar-item dp-dis', text: 'Disabled' }), h('div', { class: 'w95-menubar-item dp-sel', text: 'Selected' })),
        h('div', { class: 'w95-inset dp-mock-text' }, h('span', { text: 'Window Text' }), h('i'))]),
      mockWin('Message Box', true, { left: '128px', top: '108px', width: '200px', height: '68px' }, h('div', { class: 'dp-mock-msg' }, h('span', { text: 'Message Text' }), h('button', { class: 'w95-btn default', tabindex: '-1', text: 'OK' })), true));
    const swatches = h('div', { class: 'dp-swatches' }); const schemeBlurb = h('div', { class: 'dp-blurb' });
    const paintScheme = () => {
      const c = applyScheme(mock, draft.scheme);
      swatches.textContent = ''; for (const key of ['desktop', 'title', 'ititle', 'face', 'window', 'sel', 'text', 'tip']) swatches.append(h('i', { style: { background: c[key] }, 'data-tip': key }));
      schemeBlurb.textContent = SCHEME_BLURB[draft.scheme] || '';
    };
    const schemeSel = ui.select(Object.keys(SCHEMES), SCHEMES[draft.scheme] ? draft.scheme : 'Chadows Standard', (v) => { draft.scheme = v; paintScheme(); dirty(); }, { style: { width: '170px' } });
    const pageLook = h('div', { class: 'dp-page' }, mock,
      h('div', { class: 'w95-field-row' }, h('span', { text: 'Scheme:' }), schemeSel, swatches),
      schemeBlurb,
      ui.check('Show window contents while dragging', draft.fullDrag, (b) => { draft.fullDrag = b; dirty(); }));

    // ---- Settings --------------------------------------------------------------------------------------------
    const setMini = miniDesktop();
    const resList = os.resolutions || [[640, 480], [800, 600], [1024, 768]];
    const resLabel = h('div', { class: 'dp-reslabel' });
    const depthBar = h('canvas', { width: 150, height: 14, class: 'dp-depthbar' });
    const paintDepth = () => {
      const c = depthBar.getContext('2d'); const n = draft.colors === '16' ? 2 : draft.colors === '256' ? 5 : 31;
      for (let x = 0; x < 150; x++) { const hue = (x / 150) * 360; for (let y = 0; y < 14; y++) { const l = 30 + (y / 13) * 45; const q = (v) => Math.round((v / 100) * n) / n * 100; c.fillStyle = `hsl(${Math.round(hue / (360 / (n * 3))) * (360 / (n * 3))}, ${n === 2 ? 100 : 85}%, ${q(l)}%)`; c.fillRect(x, y, 1, 1); } }
    };
    const paintRes = () => { const [w, hh] = draft.resolution.split('x').map(Number); resLabel.textContent = `${w} by ${hh} pixels`; setMini.size(w, hh); setMini.wallpaper(draft.wallpaper, draft.wallpaperMode, draft.pattern); };
    const resSlider = ui.slider({ min: 0, max: resList.length - 1, step: 1, value: Math.max(0, resList.findIndex(([w, hh]) => `${w}x${hh}` === draft.resolution)), style: { width: '100%' },
      oninput: (i) => { draft.resolution = resList[i].join('x'); paintRes(); dirty(); }, onchange: () => os.sound.play('click') });
    const depthSel = ui.select(DEPTHS, draft.colors, (v) => { draft.colors = v; paintDepth(); dirty(); }, { style: { width: '100%' } });
    const picRow = (label, key, min, max, tip) => {
      const val = h('span', { class: 'dp-val' });
      const sl = ui.slider({ min, max, step: 1, value: S.get(key), style: { flex: '1 1 auto' }, oninput: (v) => { S.set(key, v); val.textContent = v + '%'; } });
      val.textContent = S.get(key) + '%';
      const row = h('div', { class: 'w95-field-row', 'data-tip': tip }, h('span', { class: 'dp-lab', text: label }), sl, val);
      row.sync = () => { sl.value = S.get(key); val.textContent = S.get(key) + '%'; };
      return row;
    };
    const picRows = [picRow('Brightness:', 'display.brightness', 40, 160, 'How hard the tube tries.'), picRow('Contrast:', 'display.contrast', 40, 160, 'Distance between the blacks and the whites.'), picRow('Gamma:', 'display.gamma', 40, 220, 'Bends the midtones. Applied with a real SVG transfer filter.')];
    const resetPic = ui.button('Reset', () => { for (const k of ['display.brightness', 'display.contrast', 'display.gamma']) S.set(k, 100); picRows.forEach((r) => r.sync()); os.sound.play('click'); }, { cls: 'small' });
    const pageSet = h('div', { class: 'dp-page' },
      h('div', { class: 'dp-row' }, monitor(setMini.el),
        h('div', { class: 'w95-col w95-grow', style: { gap: '8px' } },
          ui.group('Color palette', depthSel, depthBar),
          ui.group('Desktop area', h('div', { class: 'dp-res' }, h('span', { text: 'Less' }), h('span', { text: 'More' })), resSlider, resLabel))),
      ui.group('Picture', picRows, h('div', { class: 'w95-field-row', style: { justifyContent: 'space-between', marginTop: '2px' } }, h('span', { class: 'dp-blurb', text: 'Changes to the picture apply as you drag.' }), resetPic)));
    pageSet.querySelector('.dp-monitor').style.margin = '0';

    // ---- apply / close ---------------------------------------------------------------------------------------
    async function apply() {
      applyBtn.disabled = true;
      S.set('display.pattern', draft.pattern); S.set('display.wallpaperMode', draft.wallpaperMode); S.set('display.wallpaper', draft.wallpaper);
      S.set('display.screensaver', draft.screensaver); S.set('display.screensaverWait', draft.screensaverWait);
      S.set('display.scheme', draft.scheme); S.set('desktop.fullDrag', draft.fullDrag); S.set('display.colors', draft.colors);
      picture = { b: S.get('display.brightness'), c: S.get('display.contrast'), g: S.get('display.gamma') };
      const prev = applied; applied = { ...draft };
      if (draft.resolution !== prev.resolution) {
        const [w, hh] = draft.resolution.split('x').map(Number); const [pw, ph] = prev.resolution.split('x').map(Number);
        if (os.setResolution(w, hh)) {
          const keep = await keepResolution(w, hh);
          if (!keep) { os.setResolution(pw, ph); draft.resolution = applied.resolution = prev.resolution; if (!win.closed) { resSlider.value = Math.max(0, resList.findIndex(([a, b]) => `${a}x${b}` === draft.resolution)); paintRes(); } }
        }
      }
      return true;
    }
    function keepResolution(w, hh) {
      let left = 12; const count = h('b', { text: String(left) });
      const content = h('div', {}, 'Reverting in ', count, ' seconds.');
      const p = os.dialog.box({ title: 'Display Properties', icon: 'question', parent: win.closed ? null : win, buttons: ['&Yes', '&No'], cancel: 'No', sound: 'question',
        text: `The desktop has been resized to ${w} by ${hh}.\n\nIf you can read this, it worked. Do you want to keep this setting?`, content });
      const box = os.wm.active; // the message box that just opened
      const timer = setInterval(() => { left--; count.textContent = String(Math.max(0, left)); if (left <= 0) { clearInterval(timer); if (box && !box.closed && box.opts.className === 'w95-msgbox') box.close({ force: true }); } }, 1000);
      return p.then((r) => { clearInterval(timer); return r === 'Yes'; });
    }
    const revertPicture = () => { S.set('display.brightness', picture.b); S.set('display.contrast', picture.c); S.set('display.gamma', picture.g); };

    applyBtn = ui.button('Apply', () => { os.sound.play('click'); apply(); }, { disabled: true });
    const start = typeof args.tab === 'number' ? args.tab : Math.max(0, TABS.indexOf(String(args.tab || 'background')));
    tabIndex = Math.max(0, Math.min(3, start));
    const onTab = (i) => { tabIndex = i; if (i === 1) startSaverPreview(); else stopSaverPreview(); if (i === 3) { paintRes(); picRows.forEach((r) => r.sync()); } if (i === 0) paintBg(); };
    const tabs = ui.tabs([{ label: 'Background', content: pageBg }, { label: 'Screen Saver', content: pageSaver }, { label: 'Appearance', content: pageLook }, { label: 'Settings', content: pageSet }], { index: tabIndex, onChange: onTab });

    win = os.wm.create({
      title: 'Display Properties', icon: 'display', appId: 'display', className: 'dp-window', resizable: false, minimizable: false, maximizable: false, escClose: true, center: true,
      width: 'auto', height: 'auto',
      content: h('div', { class: 'w95-dialog', style: { gap: '8px', padding: '7px 7px 8px' } }, tabs,
        h('div', { class: 'w95-dialog-buttons right' }, ui.button('OK', async () => { await apply(); picture = null; win.close(); }, { def: true }), ui.button('Cancel', () => win.close()), applyBtn)),
    });
    win.selectTab = (t) => tabs.select(typeof t === 'number' ? t : Math.max(0, TABS.indexOf(String(t))));
    win.on('close', () => { stopSaverPreview(); offRes(); if (picture) revertPicture(); });
    const offRes = os.on('resolution', () => { bgMini.size(os.width, os.height); paintBg(); });
    paintBg(); paintScheme(); paintDepth(); paintRes(); paintSaver(); onTab(tabIndex);
    return win;
  }

  os.registerApp({
    id: 'display', name: 'Display Properties', menuLabel: 'Display', icon: 'display', exe: 'DISPLAY.EXE', single: true,
    applet: { name: 'Display', tip: 'Wallpaper, screen savers, colours, resolution, and the knobs on the front of the monitor.' },
    launch,
    onRelaunch(args, win) { if (args && args.tab != null) win.selectTab?.(args.tab); },
  });
}
