// Art-direction toolkit: palette, toon materials, procedural textures, mesh helpers.
// Look target: the storyboard — warm watercolor cartoon, cream walls, honey wood, dark-brown ink lines.
// Ink outlines are a post effect (core/engine.js), so models only need clean silhouettes and creases.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const PAL = {
  ink: '#3a2618',
  wall: '#f3e2bc', wallShade: '#e6cf9f', trim: '#fbf4e2', ceiling: '#f8efd9',
  floor: '#cf9556', floorDark: '#a86b34', wood: '#b9773c', woodDark: '#8a5527', woodLight: '#dba666',
  door: '#b5652f', brass: '#c9a24b', gold: '#d8b25a', navy: '#1b2a4a',
  couch: '#cdaa9f', couchShade: '#b58f85', rug: '#e3c58e', rugDark: '#c39a5c',
  paper: '#fdf9ee', sticky: '#f7dc6f', white: '#ffffff', black: '#1d1a19',
  crt: '#e8dfc8', crtShade: '#cfc4a8', plastic: '#d9d2c0', steel: '#a9adb3', steelDark: '#6f747c',
  leaf: '#6fa04a', leafDark: '#4d7a34', pot: '#3c3f47', sky: '#bfe3f5', glass: '#cfe9f3',
  red: '#d9483b', yellow: '#f2c230', blue: '#3b7de0', green: '#3fa66a', orange: '#f08a2c', skin: '#f2c9a0',
};

// --- gradient ramps (shared) -------------------------------------------------
const ramps = new Map();
export function ramp(steps = 3) {
  if (ramps.has(steps)) return ramps.get(steps);
  const levels = { 2: [170, 255], 3: [140, 200, 255], 4: [120, 170, 215, 255], 5: [105, 145, 185, 220, 255] }[steps] || [140, 200, 255];
  const data = new Uint8Array(levels.length * 4);
  levels.forEach((v, i) => { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(data, levels.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  ramps.set(steps, t);
  return t;
}

/** Cel-shaded material. opts: { map, steps=3, emissive, emissiveIntensity, transparent, opacity, side, ...MeshToonMaterial params } */
export function toon(color = '#ffffff', opts = {}) {
  const { steps = 3, ...rest } = opts;
  return new THREE.MeshToonMaterial({ color, gradientMap: ramp(steps), ...rest });
}

/** Unlit, bloom-friendly material for bulbs / LED strips / screens. intensity > 1 blooms. */
export function glow(color = '#ffffff', intensity = 1.6, opts = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), toneMapped: false, ...opts });
  m.userData.glowBase = new THREE.Color(color);
  m.userData.glowIntensity = intensity;
  return m;
}
/** Re-tint a glow() material. */
export function setGlow(mat, color, intensity = mat.userData.glowIntensity ?? 1.6) {
  mat.userData.glowBase = new THREE.Color(color);
  mat.userData.glowIntensity = intensity;
  mat.color.copy(mat.userData.glowBase).multiplyScalar(intensity);
}

/** Flat unlit material (for decals, printed art, the exterior backdrop). */
export function flat(color = '#ffffff', opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

/** Tinted glass. Always put glass meshes through noOutline(). */
export function glass(color = PAL.glass, opacity = 0.16) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

// --- layers ------------------------------------------------------------------
// Layer 0: normal objects (get ink outlines). Layer 1: no-outline objects (glass, glows, sprites, particles, backdrops).
export const LAYER_FX = 1;
/** Exclude an object (and children) from the ink-outline pass. Use for glass, sprites, particles, light glows, sky. */
export function noOutline(obj) {
  obj.traverse((o) => o.layers.set(LAYER_FX));
  return obj;
}

/** Turn shadows on for a whole subtree. */
export function shadows(obj, cast = true, receive = true) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
  return obj;
}

// --- mesh helpers ------------------------------------------------------------
/** Box mesh. `r` > 0 gives soft cartoon edges. Origin at the box centre. */
export function box(w, h, d, mat, r = 0, seg = 3) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
  return new THREE.Mesh(g, mat);
}
export function cyl(rTop, rBot, h, mat, seg = 24, open = false) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, open), mat);
}
export function sphere(r, mat, w = 24, h = 16) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);
}
export function plane(w, h, mat) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}
/** Lathe from [[radius, y], ...] profile points — great for vases, pawns, gnome bodies, knobs. */
export function lathe(profile, mat, seg = 28) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);
}
/** Place helper: mesh.position.set + optional rotation, returns mesh. */
export function at(mesh, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}
export function group(name, ...children) {
  const g = new THREE.Group();
  g.name = name;
  for (const c of children) if (c) g.add(c);
  return g;
}

// --- procedural textures -------------------------------------------------------
const texCache = new Map();
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), (s ^= s >>> 16) >>> 0) / 4294967296); }

/** Draw into a canvas and get a CanvasTexture. draw(ctx, w, h). Cached by key when given. */
export function canvasTex(w, h, draw, { key, repeat, srgb = true, aniso = 8 } = {}) {
  if (key && texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  if (key) texCache.set(key, t);
  return t;
}

function shade(hex, amt) { // amt -1..1
  const c = new THREE.Color(hex);
  if (amt >= 0) c.lerp(new THREE.Color('#ffffff'), amt); else c.lerp(new THREE.Color('#000000'), -amt);
  return '#' + c.getHexString();
}
export { shade };

/** Watercolor wash: soft blotchy variation on a base colour. Tiles. */
export function washTex(base = PAL.wall, { key, size = 512, strength = 0.06, seed = 7, repeat } = {}) {
  return canvasTex(size, size, (g, w, h) => {
    const r = rng(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h, rad = 40 + r() * 140;
      const dark = r() > 0.5;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        const a = strength * (0.4 + r() * 0.6);
        gr.addColorStop(0, dark ? `rgba(120,80,30,${a})` : `rgba(255,255,255,${a * 1.2})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    }
  }, { key: key || `wash:${base}:${size}:${strength}:${seed}`, repeat });
}

/** Cartoon wood planks with ink seams and a few grain strokes + knots. Planks run along U. */
export function woodTex({ base = PAL.floor, planks = 8, key, size = 1024, seed = 3, repeat, seams = true } = {}) {
  return canvasTex(size, size, (g, w, h) => {
    const r = rng(seed);
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      g.fillStyle = shade(base, (r() - 0.5) * 0.16);
      g.fillRect(0, i * ph, w, ph + 1);
      // grain
      g.strokeStyle = 'rgba(110,62,20,0.16)'; g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const y = i * ph + ph * (0.15 + r() * 0.7);
        g.beginPath(); g.moveTo(0, y);
        for (let x = 0; x <= w; x += w / 8) g.lineTo(x, y + (r() - 0.5) * ph * 0.12);
        g.stroke();
      }
      // knot
      if (r() > 0.55) {
        const kx = r() * w, ky = i * ph + ph / 2;
        g.strokeStyle = 'rgba(110,62,20,0.28)';
        for (let q = 1; q <= 3; q++) { g.beginPath(); g.ellipse(kx, ky, q * 7, q * 3.2, 0, 0, Math.PI * 2); g.stroke(); }
      }
      if (seams) {
        g.strokeStyle = 'rgba(70,38,14,0.55)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, i * ph); g.lineTo(w, i * ph); g.stroke();
        // butt joints (staggered)
        const off = (i % 2) * 0.5 + r() * 0.2;
        for (let j = 0; j < 2; j++) {
          const x = ((off + j * 0.5) % 1) * w;
          g.beginPath(); g.moveTo(x, i * ph); g.lineTo(x, (i + 1) * ph); g.stroke();
        }
      }
    }
  }, { key: key || `wood:${base}:${planks}:${size}:${seed}:${seams}`, repeat });
}

/** Woven fabric / upholstery. */
export function fabricTex(base = PAL.couch, { key, size = 256, repeat = [4, 4] } = {}) {
  return canvasTex(size, size, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.07)'; g.lineWidth = 2;
    for (let i = 0; i < w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
    g.strokeStyle = 'rgba(80,40,30,0.07)';
    for (let i = 0; i < h; i += 8) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { key: key || `fabric:${base}:${size}`, repeat });
}

/**
 * Text / drawing on a flat card (sticky notes, signs, labels, paper).
 * opts: { w=512, h=512, bg, color=PAL.ink, font='Patrick Hand', size=64, lines:[...] | text, align='center', pad=40, draw(ctx,w,h) }
 * Fonts available after boot: 'Patrick Hand' (hand lettering), 'VT323' (terminal), 'Archivo', 'Cormorant'.
 */
export function cardTex(opts = {}) {
  const { w = 512, h = 512, bg = PAL.paper, color = PAL.ink, font = 'Patrick Hand', size = 64, align = 'center', pad = 40, key } = opts;
  const lines = opts.lines || (opts.text ? String(opts.text).split('\n') : []);
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    if (opts.draw) opts.draw(g, w, h);
    g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = align;
    g.font = `${size}px "${font}", "Comic Sans MS", cursive`;
    const lh = size * 1.12;
    const y0 = h / 2 - ((lines.length - 1) * lh) / 2;
    const x = align === 'center' ? w / 2 : align === 'right' ? w - pad : pad;
    lines.forEach((ln, i) => g.fillText(ln, x, y0 + i * lh, w - pad * 2));
  }, { key });
}

/** Soft radial sprite texture for glows / smoke / fire puffs. */
export function puffTex(color = '#ffffff', { key, size = 128, hard = 0.0 } = {}) {
  return canvasTex(size, size, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, w * hard * 0.5, w / 2, w / 2, w / 2);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, { key: key || `puff:${color}:${size}:${hard}` });
}

export { rng };
