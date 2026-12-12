// FortuiTV: the launcher that runs on the office TV. Draws into a 1280x720 canvas (room/tv.js maps it onto the
// screen mesh). Screens live in sibling files; this file owns navigation, settings, the boot splash, the OSD,
// the idle chrome fade and the film-sound pass.
//
//   const tv = createFortuiTV(env)
//   tv.boot()                       power-on splash, lands on Home
//   tv.press('left'|'right'|'up'|'down'|'ok'|'back'|'home'|'menu'|'volup'|'voldown'|'mute')
//   tv.pointer(x, y, click)         canvas-space pointer (hover moves focus, click selects)
//   tv.update(dt) -> boolean        advance; true when the canvas needs a redraw
//   tv.draw()                       paint the current frame
//   tv.needsFilm / tv.wantsFilmSound()   what the set should do with the <video>
//
// env (from room/tv.js): { canvas, video, poster, PROJECTS, CATEGORIES, byId, sfx(name, vol), music(name|null),
//   musicClock(), audio, film:{restart,seek,toggle,paused,time,duration}, showProject(id), goDesk(), power(on),
//   applyPicture(brightness, mode), atStation(), pcOn() }
import { W, H, C, font, italic, tracked, rr, clamp, damp, smooth, loadImg, ready, wordmark, speaker } from './draw.js';
import { createHome } from './home.js';
import { createInputs } from './inputs.js';
import { createHighway } from './highway.js';
import { createWorks } from './works.js';
import { createControl } from './control.js';
import { createUplink } from './uplink.js';

const STORE = 'office.tv';
const DEFAULTS = { games: true, menuSound: true, filmSound: true, brightness: 1, picture: 0, sweep: 0 };
const IDLE_FADE = 25;       // seconds of no input before the Home chrome fades
const FILM_PASS = 60;       // one loop of the film plays with sound, then it goes quiet
const BOOT_HOLD = 1.25, BOOT_END = 1.9;
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const ART = './assets/tv/';

export function createFortuiTV(env) {
  const g = env.canvas.getContext('2d', { alpha: false });
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && typeof saved === 'object') for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k]) settings[k] = saved[k];
  } catch { /* private mode */ }
  settings.brightness = clamp(settings.brightness, 0.5, 1.2);
  settings.picture = clamp(Math.round(settings.picture), 0, 2);

  const images = new Map();
  const trans = { phase: 0, t: 0, next: '', arg: null, back: false };
  const osd = { kind: '', t: 0, text: '' };
  let lastSec = -1, lastMin = -1, greeting = '';

  const tv = {
    env, g, settings, W, H,
    screens: {}, cur: null, curId: '', stack: [],
    idle: 0, dirty: true, bootT: -1, live: false,
    clock: '', date: '', seconds: 0,
    sleepAt: 0, sleepLeft: '',
    passLeft: 0,

    /** Lazily loaded launcher art (bg_highway, set_sound, …). */
    img(name) {
      let im = images.get(name);
      if (!im) { im = loadImg(`${ART}${name}.jpg`); im.onload = () => { tv.dirty = true; }; images.set(name, im); }
      return im;
    },

    save() { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ } },
    set(key, value) {
      settings[key] = value;
      tv.save();
      if (key === 'brightness' || key === 'picture') env.applyPicture(settings.brightness, settings.picture);
      if (key === 'menuSound') env.music(value && tv.cur ? tv.cur.music || null : null);
      if (key === 'filmSound' && !value) tv.passLeft = 0;
      tv.dirty = true;
    },

    sfx(name, vol) { if (settings.menuSound) env.sfx(name, vol); },
    toast(text, secs = 2.2) { osd.kind = 'toast'; osd.text = text; osd.t = secs; tv.dirty = true; },

    // --- navigation ---------------------------------------------------------------
    open(id, arg) {
      if (!tv.screens[id] || trans.phase === 1) return;
      if (tv.curId) tv.stack.push(tv.curId);
      go(id, arg, false);
    },
    /** Swap the top screen without growing the back stack (Highway <-> list view). */
    replace(id, arg) { if (tv.screens[id] && trans.phase !== 1) go(id, arg, false); },
    back() {
      if (trans.phase === 1) return;
      if (tv.stack.length) go(tv.stack.pop(), null, true);
      else if (tv.curId !== 'home') go('home', null, true);
    },
    home() {
      tv.stack.length = 0;
      if (tv.curId !== 'home' || trans.phase === 1) go('home', null, true);
      tv.idle = 0; tv.dirty = true;
    },

    // --- power -----------------------------------------------------------------------
    boot() {
      tv.live = true; tv.bootT = 0; tv.idle = 0; tv.stack.length = 0; trans.phase = 0;
      osd.t = 0; tv.sleepAt = 0; tv.sleepLeft = '';
      const h = new Date().getHours();
      greeting = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
      swap('home', null, true);
      tick(true);
      env.applyPicture(settings.brightness, settings.picture);
      for (const n of ['bg_highway', 'bg_controlroom', 'bg_uplink']) tv.img(n);
      tv.dirty = true;
    },
    shutdown() {
      if (tv.cur?.leave) tv.cur.leave();
      tv.live = false; tv.cur = null; tv.curId = ''; tv.stack.length = 0; tv.passLeft = 0; tv.bootT = -1; tv.sleepAt = 0;
      env.music(null);
    },
    /** Walked away: fall back to the muted film with no chrome. */
    screensaver() {
      if (!tv.live) return;
      tv.home();
      tv.idle = IDLE_FADE + 1; tv.passLeft = 0;
    },
    /** The visitor is back in front of the set: bring the chrome back. */
    wake() { if (tv.live) { tv.idle = 0; tv.dirty = true; } },
    /** Give the film one loop with sound (used once per power cycle when the visitor is on the couch). */
    armFilmPass() { if (settings.filmSound) tv.passLeft = FILM_PASS; },
    setSleep(minutes) {
      tv.sleepAt = minutes > 0 ? performance.now() / 1000 + minutes * 60 : 0;
      tv.sleepLeft = '';
      tick(true);
    },

    get needsFilm() { return tv.live && !!tv.cur && !!tv.cur.usesFilm; },
    wantsFilmSound() {
      if (!tv.live || !tv.cur) return false;
      if (tv.curId === 'film') return true;
      return tv.curId === 'home' && settings.filmSound && tv.passLeft > 0 && tv.bootT < 0;
    },
    get chromeHidden() { return tv.idle > IDLE_FADE; },

    // --- input -----------------------------------------------------------------------
    press(key) {
      if (!tv.live) return false;
      const asleep = tv.curId === 'home' && tv.chromeHidden;
      tv.idle = 0; tv.dirty = true;
      if (key === 'volup' || key === 'voldown' || key === 'mute') { volume(key); return true; }
      if (tv.bootT >= 0) { if (tv.bootT < BOOT_HOLD) tv.bootT = BOOT_HOLD; return true; }
      if (trans.phase === 1) return true;
      if (key === 'home') {
        if (tv.curId !== 'home') { tv.sfx('back'); tv.home(); } else tv.cur.key('home');
        return true;
      }
      if (asleep && key !== 'back') { tv.sfx('tick', 0.5); return true; } // first press only wakes the chrome
      if (tv.cur.key(key)) return true;
      if (key === 'back') {
        if (tv.curId !== 'home') { tv.sfx('back'); tv.back(); }
        return true;
      }
      return false;
    },

    pointer(x, y, click) {
      if (!tv.live || tv.bootT >= 0 || trans.phase === 1) return;
      const asleep = tv.curId === 'home' && tv.chromeHidden;
      if (click || asleep) tv.dirty = true;
      tv.idle = 0;
      if (asleep) return;
      tv.cur.pointer?.(x, y, !!click);
    },

    // --- frame -----------------------------------------------------------------------
    update(dt) {
      if (!tv.live) return false;
      let anim = tv.dirty;
      tv.idle += dt;
      if (tick(false)) anim = true;
      if (tv.bootT >= 0) { tv.bootT += dt; anim = true; if (tv.bootT >= BOOT_END) tv.bootT = -1; }
      if (trans.phase === 1) {
        trans.t += dt; anim = true;
        if (trans.t >= 0.11) { swap(trans.next, trans.arg, trans.back); trans.phase = 2; trans.t = 0; }
      } else if (trans.phase === 2) {
        trans.t += dt; anim = true;
        if (trans.t >= 0.24) trans.phase = 0;
      }
      if (tv.cur && tv.cur.update(dt)) anim = true;
      if (osd.t > 0) { osd.t -= dt; anim = true; }
      if (tv.passLeft > 0 && tv.curId === 'home' && tv.bootT < 0 && env.atStation() && !env.film.paused) {
        tv.passLeft -= dt;
        if (tv.passLeft <= 0) tv.passLeft = 0;
      }
      return anim;
    },

    draw() {
      if (!tv.live || !tv.cur) { g.fillStyle = C.black; g.fillRect(0, 0, W, H); return; }
      g.globalAlpha = 1;
      tv.cur.draw(g);
      g.globalAlpha = 1;
      if (trans.phase) {
        g.globalAlpha = trans.phase === 1 ? clamp(trans.t / 0.11) : 1 - smooth(0, 0.24, trans.t);
        g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
        g.globalAlpha = 1;
      }
      if (tv.bootT >= 0) drawBoot();
      if (osd.t > 0) drawOsd();
      tv.dirty = false;
    },

    /** The film, full-bleed (poster until the first frame decodes). */
    drawFilm(gg) {
      const v = env.video;
      if (v.readyState >= 2) gg.drawImage(v, 0, 0, W, H);
      else if (ready(env.poster)) gg.drawImage(env.poster, 0, 0, W, H);
      else { gg.fillStyle = C.navy; gg.fillRect(0, 0, W, H); }
    },
  };

  function go(id, arg, back) {
    trans.next = id; trans.arg = arg; trans.back = back; trans.phase = 1; trans.t = 0; tv.dirty = true;
  }
  function swap(id, arg, back) {
    if (tv.cur?.leave) tv.cur.leave();
    tv.cur = tv.screens[id]; tv.curId = id;
    tv.cur.enter(arg, back);
    env.music(settings.menuSound ? tv.cur.music || null : null);
    tv.dirty = true;
  }

  /** Once a second: clock, date, sleep countdown. Returns true if anything visible changed. */
  function tick(force) {
    const d = new Date();
    const s = d.getSeconds();
    if (s === lastSec && !force) return false;
    lastSec = s; tv.seconds = s;
    const m = d.getMinutes();
    if (m !== lastMin || force) {
      lastMin = m;
      const h = d.getHours() % 12 || 12;
      tv.clock = `${h}:${m < 10 ? '0' : ''}${m}`;
      tv.date = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
    }
    if (tv.sleepAt) {
      const left = Math.ceil(tv.sleepAt - performance.now() / 1000);
      if (left <= 0) { tv.sleepAt = 0; tv.sleepLeft = ''; env.power(false); return true; }
      const ss = left % 60;
      tv.sleepLeft = `${Math.floor(left / 60)}:${ss < 10 ? '0' : ''}${ss}`;
    }
    return true;
  }

  function volume(key) {
    const a = env.audio;
    if (key === 'mute') a.setMuted(!a.muted);
    else {
      if (a.muted) a.setMuted(false);
      a.setVolume(Math.round((a.volume + (key === 'volup' ? 0.1 : -0.1)) * 10) / 10);
    }
    tv.sfx('tick', 0.6);
    osd.kind = 'vol'; osd.t = 1.8;
  }

  // --- overlays ----------------------------------------------------------------------
  let bootGrad = null;
  function drawBoot() {
    const t = tv.bootT;
    const a = 1 - smooth(BOOT_HOLD, BOOT_END, t);
    if (!bootGrad) {
      bootGrad = g.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 760);
      bootGrad.addColorStop(0, '#1c2f5c'); bootGrad.addColorStop(0.55, C.navy); bootGrad.addColorStop(1, C.black);
    }
    g.globalAlpha = a;
    g.fillStyle = C.black; g.fillRect(0, 0, W, H);
    g.globalAlpha = a * smooth(0, 0.45, t);
    g.fillStyle = bootGrad; g.fillRect(0, 0, W, H);
    const m = smooth(0.2, 0.75, t);
    g.globalAlpha = a * m;
    const mh = 92, mw = Math.round(mh * 5.27);
    wordmark(g, (W - mw) / 2, H / 2 - mh / 2 - 26 + (1 - m) * 10, mh);
    const lw = 360 * smooth(0.35, 1.0, t);
    g.fillStyle = C.gold; g.fillRect(W / 2 - lw / 2, H / 2 + 52, lw, 2);
    g.globalAlpha = a * smooth(0.55, 1.0, t);
    g.fillStyle = C.creamDim; g.font = italic(36); g.textAlign = 'center';
    g.fillText(`${greeting}. Tuity is on his way.`, W / 2, H / 2 + 108);
    g.globalAlpha = 1;
  }

  function drawOsd() {
    const a = clamp(osd.t / 0.3);
    const y = 34;
    g.save();
    g.globalAlpha = a;
    g.textBaseline = 'middle';
    if (osd.kind === 'vol') {
      const w = 468, x = (W - w) / 2, au = env.audio;
      rr(g, x, y, w, 68, 34); g.fillStyle = 'rgba(7,12,26,0.9)'; g.fill();
      g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
      g.fillStyle = C.cream; g.strokeStyle = C.cream;
      speaker(g, x + 44, y + 34, au.muted);
      const n = Math.round(au.volume * 10);
      for (let i = 0; i < 10; i++) {
        g.fillStyle = !au.muted && i < n ? C.gold : 'rgba(246,238,220,0.18)';
        rr(g, x + 84 + i * 28, y + 22, 20, 24, 4); g.fill();
      }
      g.fillStyle = C.cream; g.font = font(600, 28); g.textAlign = 'right';
      g.fillText(au.muted ? 'MUTE' : String(n * 10), x + w - 26, y + 36);
    } else {
      g.font = italic(34);
      const w = Math.min(1100, Math.ceil(g.measureText(osd.text).width) + 72), x = (W - w) / 2;
      rr(g, x, y, w, 64, 32); g.fillStyle = 'rgba(7,12,26,0.9)'; g.fill();
      g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
      g.fillStyle = C.cream; g.textAlign = 'center';
      g.fillText(osd.text, W / 2, y + 32, w - 48);
    }
    g.restore();
  }

  /** Shared header for the menu screens: small gold kicker + serif title, top-left. */
  tv.header = (gg, kicker, title, x = 48, y = 58) => {
    gg.textBaseline = 'alphabetic';
    gg.fillStyle = C.gold; gg.font = font(600, 22);
    tracked(gg, kicker, x, y, 6, 'left');
    gg.fillStyle = C.cream; gg.font = font(600, 62, 'Cormorant');
    gg.textAlign = 'left'; gg.fillText(title, x - 2, y + 58);
  };
  /** Clock in the top-right corner of menu screens. */
  tv.corner = (gg, a = 1) => {
    gg.globalAlpha = a;
    gg.textBaseline = 'alphabetic'; gg.textAlign = 'right';
    gg.fillStyle = C.cream; gg.font = font(300, 46); gg.fillText(tv.clock, W - 48, 78);
    gg.globalAlpha = 1;
  };
  tv.damp = damp;

  tv.screens.home = createHome(tv);
  Object.assign(tv.screens, createInputs(tv));        // hdmi1, hdmi2, hdmi3, mirror, film
  tv.screens.highway = createHighway(tv);
  Object.assign(tv.screens, createWorks(tv));         // list, detail
  tv.screens.control = createControl(tv);
  tv.screens.uplink = createUplink(tv);
  return tv;
}
