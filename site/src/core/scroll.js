// Scroll = time. Locomotive Scroll (Lenis) smooths the page scroll, GSAP ScrollTrigger scrubs one master
// timeline of duration 1, and the camera rides a keyframed rail. Scrolling back up reverses everything.
import * as THREE from 'three';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import LocomotiveScroll from 'locomotive-scroll';
import { engine } from './engine.js';
import { bus, state } from './bus.js';
import { RAIL, STATIONS, P, SCROLL_SCREENS } from './layout.js';

gsap.registerPlugin(ScrollTrigger);

const proxy = { p: 0 };
const tl = gsap.timeline({ paused: true, defaults: { ease: 'none' } });
tl.to(proxy, { p: 1, duration: 1 }, 0);

let loco = null, lenis = null, track = null;
const crossings = []; // { p, fn }
let lastP = 0;

// --- rail --------------------------------------------------------------------
const keys = RAIL.map((k) => ({ ...k, posV: new THREE.Vector3(...k.pos), lookV: new THREE.Vector3(...k.look) }));
for (const k of keys) k.dist = k.posV.distanceTo(k.lookV);
// A dwell is two keys with the same pose. The spline would still swing out and back between them (its tangents
// come from the neighbouring keys), drifting the camera a few centimetres off the pose the stations are built
// around, so dwells are held exactly.
keys.forEach((k, i) => { const nx = keys[i + 1]; k.dwell = !!nx && k.posV.equals(nx.posV) && k.lookV.equals(nx.lookV); });
/** A key's fov, widened if its `fit` subject would not fit the current viewport. */
const RAD2 = 360 / Math.PI;
function keyFov(k) {
  if (!k.fit) return k.fov;
  const a = engine.camera?.aspect || 1.6;
  return Math.max(k.fov, RAD2 * Math.atan(Math.max(k.fit[1] / 2, k.fit[0] / (2 * a)) / k.dist));
}
const posCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.posV), false, 'centripetal');
const lookCurve = new THREE.CatmullRomCurve3(keys.map((k) => k.lookV), false, 'centripetal');
const n = keys.length;
const easeIn = (t) => t * t, easeOut = (t) => 1 - (1 - t) * (1 - t), easeInOut = (t) => t * t * (3 - 2 * t);
const _pos = new THREE.Vector3(), _look = new THREE.Vector3();

/** Pose on the rail at progress p. Returns shared vectors — copy if you keep them. */
export function railAt(p) {
  p = Math.min(1, Math.max(0, p));
  let i = 0;
  while (i < n - 2 && p > keys[i + 1].p) i++;
  const a = keys[i], b = keys[i + 1];
  let t = b.p > a.p ? (p - a.p) / (b.p - a.p) : 0;
  t = a.hold && b.hold ? easeInOut(t) : b.hold ? easeOut(t) : a.hold ? easeIn(t) : t;
  const u = (i + t) / (n - 1);
  if (a.dwell) { _pos.copy(a.posV); _look.copy(a.lookV); } else { posCurve.getPoint(u, _pos); lookCurve.getPoint(u, _look); }
  const fa = keyFov(a), fb = keyFov(b);
  return { pos: _pos, look: _look, fov: fa + (fb - fa) * easeInOut(t) };
}

// --- camera rig ----------------------------------------------------------------
const rig = {
  yaw: 0, pitch: 0,             // pointer parallax (smoothed)
  dragYaw: 0, dragPitch: 0,     // drag-to-look offset
  bobPhase: 0, bobAmt: 0, lastPos: new THREE.Vector3(), dragP: 0, holding: false,
  px: 0.5, py: 0.5,
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qo = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const UP = new THREE.Vector3(0, 1, 0);

function updateCamera(dt) {
  const cam = engine.camera;
  const p = state.p;
  const { pos, look, fov } = railAt(p);

  // parallax look from pointer position; fades out once the OS owns the pointer
  const osBlend = THREE.MathUtils.smoothstep(p, P.OS_INTERACTIVE - 0.05, P.OS_INTERACTIVE);
  const amt = (1 - osBlend) * (state.reducedMotion ? 0.3 : 1);
  const ty = -(rig.px - 0.5) * 0.2 * amt, tp = -(rig.py - 0.5) * 0.11 * amt;
  const k = 1 - Math.exp(-dt * 5);
  rig.yaw += (ty - rig.yaw) * k; rig.pitch += (tp - rig.pitch) * k;

  // drag-look relaxes back once the visitor scrolls on
  if (!rig.holding && Math.abs(p - rig.dragP) > 0.004) {
    const r = 1 - Math.exp(-dt * 3);
    rig.dragYaw -= rig.dragYaw * r; rig.dragPitch -= rig.dragPitch * r;
    if (Math.abs(rig.dragYaw) + Math.abs(rig.dragPitch) < 0.002) { rig.dragYaw = rig.dragPitch = 0; rig.dragP = p; }
  }
  if (osBlend > 0) { rig.dragYaw *= 1 - osBlend; rig.dragPitch *= 1 - osBlend; }

  // footstep bob while the camera translates
  const speed = dt > 0 ? pos.distanceTo(rig.lastPos) / dt : 0;
  rig.lastPos.copy(pos);
  const walk = Math.min(1, speed / 1.1);
  rig.bobAmt += (walk - rig.bobAmt) * (1 - Math.exp(-dt * 6));
  rig.bobPhase += dt * (4 + speed * 5);
  const bob = state.reducedMotion ? 0 : rig.bobAmt;

  cam.position.copy(pos);
  cam.position.y += Math.sin(rig.bobPhase * 2) * 0.014 * bob;
  _m.lookAt(cam.position, look, UP);
  _q.setFromRotationMatrix(_m);
  _e.set(rig.pitch + rig.dragPitch, rig.yaw + rig.dragYaw, Math.sin(rig.bobPhase) * 0.006 * bob);
  _qo.setFromEuler(_e);
  cam.quaternion.copy(_q).multiply(_qo);
  if (Math.abs(cam.fov - fov) > 0.001) { cam.fov = fov; cam.updateProjectionMatrix(); }
}

function stationAt(p) {
  for (const s of STATIONS) if (p >= s.from && p < s.to) return s;
  return STATIONS[STATIONS.length - 1];
}

function tick(dt) {
  const p = proxy.p;
  state.p = p;
  // crossings (fire in both directions)
  if (p !== lastP) {
    for (const c of crossings) {
      if (lastP < c.p && p >= c.p) { try { c.fn(1); } catch (e) { console.error(e); } }
      else if (lastP >= c.p && p < c.p) { try { c.fn(-1); } catch (e) { console.error(e); } }
    }
    const entered = p >= P.ENTERED;
    if (entered !== state.entered) { state.entered = entered; bus.emit('entered', entered); }
    const st = stationAt(p);
    if (st.id !== state.station) { const prev = state.station; state.station = st.id; bus.emit('station', st.id, prev); }
    bus.emit('p', p, p - lastP);
    lastP = p;
  }
  updateCamera(dt);
}

export const scroll = {
  tl, gsap, ScrollTrigger, railAt,
  get p() { return proxy.p; },
  get lenis() { return lenis; },

  init({ trackEl }) {
    track = trackEl;
    track.style.height = `${SCROLL_SCREENS * 100}vh`;
    loco = new LocomotiveScroll({
      lenisOptions: { lerp: 0.075, wheelMultiplier: 0.85, touchMultiplier: 1.4, smoothWheel: true },
      initCustomTicker: (render) => gsap.ticker.add(render),
      destroyCustomTicker: (render) => gsap.ticker.remove(render),
    });
    lenis = loco.lenisInstance;
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.lagSmoothing(0);
    ScrollTrigger.create({ trigger: track, start: 'top top', end: 'bottom bottom', scrub: true, animation: tl });

    // A resize changes the track's pixel length, so the same scrollY would mean a different place in the story (a
    // rotated phone used to be thrown from the PC to the couch). Hold the place instead of the pixel.
    let stableP = 0, keepP = null, keepT = 0, lastW = innerWidth, lastH = innerHeight;
    const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
    engine.onUpdate(() => { if (keepP == null) stableP = proxy.p; });
    addEventListener('resize', () => {
      const dw = Math.abs(innerWidth - lastW), dh = Math.abs(innerHeight - lastH);
      if (coarse && dw < 2 && dh < 140) return;                 // a phone's address bar sliding away: leave the scroll alone
      lastW = innerWidth; lastH = innerHeight;
      if (keepP == null) keepP = stableP;
      // Move the page first, then let ScrollTrigger re-measure: the other order shows one frame of the wrong place,
      // which is enough to fire a story beat (the PC used to boot from the couch).
      const hold = () => { const y = Math.round(keepP * (document.documentElement.scrollHeight - innerHeight)); window.scrollTo(0, y); ScrollTrigger.refresh(); lenis.scrollTo(y, { immediate: true, force: true }); };
      hold();
      clearTimeout(keepT);
      keepT = setTimeout(() => { hold(); keepP = null; }, 280);
    });

    bus.on('pointer', (x, y) => { rig.px = x; rig.py = y; });
    bus.on('lookdrag', (dx, dy) => {
      rig.holding = true; rig.dragP = proxy.p;
      rig.dragYaw = THREE.MathUtils.clamp(rig.dragYaw + dx * 0.0032, -1.35, 1.35);
      rig.dragPitch = THREE.MathUtils.clamp(rig.dragPitch + dy * 0.0026, -0.6, 0.6);
    });
    bus.on('lookdrag:end', () => { rig.holding = false; rig.dragP = proxy.p; });
    let holds = 0;
    bus.on('scroll:hold', (on) => { holds = Math.max(0, holds + (on ? 1 : -1)); if (holds) lenis.stop(); else lenis.start(); });
    // Locomotive starts Lenis itself one frame after it is built, which would undo a hold taken before that (the entry gate's).
    requestAnimationFrame(() => requestAnimationFrame(() => { if (holds) lenis.stop(); }));

    rig.lastPos.copy(railAt(0).pos);
    engine.onUpdate(tick);
    window.__setScroll = (f) => { scroll.jump(f); };
    window.__scroll = scroll;
    return this;
  },

  /**
   * Scrubbed tween on the master timeline: animates between scroll progress fromP and toP, reversible.
   *   scroll.tween(door.rotation, { y: -1.7, ease: 'power2.inOut' }, 0.08, 0.16)
   * vars are gsap vars (duration/position are filled in for you). Use `from` to make it a fromTo.
   */
  tween(target, vars, fromP, toP) {
    const { from, ...to } = vars;
    const dur = Math.max(0.0001, Math.min(1, toP) - fromP);
    const v = { ease: 'none', immediateRender: false, ...to, duration: dur };
    if (from) tl.fromTo(target, { ...from }, v, fromP); else tl.to(target, v, fromP);
    tl.progress(proxy.p); // keep state consistent if added after init
    return this;
  },

  /** Callback when scroll progress crosses p. fn(dir) with dir = 1 (scrolling down) or -1 (back up). */
  cross(p, fn) { crossings.push({ p, fn }); return this; },

  /** Smooth-scroll to a station id ('door','room','whiteboard','tv','desk','computer') or a raw progress number. */
  goTo(target, { duration = 2.4, immediate = false } = {}) {
    const p = typeof target === 'number' ? target : (STATIONS.find((s) => s.id === target)?.p ?? 0);
    const max = document.documentElement.scrollHeight - innerHeight;
    lenis.scrollTo(Math.round(p * max), { duration, immediate, force: true, easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) });
  },

  /** Instant jump (tests / deep links). */
  jump(p) {
    const max = document.documentElement.scrollHeight - innerHeight;
    lenis.scrollTo(Math.round(p * max), { immediate: true, force: true });
    ScrollTrigger.update();
  },

  lock() { bus.emit('scroll:hold', true); },
  unlock() { bus.emit('scroll:hold', false); },
  stations: STATIONS,
  rig,
};
