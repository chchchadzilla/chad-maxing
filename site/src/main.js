// Bootstrap. Builds the engine, loads every room module, mounts the OS onto the CRT, wires the HUD.
//
// Dev/test query params (see docs/DEV.md):
//   ?go                 skip the "Come on in" gate
//   ?p=0.77             start at this scroll progress
//   ?mods=shell,desk    only load these room modules (comma list of ids below); '-' loads none
//   ?noos               don't mount the OS
//   ?cam=x,y,z,lx,ly,lz[,fov]   freeze the camera at this pose (disables the rail camera)
//   ?noink              disable the ink outline pass (debug)
import * as THREE from 'three';
import gsap from 'gsap';
import { engine } from './core/engine.js';
import { bus, state } from './core/bus.js';
import * as T from './core/toon.js';
import * as L from './core/layout.js';
import { interact } from './core/interact.js';
import { scroll } from './core/scroll.js';
import { audio } from './core/audio.js';
import { ui } from './core/ui.js';
import { domScreen } from './core/domscreen.js';
import { DB, PROJECTS, CATEGORIES, byId } from '../data/projects.js';

const qs = new URLSearchParams(location.search);
// The building-site switches only work on a developer's machine: on the public site a shared link cannot strip the room.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(location.hostname);
if (!LOCAL) for (const k of ['mods', 'noos', 'cam', 'noink']) qs.delete(k);
const $ = (s) => document.querySelector(s);

// Room modules, in build order. Each exports `async function build(ctx)` and returns its public API object.
const ROOM_MODULES = [
  ['shell', './room/shell.js'],           // walls, floor, ceiling, door, hallway, first-person arm, mat, switch
  ['windows', './room/windows.js'],       // window wall, roller shades, parallax vista
  ['lights', './room/lights.js'],         // LED strips, lamps, light controls
  ['furniture', './room/furniture.js'],   // couch, rug, coffee table, credenza, cabinet, plant, frames, cat, Tuity
  ['clock', './room/clock.js'],           // wall clock
  ['whiteboard', './room/whiteboard.js'], // rolling whiteboard + project map
  ['tv', './room/tv.js'],                 // TV + FortuiTV launcher
  ['desk', './room/desk.js'],             // desk, CRT, keyboard, tower, speaker, gnome, stapler, fire...
];

const ctx = {
  THREE, gsap, engine, T, L, interact, scroll, audio, bus, state, ui, domScreen,
  DB, PROJECTS, CATEGORIES, byId,
  scene: null, camera: null,
  room: {},   // id -> module API (filled as modules build)
  os: null,   // OS API once mounted
  qs,
};
window.__office = ctx;

function setProgress(f, text) {
  $('#loader-fill').style.width = `${Math.round(f * 100)}%`;
  if (text) $('#loader-text').textContent = text;
}

async function loadFonts() {
  const fonts = ['400 32px "Patrick Hand"', '400 32px "VT323"', '500 32px "Archivo"', '700 32px "Archivo"', '500 32px "Cormorant"', 'italic 500 32px "Cormorant"', '600 32px "Cormorant"'];
  try { await Promise.all(fonts.map((f) => document.fonts.load(f))); } catch { /* fall back to system fonts */ }
}

function setupCaptions() {
  document.querySelectorAll('#captions .cap').forEach((el) => {
    const from = Number(el.dataset.from), to = Number(el.dataset.to);
    const startOn = el.hasAttribute('data-start-on');
    if (startOn) gsap.set(el, { autoAlpha: 1, y: 0 });
    else scroll.tween(el, { autoAlpha: 1, y: 0, from: { autoAlpha: 0, y: 26 }, ease: 'power2.out' }, from, from + 0.02);
    scroll.tween(el, { autoAlpha: 0, y: -22, ease: 'power2.in' }, to - 0.02, to);
  });
}

function setupHud() {
  $('#btn-index').addEventListener('click', () => ui.showIndex());
  const snd = $('#btn-sound');
  const paint = () => { snd.setAttribute('aria-pressed', String(!audio.muted)); };
  snd.addEventListener('click', () => { audio.toggleMuted(); audio.sfx('click'); });
  bus.on('volume', paint); paint();
  document.querySelector('[data-goto="door"]').addEventListener('click', (e) => { e.preventDefault(); scroll.goTo('door'); });

  const standup = $('#btn-standup');
  standup.addEventListener('click', () => scroll.goTo('desk', { duration: 1.6 }));
  const osLayer = $('#os-layer');
  let turnTold = false;
  const syncOs = () => {
    const active = state.p >= L.P.OS_INTERACTIVE && !!ctx.os;
    if (active !== document.body.classList.contains('os-active')) {
      document.body.classList.toggle('os-active', active);
      standup.hidden = !active;
      if (active) osLayer.setAttribute('data-lenis-prevent', ''); else osLayer.removeAttribute('data-lenis-prevent');
      bus.emit('os:active', active);
      // an upright phone shows the whole 4:3 screen, but small: say so once
      if (active && !turnTold && innerWidth < 560 && innerHeight > innerWidth * 1.2) { turnTold = true; ui.toast('Turn the phone sideways. It is a 4:3 world in there.', { ms: 4200 }); }
    }
    document.body.classList.toggle('at-end', state.p > 0.93);
  };
  osLayer.removeAttribute('data-lenis-prevent');
  bus.on('p', syncOs); syncOs();

  const HINTS = {
    door: '', room: 'drag to look around · click anything',
    whiteboard: 'click a sticky note · drag to draw', tv: 'click the TV or use the arrow keys',
    desk: 'click things on the desk · scroll to sit down', computer: '',
  };
  // fingers tap and have no arrow keys
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) Object.assign(HINTS, { room: 'drag to look around · tap anything', whiteboard: 'tap a sticky note · drag to draw', tv: 'tap the TV · the remote is bottom left', desk: 'tap things on the desk · scroll to sit down' });
  if (matchMedia('(hover: none) and (pointer: coarse)').matches) { const tvCap = $('.cap-bottom p'); if (tvCap) tvCap.textContent = 'The office TV, rebuilt from the launcher up. Tap it, or use the remote.'; }
  const hint = () => ui.setHint(state.p > 0.012 ? HINTS[state.station] : '');
  bus.on('station', hint); bus.on('p', hint);

  // plain-text list for screen readers / crawlers
  const sr = $('#sr-works');
  for (const c of CATEGORIES) {
    const h2 = document.createElement('h2'); h2.textContent = `${c.name} (${c.count})`;
    const ul = document.createElement('ul');
    for (const p of PROJECTS.filter((x) => x.category === c.name)) { const li = document.createElement('li'); li.textContent = `${p.name} — ${p.type}. ${p.desc} ${p.metrics}`; ul.append(li); }
    sr.append(h2, ul);
  }
}

async function buildRoom() {
  const only = qs.get('mods');
  const list = only == null ? ROOM_MODULES : ROOM_MODULES.filter(([id]) => only.split(',').includes(id));
  let done = 0;
  for (const [id, path] of list) {
    setProgress(0.15 + 0.6 * (done / list.length), `Building ${id}…`);
    try {
      const mod = await import(path);
      ctx.room[id] = (await mod.build(ctx)) || {};
    } catch (e) {
      console.error(`[main] room module "${id}" failed`, e);
      ctx.room[id] = null;
    }
    done++;
    await new Promise((r) => setTimeout(r, 0));
  }
}

async function mountOs() {
  if (qs.has('noos')) return;
  setProgress(0.82, 'Finding the power button…');
  try {
    const { mount } = await import('./os/kernel.js');
    const os = await mount(ctx);
    ctx.os = os;
    $('#os-layer').append(os.root);
    const screen = ctx.room.desk?.crtScreen;
    if (screen) {
      ctx.osLink = domScreen.attach(os.root, screen, {
        width: os.width, height: os.height,
        visible: () => state.p >= L.P.OS_VISIBLE,
        onVisible: (v) => bus.emit('os:visible', v),
      });
      bus.on('os:resolution', (w, h) => ctx.osLink.setSize(w, h));
    } else {
      // no CRT in this build (harness): show the OS centred, scaled to fit
      const fit = () => {
        const s = Math.min(innerWidth / os.width, innerHeight / os.height) * 0.9;
        Object.assign(os.root.style, { position: 'fixed', left: `${(innerWidth - os.width * s) / 2}px`, top: `${(innerHeight - os.height * s) / 2}px`, transformOrigin: '0 0', transform: `scale(${s})`, width: `${os.width}px`, height: `${os.height}px` });
      };
      fit(); addEventListener('resize', fit);
    }
    scroll.cross(L.P.PC_BOOT, (dir) => { if (dir > 0 && !state.pcOn) os.power(true); });
  } catch (e) {
    console.error('[main] OS failed to mount', e);
  }
}

function freezeCam() {
  const c = qs.get('cam');
  if (!c) return;
  const v = c.split(',').map(Number);
  engine.onUpdate(() => {
    engine.camera.position.set(v[0], v[1], v[2]);
    engine.camera.lookAt(v[3], v[4], v[5]);
    if (v[6] && engine.camera.fov !== v[6]) { engine.camera.fov = v[6]; engine.camera.updateProjectionMatrix(); }
  });
}

async function main() {
  const canvas = $('#stage');
  // No WebGL 2: the works are still all here as a plain, searchable list. The list is the page, so closing it reopens it.
  const plainList = () => {
    document.body.classList.add('no-webgl');
    $('#loader-text').textContent = 'This browser can’t draw the office (no WebGL).';
    const b = $('#btn-enter'); b.hidden = false; b.textContent = 'Show the plain list';
    let wired = false;
    b.onclick = () => {
      if (!wired) {
        wired = true; ui.init({}); $('#loader').classList.add('done');
        $('#btn-index').addEventListener('click', () => ui.showIndex());
        bus.on('modal', (on) => { if (!on) setTimeout(() => { if (!ui.modalOpen) ui.showIndex(); }, 300); });
      }
      ui.showIndex();
    };
    b.focus({ preventScroll: true });
  };
  let gl2 = false;
  try { gl2 = !!document.createElement('canvas').getContext('webgl2'); } catch { gl2 = false; }
  if (!gl2) { plainList(); return; }
  try {
    engine.init(canvas);
  } catch (e) {
    console.error(e);
    plainList();
    return;
  }
  ctx.scene = engine.scene; ctx.camera = engine.camera;
  if (qs.has('noink')) engine.passes.ink.enabled = false;

  setProgress(0.05, 'Sharpening pencils…');
  await loadFonts();
  scroll.init({ trackEl: $('#track') });
  scroll.lock();                                   // nobody walks in before the door is opened
  ui.init({ scroll });
  interact.init({ tooltip: $('#tooltip') });
  setupCaptions();
  setupHud();

  await buildRoom();
  await mountOs();
  freezeCam();

  setProgress(0.95, 'Straightening the picture frames…');
  engine.start();
  // let shaders compile + first frames settle behind the loader
  await new Promise((r) => setTimeout(r, 350));
  setProgress(1, 'Ready.');
  bus.emit('ready', ctx);

  const enter = () => {
    audio.unlock();
    scroll.unlock();
    document.body.classList.remove('is-loading');
    $('#loader').classList.add('done');
    bus.emit('enter');
  };
  const startP = qs.get('p') ?? ({ '#whiteboard': 0.365, '#tv': 0.57, '#desk': 0.77, '#computer': 0.99 })[location.hash];
  if (startP != null) requestAnimationFrame(() => scroll.jump(Number(startP)));
  const askedWork = (qs.get('work') || '').toUpperCase();
  if (PROJECTS.some((p) => p.id === askedWork)) bus.on('enter', () => setTimeout(() => ui.showProject(askedWork), 600));
  if (qs.has('go') || navigator.webdriver) enter();
  else {
    const b = $('#btn-enter');
    b.hidden = false;
    b.addEventListener('click', enter, { once: true });
    b.focus({ preventScroll: true });
  }
}

main();
