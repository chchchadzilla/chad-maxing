// Furniture + set dressing: couch, throw pillow, the cat, rug, coffee table (mug, book, coaster), credenza
// (doors, drawer, contents, "meh" frame, coffee maker, Tuity), cabinet (photo of Chad, trophy), wall frames,
// the plant and the bookshelf. Every position comes from core/layout.js.
//
// Public API (ctx.room.furniture):
//   group, tableTopY, credenzaTopY
//   couch.squish(i?) / couch.sit()      pillow.flip()            cat.pet()
//   mug.sip() / mug.refill()            book.open() / .close()   coaster.flip()
//   credenza.toggleDoor(i, open?) / .toggleDrawer(open?)         meh.next()
//   coffee.brew() / .pour()             tuity.hop() / .glance()
//   cabinet.toggleDoor(i, open?) / .toggleDrawer(open?)          photo.look()   trophy.celebrate()
//   stickFrame.knock()                  catFrame.meow()          plant.rustle()
//   shelf.pull(projectId)               duck.squeak()            succulent.poke()
import * as THREE from 'three';
import gsap from 'gsap';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from '../core/toon.js';

const PI = Math.PI, TAU = PI * 2;
const PAL = T.PAL;

// Local palette (stays in the storyboard's warm family).
const C = {
  couch: '#cfaa9d', couchLight: '#dbbcb0', couchShade: '#b68f84', couchDeep: '#9d776d',
  pillow: '#dba63f', pillowDeep: '#b9822a', thread: '#fbf1d6',
  catBase: '#ab875c', catDark: '#56402b', catCream: '#f1e2c8', catPink: '#de9488',
  gold: '#e9c05c', goldDeep: '#c79a38',
  charcoal: '#403d42', charcoalLight: '#5b575e', coffee: '#4b2d1b', cork: '#cba46e',
  mug: '#d9603b', cream: '#fbf3df',
  credenza: '#b9793f', credenzaTop: '#cf9655', inside: '#7d4f29',
  cabinet: '#ad6b3a', cabinetTop: '#c58a4e',
  table: '#c98d4f', tableTop: '#dba766',
  frame: '#a9683a', frameDark: '#7c4a25',
  cardboard: '#c9a06a', terracotta: '#c8693d', duck: '#f4c531', beak: '#ef8a2b',
  leaf: '#74a84e', leafDark: '#4f7e36', leafLight: '#93c064', bark: '#7b5231',
  shelf: '#b0703a', bracket: '#5a4a3c',
};

// ---------------------------------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------------------------------
const _up = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Average the normals of coincident vertices so displaced box/sphere geometry shades (and inks) as one skin. */
function smoothNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 4000)},${Math.round(p.getY(i) * 4000)},${Math.round(p.getZ(i) * 4000)}`;
    let a = map.get(k);
    if (!a) map.set(k, (a = [0, 0, 0, []]));
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); a[3].push(i);
  }
  for (const a of map.values()) {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    for (const i of a[3]) n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l);
  }
  n.needsUpdate = true;
  return geo;
}

/**
 * Upholstered cushion: a rounded box whose two big faces (+z / -z) puff out, with optional tufting dimples
 * pressed into the +z face. dimples: [[x, y], ...]. Keeps BoxGeometry's six material groups and per-face UVs.
 */
function pillowGeo(w, h, d, { r = 0.07, puff = 0.03, dimples = null, dimpleR = 0.07, dimpleDepth = 0.03, seg = [18, 14, 6] } = {}) {
  const geo = new THREE.BoxGeometry(w, h, d, seg[0], seg[1], seg[2]);
  const p = geo.attributes.position;
  r = Math.min(r, w / 2, h / 2, d / 2);
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const fx = Math.cos(clamp(x / (w / 2), -1, 1) * PI / 2), fy = Math.cos(clamp(y / (h / 2), -1, 1) * PI / 2);
    const side = z / (d / 2); // -1..1, how far toward a big face this vertex sits (before rounding)
    const cx = clamp(x, -hw, hw), cy = clamp(y, -hh, hh), cz = clamp(z, -hd, hd);
    const dx = x - cx, dy = y - cy, dz = z - cz, len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) { x = cx + (dx / len) * r; y = cy + (dy / len) * r; z = cz + (dz / len) * r; }
    z += side * puff * Math.pow(fx * fy, 0.7);
    if (dimples && side > 0) {
      for (const [px, py] of dimples) {
        const q = ((x - px) * (x - px) + (y - py) * (y - py)) / (dimpleR * dimpleR);
        z -= side * dimpleDepth * Math.exp(-q);
      }
    }
    p.setXYZ(i, x, y, z);
  }
  return smoothNormals(geo);
}

/** Points of a rounded rectangle in the XZ plane (closed loop, no duplicate end point). */
function roundRectPts(w, d, r, y = 0, arc = 5) {
  const pts = [];
  r = Math.min(r, w / 2, d / 2);
  const corners = [[w / 2 - r, d / 2 - r, 0], [-(w / 2 - r), d / 2 - r, PI / 2], [-(w / 2 - r), -(d / 2 - r), PI], [w / 2 - r, -(d / 2 - r), PI * 1.5]];
  corners.forEach(([cx, cz, a0], ci) => {
    for (let i = 0; i <= arc; i++) { const a = a0 + (i / arc) * (PI / 2); pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r)); }
    const [nx, nz, na] = corners[(ci + 1) % 4];
    const ex = cx + Math.cos(a0 + PI / 2) * r, ez = cz + Math.sin(a0 + PI / 2) * r;
    const sx = nx + Math.cos(na) * r, sz = nz + Math.sin(na) * r;
    for (const f of [0.33, 0.66]) pts.push(new THREE.Vector3(ex + (sx - ex) * f, y, ez + (sz - ez) * f));
  });
  return pts;
}

/** Piping / welt: a thin closed tube that follows a rounded rectangle (XZ plane). Gives cushions an inked seam. */
function welt(w, d, r, tubeR, mat) {
  const curve = new THREE.CatmullRomCurve3(roundRectPts(w, d, r), true, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 96, tubeR, 6, true), mat);
}

/** Flat slab with rounded plan-view corners and a soft bevel (table tops, rugs, coasters). Grain runs along `along`. */
function slab(w, d, h, r, mat, { bevel = 0.008, along = 'x', uvScale = null } = {}) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  r = Math.min(r, w / 2, d / 2);
  bevel = Math.min(bevel, h / 2 - 0.0005);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 });
  geo.rotateX(-PI / 2);
  geo.translate(0, bevel - h / 2, 0);
  // planar UVs from above so textures sit predictably on the top face
  const p = geo.attributes.position, uv = geo.attributes.uv;
  const su = uvScale ? uvScale[0] : 1, sv = uvScale ? uvScale[1] : 1;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5, v = 0.5 - p.getZ(i) / d;
    if (along === 'x') uv.setXY(i, u * su, v * sv); else uv.setXY(i, v * su, u * sv);
  }
  return new THREE.Mesh(geo, mat);
}

/** Capsule between two points (cat legs, tails, cables). */
function limb(a, b, r, mat) {
  _a.fromArray(a); _b.fromArray(b); _d.subVectors(_b, _a);
  const len = _d.length();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 12), mat);
  m.position.addVectors(_a, _b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(_up, _d.normalize());
  return m;
}

/** Tube through a list of [x,y,z] points. */
function tube(points, r, mat, seg = 24, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q)), false, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, radial, false), mat);
}

/** Sphere displaced into a lumpy leaf mass / soft blob. */
function lumpGeo(r, amp = 0.09, freq = 9, seed = 1) {
  const geo = new THREE.SphereGeometry(r, 26, 18);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r;
    const k = 1 + amp * (Math.sin(x * freq + seed) * Math.sin(y * freq * 1.13 + seed * 2.1) * Math.sin(z * freq * 0.91 + seed * 3.3)
      + 0.6 * Math.sin((x + y) * freq * 0.55 + seed * 5) * Math.sin((z - y) * freq * 0.6 + seed));
    p.setXYZ(i, x * r * k, y * r * k, z * r * k);
  }
  return smoothNormals(geo);
}

function merged(geos, mat) {
  const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
  for (const g of geos) g.dispose();
  return m;
}

/** Remap a geometry's whole UV set into a sub-rectangle of an atlas (canvas pixels, y down). */
function uvRect(geo, W, H, x0, y0, x1, y1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / W, 1 - (y1 - uv.getY(i) * (y1 - y0)) / H);
  return geo;
}
/** Point every UV at one atlas texel: the geometry takes a flat swatch colour from a shared texture. */
function uvPoint(geo, W, H, x, y) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, x / W, 1 - y / H);
  return geo;
}
/** Remap the UVs of one BoxGeometry face (material group index) with fn(u, v) -> [u, v]. */
function faceUV(geo, face, fn) {
  const uv = geo.attributes.uv, idx = geo.index, grp = geo.groups.find((q) => q.materialIndex === face), seen = new Set();
  for (let i = grp.start; i < grp.start + grp.count; i++) {
    const v = idx.getX(i);
    if (seen.has(v)) continue;
    seen.add(v);
    const r = fn(uv.getX(v), uv.getY(v));
    uv.setXY(v, r[0], r[1]);
  }
  return geo;
}

// ---------------------------------------------------------------------------------------------------------
// draw-call diet: fold every rigid cluster of static meshes into one mesh per material
// ---------------------------------------------------------------------------------------------------------
const _bm = new THREE.Matrix4(), _bi = new THREE.Matrix4(), _bn = new THREE.Matrix3(), _bv = new THREE.Vector3(), _bs = new THREE.Vector3();
function mergeParts(container, parts, vc) {
  let vCount = 0, iCount = 0;
  const preps = parts.map((p) => {
    const g = p.mesh.geometry, idx = g.index, total = idx ? idx.count : g.attributes.position.count;
    const start = p.start, end = Math.min(total, p.start + p.count);
    const remap = new Int32Array(g.attributes.position.count).fill(-1), order = [];
    for (let i = start; i < end; i++) { const v = idx ? idx.getX(i) : i; if (remap[v] < 0) { remap[v] = order.length; order.push(v); } }
    vCount += order.length; iCount += end - start;
    return { p, g, idx, start, end, remap, order };
  });
  const P = new Float32Array(vCount * 3), N = new Float32Array(vCount * 3);
  const U = vc ? null : new Float32Array(vCount * 2), K = vc ? new Float32Array(vCount * 3) : null;
  const I = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  _bi.copy(container.matrixWorld).invert();
  for (const q of preps) {
    const mesh = q.p.mesh, pos = q.g.attributes.position, nor = q.g.attributes.normal, uv = q.g.attributes.uv, col = q.p.mat.color;
    _bm.multiplyMatrices(_bi, mesh.matrixWorld); _bn.getNormalMatrix(_bm);
    const flip = _bm.determinant() < 0;
    for (let k = 0; k < q.order.length; k++) {
      const v = q.order[k], o = (vo + k) * 3;
      _bv.fromBufferAttribute(pos, v).applyMatrix4(_bm); P[o] = _bv.x; P[o + 1] = _bv.y; P[o + 2] = _bv.z;
      if (nor) { _bv.fromBufferAttribute(nor, v).applyMatrix3(_bn).normalize(); N[o] = _bv.x; N[o + 1] = _bv.y; N[o + 2] = _bv.z; }
      if (K) { K[o] = col.r; K[o + 1] = col.g; K[o + 2] = col.b; }
      else if (uv) { U[(vo + k) * 2] = uv.getX(v); U[(vo + k) * 2 + 1] = uv.getY(v); }
    }
    for (let i = q.start; i < q.end; i += 3) {
      const a = q.idx ? q.idx.getX(i) : i, b = q.idx ? q.idx.getX(i + 1) : i + 1, c = q.idx ? q.idx.getX(i + 2) : i + 2;
      I[io++] = vo + q.remap[a]; I[io++] = vo + q.remap[flip ? c : b]; I[io++] = vo + q.remap[flip ? b : c];
    }
    vo += q.order.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (U) geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (K) geo.setAttribute('color', new THREE.BufferAttribute(K, 3));
  geo.setIndex(new THREE.BufferAttribute(I, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Collapse draw calls under `root` without changing a pixel. Every Group is a rigid cluster (its meshes never move
 * relative to it); the meshes of a cluster that share a material become one mesh, and plain solid() colours of a
 * cluster share one vertex-coloured material. Groups flagged userData.fold belong to their parent's cluster.
 * Left alone: anything in `keep` or flagged userData.keep, invisible / transparent / ink-only meshes, meshes with
 * children. Runs once, before the first frame, after shadow flags are set (a merged mesh casts if any part did).
 */
function bake(root, keep) {
  root.updateMatrixWorld(true);
  const clusters = new Map(), meshParts = new Map();
  root.traverse((m) => {
    if (!m.isMesh || keep.has(m) || m.userData.keep || m.children.length || !m.visible) return;
    const multi = Array.isArray(m.material);
    if (multi && !m.geometry.groups.length) return;
    const ranges = multi ? m.geometry.groups.map((q) => ({ mat: m.material[q.materialIndex], start: q.start, count: q.count })) : [{ mat: m.material, start: 0, count: Infinity }];
    for (const r of ranges) if (!r.mat || r.mat.transparent || r.mat.colorWrite === false || !r.mat.visible) return;
    let c = m.parent;
    while (c !== root && c.userData.fold) c = c.parent;
    let buckets = clusters.get(c);
    if (!buckets) clusters.set(c, (buckets = new Map()));
    const mine = [];
    for (const r of ranges) {
      const vc = r.mat.userData.vc || null;
      const key = `${vc ? 'vc:' + vc : r.mat.uuid}|${m.layers.mask}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { vc, mat: r.mat, layers: m.layers.mask, parts: [], meshes: new Set() }));
      b.parts.push({ mesh: m, mat: r.mat, start: r.start, count: r.count });
      b.meshes.add(m);
      mine.push(b);
    }
    meshParts.set(m, mine);
  });
  // a mesh is only worth rebuilding if at least one of its materials is shared with another mesh of its cluster
  const drop = [];
  for (const [m, mine] of meshParts) {
    if (mine.some((b) => b.meshes.size > 1)) drop.push(m);
    else for (const b of mine) { b.parts = b.parts.filter((p) => p.mesh !== m); b.meshes.delete(m); }
  }
  for (const [c, buckets] of clusters) {
    for (const b of buckets.values()) {
      if (!b.parts.length) continue;
      const mesh = new THREE.Mesh(mergeParts(c, b.parts, !!b.vc), b.vc ? vcMat(b.vc) : b.mat);
      mesh.name = 'baked';
      mesh.layers.mask = b.layers;
      mesh.castShadow = b.parts.some((p) => p.mesh.castShadow);
      mesh.receiveShadow = b.parts.some((p) => p.mesh.receiveShadow);
      c.add(mesh);
    }
  }
  const live = new Set();
  for (const m of drop) m.removeFromParent();
  root.traverse((m) => { if (m.isMesh) live.add(m.geometry); });
  for (const m of drop) if (!live.has(m.geometry)) m.geometry.dispose();
  root.updateMatrixWorld(true);
  // nothing smaller than a golf ball needs to be in the shadow map
  root.traverse((m) => {
    if (!m.isMesh || !m.castShadow) return;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    if (m.geometry.boundingSphere.radius * m.getWorldScale(_bs).length() / Math.sqrt(3) < 0.024) m.castShadow = false;
  });
}

// ---------------------------------------------------------------------------------------------------------
// materials + textures
// ---------------------------------------------------------------------------------------------------------
const matCache = new Map();
function woodMat(base, { planks = 3, seed = 3, vertical = false, steps = 3, rep = [1, 1] } = {}) {
  const key = `furn-wood:${base}:${planks}:${seed}:${vertical}:${rep.join('x')}`;
  if (matCache.has(key)) return matCache.get(key);
  const tex = T.woodTex({ base, planks, seed, seams: false, size: 512, key, repeat: rep });
  if (vertical) { tex.center.set(0.5, 0.5); tex.rotation = PI / 2; }
  const m = T.toon('#ffffff', { map: tex, steps });
  matCache.set(key, m);
  return m;
}
function fabricMat(base, rep = 5) {
  const key = `furn-fab:${base}:${rep}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = T.toon('#ffffff', { map: T.fabricTex(base, { key, repeat: [rep, rep] }) });
  matCache.set(key, m);
  return m;
}
function solid(color, opts) {
  const key = `furn-solid:${color}:${opts ? JSON.stringify(opts) : ''}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = T.toon(color, opts);
  // a plain colour (nothing but a ramp and a side) can live in a shared vertex-coloured material: see bake()
  if (!opts || Object.keys(opts).every((k) => k === 'steps' || k === 'side')) m.userData.vc = `${opts?.steps || 3}:${opts?.side ?? THREE.FrontSide}`;
  matCache.set(key, m);
  return m;
}
function vcMat(sig) {
  const key = `furn-vc:${sig}`;
  if (matCache.has(key)) return matCache.get(key);
  const [steps, side] = sig.split(':').map(Number);
  const m = T.toon('#ffffff', { steps, side, vertexColors: true });
  matCache.set(key, m);
  return m;
}
const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const HAND = '"Patrick Hand", "Comic Sans MS", cursive';

/** Tall narrow label with text running top-to-bottom (book + binder spines). */
function spineTex(key, w, h, bg, text, { color, size, foot = '', bands = true } = {}) {
  return T.canvasTex(w, h, (g) => {
    const ink = color || (lum(bg) > 0.34 ? PAL.ink : C.cream);
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const sh = g.createLinearGradient(0, 0, w, 0);
    sh.addColorStop(0, 'rgba(0,0,0,0.16)'); sh.addColorStop(0.25, 'rgba(255,255,255,0.07)'); sh.addColorStop(0.8, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = sh; g.fillRect(0, 0, w, h);
    if (bands) {
      g.fillStyle = ink; g.globalAlpha = 0.75;
      for (const y of [h * 0.07, h * 0.085, h * 0.86, h * 0.875]) g.fillRect(w * 0.1, y, w * 0.8, Math.max(2, h * 0.006));
      g.globalAlpha = 1;
    }
    g.save(); g.translate(w / 2, h * 0.47); g.rotate(PI / 2);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${size || Math.round(w * 0.6)}px ${HAND}`;
    g.fillText(text, 0, 2, h * 0.7);
    g.restore();
    if (foot) { g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${Math.round(w * 0.36)}px ${HAND}`; g.fillText(foot, w / 2, h * 0.93, w * 0.86); }
  }, { key });
}

/** Wobbly hand-drawn line helper for canvas doodles. */
function scribble(g, pts, wob = 1.2, rnd = Math.random) {
  g.beginPath();
  pts.forEach(([x, y], i) => { const jx = (rnd() - 0.5) * wob, jy = (rnd() - 0.5) * wob; if (i) g.lineTo(x + jx, y + jy); else g.moveTo(x + jx, y + jy); });
  g.stroke();
}

// ---------------------------------------------------------------------------------------------------------
// motion helpers
// ---------------------------------------------------------------------------------------------------------
/** Squash from the origin and spring back. */
function squash(node, amt = 0.28, dur = 0.75) {
  gsap.killTweensOf(node.scale);
  gsap.timeline()
    .to(node.scale, { y: 1 - amt, x: 1 + amt * 0.42, z: 1 + amt * 0.42, duration: 0.09, ease: 'power2.out' })
    .to(node.scale, { y: 1, x: 1, z: 1, duration: dur, ease: 'elastic.out(1, 0.32)' });
}
/** Little jump with anticipation, stretch and a landing squash. `onLand` fires on touchdown. */
function hop(node, height = 0.1, { spin = 0, dur = 0.5, baseY = 0, onLand } = {}) {
  gsap.killTweensOf(node.scale); gsap.killTweensOf(node.position); gsap.killTweensOf(node.rotation);
  node.position.y = baseY;
  const tl = gsap.timeline();
  tl.to(node.scale, { y: 0.74, x: 1.16, z: 1.16, duration: 0.11, ease: 'power2.out' })
    .to(node.scale, { y: 1.18, x: 0.9, z: 0.9, duration: 0.1, ease: 'power1.out' })
    .to(node.position, { y: baseY + height, duration: dur * 0.5, ease: 'power2.out' }, '<')
    .to(node.position, { y: baseY, duration: dur * 0.42, ease: 'power2.in' })
    .add(() => onLand?.())
    .to(node.scale, { y: 0.72, x: 1.18, z: 1.18, duration: 0.07, ease: 'power1.out' })
    .to(node.scale, { y: 1, x: 1, z: 1, duration: 0.6, ease: 'elastic.out(1, 0.3)' });
  if (spin) tl.to(node.rotation, { y: `+=${spin}`, duration: dur * 0.95, ease: 'power1.inOut' }, 0.16);
  return tl;
}
/** Decaying wobble around one rotation axis, ending at `rest`. */
function wobble(node, axis = 'z', amt = 0.12, rest = 0, dur = 1.0) {
  gsap.killTweensOf(node.rotation);
  gsap.fromTo(node.rotation, { [axis]: rest + amt }, { [axis]: rest, duration: dur, ease: 'elastic.out(1.1, 0.22)' });
}

// ---------------------------------------------------------------------------------------------------------
// sounds (procedural, via core/audio.js building blocks)
// ---------------------------------------------------------------------------------------------------------
function defineSounds(audio) {
  const { tone, noise } = audio;
  audio.define('f.pomf', () => { noise({ dur: 0.18, vol: 0.3, filter: 'lowpass', freq: 460, q: 0.6, slide: -280 }); tone({ freq: 92, dur: 0.16, vol: 0.2, slide: -38 }); });
  audio.define('f.sip', () => { noise({ dur: 0.36, vol: 0.13, freq: 850, q: 7, slide: 1700 }); noise({ dur: 0.08, vol: 0.05, freq: 2400, q: 2, at: 0.4 }); tone({ freq: 330, dur: 0.2, vol: 0.045, slide: -140, at: 0.52, type: 'triangle' }); });
  audio.define('f.squeak', () => { tone({ freq: 880, dur: 0.09, vol: 0.14, slide: 760 }); tone({ freq: 1560, dur: 0.13, vol: 0.1, slide: -620, at: 0.09 }); });
  audio.define('f.quack', () => { tone({ freq: 520, type: 'sawtooth', dur: 0.1, vol: 0.09, slide: -150 }); tone({ freq: 610, type: 'sawtooth', dur: 0.14, vol: 0.09, slide: -260, at: 0.12 }); });
  audio.define('f.rustle', () => { for (let i = 0; i < 6; i++) noise({ dur: 0.1, vol: 0.085, filter: 'highpass', freq: 2600 + Math.random() * 2800, q: 0.7, at: i * 0.055 }); });
  audio.define('f.drip', () => tone({ freq: 560 + Math.random() * 160, dur: 0.07, vol: 0.07, slide: 420 }));
  audio.define('f.gurgle', () => { for (let i = 0; i < 4; i++) tone({ freq: 120 + Math.random() * 90, dur: 0.09, vol: 0.09, slide: 60 + Math.random() * 80, at: i * 0.1 + Math.random() * 0.03, type: 'triangle' }); noise({ dur: 0.5, vol: 0.03, filter: 'lowpass', freq: 500, q: 0.5 }); });
  audio.define('f.pour', () => { noise({ dur: 0.85, vol: 0.12, freq: 620, q: 3.2, slide: 1100 }); tone({ freq: 210, dur: 0.8, vol: 0.03, slide: 240, type: 'triangle' }); });
  audio.define('f.drawer', () => { noise({ dur: 0.3, vol: 0.17, filter: 'lowpass', freq: 520, q: 1, slide: 320 }); tone({ freq: 108, dur: 0.09, vol: 0.2, at: 0.27, slide: -30 }); });
  audio.define('f.door', () => { for (let i = 0; i < 4; i++) tone({ freq: 230 + i * 26 + Math.random() * 50, type: 'sawtooth', dur: 0.08, vol: 0.035, at: i * 0.07, slide: 26 }); noise({ dur: 0.04, vol: 0.2, freq: 1500, q: 2, at: 0.02 }); });
  audio.define('f.shut', () => { tone({ freq: 130, dur: 0.11, vol: 0.3, slide: -55 }); noise({ dur: 0.05, vol: 0.2, freq: 700, q: 1 }); });
  audio.define('f.flip', () => { noise({ dur: 0.22, vol: 0.1, filter: 'bandpass', freq: 900, q: 0.8, slide: 1400 }); });
  audio.define('f.clack', () => { noise({ dur: 0.03, vol: 0.3, freq: 2100, q: 2.4 }); tone({ freq: 420, dur: 0.05, vol: 0.12, type: 'triangle', slide: -120 }); });
  audio.define('f.twinkle', () => [1319, 1568, 2093, 2637].forEach((f, i) => tone({ freq: f, dur: 0.32, vol: 0.07, at: i * 0.07 })));
}

// ---------------------------------------------------------------------------------------------------------
// pooled sprite FX (steam, dust, z's, hearts, sparkles). Lives on the no-outline layer.
// ---------------------------------------------------------------------------------------------------------
function glyphTex(key, draw) { return T.canvasTex(96, 96, (g, w, h) => { g.clearRect(0, 0, w, h); draw(g, w, h); }, { key }); }

function makeFx(parent) {
  const tex = {
    puff: T.puffTex('#ffffff', { key: 'furn-fx-puff' }),
    z: glyphTex('furn-fx-z', (g, w, h) => {
      g.font = `bold 84px ${HAND}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = C.cream; g.strokeText('z', w / 2, h / 2 - 4);
      g.fillStyle = PAL.ink; g.fillText('z', w / 2, h / 2 - 4);
    }),
    heart: glyphTex('furn-fx-heart', (g, w, h) => {
      g.translate(w / 2, h / 2 + 4); g.beginPath(); g.moveTo(0, 28);
      g.bezierCurveTo(-46, -6, -24, -42, 0, -16); g.bezierCurveTo(24, -42, 46, -6, 0, 28); g.closePath();
      g.fillStyle = '#e4584d'; g.fill(); g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = PAL.ink; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(-14, -12, 6, 4, -0.6, 0, TAU); g.fill();
    }),
    star: glyphTex('furn-fx-star', (g, w, h) => {
      g.translate(w / 2, h / 2); g.beginPath();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU - PI / 2, r = i % 2 ? 9 : 40; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fillStyle = '#ffe9a6'; g.fill(); g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = '#d9a23a'; g.stroke();
    }),
    note: glyphTex('furn-fx-note', (g, w, h) => {
      g.fillStyle = PAL.ink; g.beginPath(); g.ellipse(34, 66, 15, 11, -0.4, 0, TAU); g.fill();
      g.fillRect(45, 18, 6, 50); g.beginPath(); g.moveTo(45, 18); g.quadraticCurveTo(74, 24, 70, 48); g.quadraticCurveTo(66, 34, 51, 32); g.closePath(); g.fill();
    }),
  };
  const N = 48, items = [];
  const grp = T.group('furniture-fx');
  for (let i = 0; i < N; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex.puff, transparent: true, opacity: 0, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.visible = false; grp.add(s);
    items.push({ s, mat, on: false, t: 0, life: 1, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: 0.2, a: 1, sway: 0, ph: 0, spin: 0, grav: 0 });
  }
  T.noOutline(grp);
  parent.add(grp);
  let cursor = 0;
  function spawn(kind, x, y, z, vx, vy, vz, life, s0, s1, a, color, sway, spin, grav) {
    let it = null;
    for (let k = 0; k < N; k++) { const c = items[(cursor + k) % N]; if (!c.on) { it = c; cursor = (cursor + k + 1) % N; break; } }
    if (!it) { it = items[cursor]; cursor = (cursor + 1) % N; }
    it.on = true; it.t = 0; it.life = life; it.vx = vx; it.vy = vy; it.vz = vz; it.s0 = s0; it.s1 = s1; it.a = a;
    it.sway = sway || 0; it.ph = Math.random() * TAU; it.spin = spin || 0; it.grav = grav || 0;
    it.mat.map = tex[kind]; it.mat.color.set(color || '#ffffff'); it.mat.rotation = 0; it.mat.opacity = 0;
    it.s.position.set(x, y, z); it.s.scale.set(s0, s0, 1); it.s.visible = true;
  }
  const R = () => Math.random() - 0.5;
  return {
    group: grp,
    steam(x, y, z, k = 1) { spawn('puff', x + R() * 0.045, y + R() * 0.02, z + R() * 0.045, R() * 0.02, 0.085 + Math.random() * 0.04, R() * 0.02, 1.7 + Math.random() * 0.6, 0.035 * k, 0.15 * k, 0.3, '#ffffff', 0.03, 0, 0); },
    wisp(x, y, z) { spawn('puff', x + R() * 0.012, y, z + R() * 0.012, 0, 0.05, 0, 1.9, 0.02, 0.07, 0.3, '#ffffff', 0.02, 0, 0); },
    dust(x, y, z, n = 5, color = '#f4e3c8') { for (let i = 0; i < n; i++) spawn('puff', x + R() * 0.25, y + Math.random() * 0.03, z + R() * 0.25, R() * 0.28, 0.07 + Math.random() * 0.08, R() * 0.28, 0.7 + Math.random() * 0.4, 0.05, 0.2, 0.42, color, 0, 0, 0); },
    glyph(kind, x, y, z, size = 0.07, life = 1.6) { spawn(kind, x, y, z, R() * 0.05, 0.11 + Math.random() * 0.04, R() * 0.05, life, size * 0.5, size, 1, '#ffffff', 0.04, R() * 0.8, 0); },
    burst(kind, x, y, z, n = 6, size = 0.06, speed = 0.45) {
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + Math.random() * 0.6; spawn(kind, x, y, z, Math.cos(a) * speed * (0.5 + Math.random() * 0.6), 0.25 + Math.random() * 0.35, Math.sin(a) * speed * (0.5 + Math.random() * 0.6), 0.75 + Math.random() * 0.35, size * 0.5, size, 1, '#ffffff', 0, R() * 5, 0.9); }
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        const it = items[i];
        if (!it.on) continue;
        it.t += dt;
        const u = it.t / it.life;
        if (u >= 1) { it.on = false; it.s.visible = false; continue; }
        const p = it.s.position;
        it.vy -= it.grav * dt;
        p.x += (it.vx + Math.sin(it.ph + it.t * 3.1) * it.sway) * dt;
        p.y += it.vy * dt;
        p.z += (it.vz + Math.cos(it.ph + it.t * 2.3) * it.sway) * dt;
        const sc = it.s0 + (it.s1 - it.s0) * Math.min(1, u * 1.6);
        it.s.scale.set(sc, sc, 1);
        it.mat.rotation += it.spin * dt;
        it.mat.opacity = it.a * Math.min(1, u * 7) * Math.min(1, (1 - u) * 2.4);
      }
    },
  };
}

function makeEnv(ctx) {
  const root = T.group('furniture');
  const touchable = new Set(); // everything handed to interact.add: bake() never folds these away
  const interact = { add: (obj, spec) => { touchable.add(obj); return ctx.interact.add(obj, spec); } };
  return {
    ctx, L: ctx.L, interact, touchable, scroll: ctx.scroll, audio: ctx.audio, bus: ctx.bus, state: ctx.state, ui: ctx.ui,
    engine: ctx.engine, byId: ctx.byId || {}, root, ticks: [], after: [], fx: makeFx(root),
    wp: new THREE.Vector3(), // scratch
  };
}
/** World position of a node (uses the env scratch vector — copy if you keep it). */
function worldOf(E, node, x = 0, y = 0, z = 0) { return node.localToWorld(E.wp.set(x, y, z)); }

// ---------------------------------------------------------------------------------------------------------
// the cat (asleep on the +z seat cushion, well clear of where the camera sits)
// ---------------------------------------------------------------------------------------------------------
/** Head: a ball with soft cheeks and a muzzle pushed out of the same skin (no pasted-on pads, so no ink seam). */
function catHeadGeo(R) {
  const geo = new THREE.SphereGeometry(R, 32, 22);
  const p = geo.attributes.position, mz = new THREE.Vector3(0, -0.3, 0.954).normalize(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).divideScalar(R);
    const cheek = Math.max(0, 1 - Math.abs(d.y + 0.3) / 0.75);
    const bump = d.z > 0 ? Math.exp(-(1 - d.dot(mz)) / 0.05) * 0.15 : 0;
    p.setXYZ(i, (d.x * (1.08 + 0.14 * cheek * cheek) + mz.x * bump) * R, (d.y * 0.9 + mz.y * bump) * R, (d.z * 0.94 + mz.z * bump) * R);
  }
  return smoothNormals(geo);
}

function buildCat(E) {
  const { interact, audio, ui, fx } = E;
  const cat = T.group('cat');
  // One 512 atlas for the whole animal: head (top half), tabby coat (bottom left), paw + flat swatches (bottom right).
  const A = 512, SW = { fur: [426, 294], dark: [484, 294], pink: [484, 362] };
  const atlas = T.canvasTex(A * 2, A * 2, (g) => {
    g.scale(2, 2);                        // drawn in 512 units, stored at 1024 so the stripes stay crisp close up
    g.fillStyle = C.catBase; g.fillRect(0, 0, A, A);
    g.lineCap = 'round'; g.lineJoin = 'round';
    // --- coat: broken, wobbly bands that ring the body; paler along the belly (u = 0.5 faces the room) ---
    g.save(); g.beginPath(); g.rect(0, 256, 256, 256); g.clip(); g.translate(0, 256);
    {
      const r = T.rng(11), w = 256, h = 256;
      const belly = g.createLinearGradient(0, 0, w, 0);
      belly.addColorStop(0.34, 'rgba(255,236,200,0)'); belly.addColorStop(0.6, 'rgba(255,236,200,0.4)'); belly.addColorStop(0.86, 'rgba(255,236,200,0)');
      g.fillStyle = belly; g.fillRect(0, 0, w, h);
      g.strokeStyle = C.catDark;
      for (let i = 0; i < 12; i++) {
        const y = (i + 0.5) * (h / 12) + (r() - 0.5) * 5;
        g.lineWidth = 6 + r() * 6;
        let x = -12 + r() * 20;
        while (x < w + 12) {
          const len = 50 + r() * 90;
          g.beginPath(); g.moveTo(x, y + (r() - 0.5) * 6);
          for (let k = 1; k <= 4; k++) g.lineTo(x + (len * k) / 4, y + (r() - 0.5) * 8);
          g.stroke();
          x += len + 10 + r() * 22;
        }
      }
    }
    g.restore();
    // --- head: face centre at u = 0.25 (the sphere's +z) ---
    g.save(); g.beginPath(); g.rect(0, 0, A, 256); g.clip();
    {
      const r = T.rng(5), cx = 128, cy = 128;
      g.strokeStyle = C.catDark;
      for (let i = 0; i < 15; i++) {      // stripes running back over the skull
        const x = (i / 15) * A + r() * 12;
        if (Math.abs(x - cx) < 86) continue;
        g.lineWidth = 6 + r() * 5;
        g.beginPath(); g.moveTo(x, 8); g.quadraticCurveTo(x + (r() - 0.5) * 16, 50, x + (r() - 0.5) * 12, 96 + r() * 22); g.stroke();
      }
      const wash = g.createRadialGradient(cx, cy + 4, 12, cx, cy + 4, 100); // paler mask round the eyes and cheeks
      wash.addColorStop(0, 'rgba(250,232,200,0.42)'); wash.addColorStop(1, 'rgba(250,232,200,0)');
      g.fillStyle = wash; g.fillRect(cx - 104, cy - 100, 208, 208);
      const soft = (x, y, rx, ry, a) => { g.fillStyle = `rgba(250,240,222,${a})`; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
      soft(cx, cy + 32, 48, 33, 0.5); soft(cx, cy + 70, 34, 34, 0.5);       // white muzzle and chin, feathered
      soft(cx, cy + 32, 41, 27, 1); soft(cx, cy + 70, 27, 30, 1);
      g.strokeStyle = C.catDark; g.lineWidth = 5.5;                          // the tabby "M"
      for (const dx of [-23, -8, 8, 23]) { g.beginPath(); g.moveTo(cx + dx, cy - 88); g.lineTo(cx + dx * 0.62, cy - 52); g.stroke(); }
      for (const s of [-1, 1]) {
        g.lineWidth = 6.5;                                                    // closed, content eyes
        g.beginPath(); g.ellipse(cx + s * 41, cy - 25, 17, 13, s * 0.14, 0.1 * PI, 0.9 * PI); g.stroke();
        g.lineWidth = 3.4;                                                    // mascara lines sweeping back over the cheek
        g.beginPath(); g.moveTo(cx + s * 61, cy - 20); g.quadraticCurveTo(cx + s * 78, cy - 30, cx + s * 96, cy - 30); g.stroke();
        g.beginPath(); g.moveTo(cx + s * 60, cy + 2); g.quadraticCurveTo(cx + s * 80, cy + 2, cx + s * 98, cy - 6); g.stroke();
      }
      g.strokeStyle = 'rgba(86,64,43,0.9)'; g.lineWidth = 3;                  // a small, pleased mouth under the nose
      g.beginPath(); g.moveTo(cx, cy + 20); g.lineTo(cx, cy + 30); g.stroke();
      for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 9, cy + 30, 9, 0.02 * PI, 0.98 * PI); g.stroke(); }
      g.fillStyle = 'rgba(86,64,43,0.55)';                                    // whisker freckles
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(cx + s * (19 + k * 7), cy + 27 + (k % 2) * 7, 1.7, 0, TAU); g.fill(); }
      g.lineWidth = 1.7; g.strokeStyle = 'rgba(255,250,236,0.95)';            // whiskers, pale over the fur
      for (const s of [-1, 1]) for (const dy of [-8, 2, 12]) {
        g.beginPath(); g.moveTo(cx + s * 38, cy + 33 + dy * 0.4); g.quadraticCurveTo(cx + s * 56, cy + 31 + dy * 0.9, cx + s * 74, cy + 36 + dy * 1.5); g.stroke();
      }
    }
    g.restore();
    // --- paw: cream mitten with three toe lines (facing the sphere's +z) ---
    g.fillStyle = '#ecd9b6'; g.fillRect(262, 262, 132, 132);
    g.strokeStyle = 'rgba(86,64,43,0.75)'; g.lineWidth = 3.5;
    for (const u of [0.19, 0.25, 0.31]) { g.beginPath(); g.moveTo(270 + u * 116, 270 + 0.42 * 116); g.lineTo(270 + u * 116, 270 + 0.7 * 116); g.stroke(); }
    // --- flat swatches ---
    for (const [col, x, y] of [[C.catBase, 398, 266], [C.catDark, 456, 266], [C.catPink, 456, 334]]) { g.fillStyle = col; g.fillRect(x, y, 56, 56); }
  }, { key: 'furn-cat-atlas' });
  const fur = T.toon('#ffffff', { map: atlas });
  const coat = (geo) => uvRect(geo, A, A, 5, 262, 251, 507);
  const flat = (geo, k) => uvPoint(geo, A, A, SW[k][0], SW[k][1]);
  /** Leg: rings from a quiet strip of the coat (mirrored round the leg so there is no seam). */
  const leg = (a, b, r) => {
    const m = limb(a, b, r, fur), uv = m.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (10 + (1 - Math.abs(2 * uv.getX(i) - 1)) * 58) / A, 1 - (300 + (1 - uv.getY(i)) * 85) / A);
    return m;
  };
  const pawGeo = uvRect(new THREE.SphereGeometry(1, 14, 10), A, A, 270, 270, 386, 386);
  const paw = (x, y, z, r = 0.031) => { const m = new THREE.Mesh(pawGeo, fur); m.scale.set(r * 1.05, r * 0.82, r * 1.2); m.position.set(x, y, z); return m; };

  // body: one skin from chest to rump (a lathe laid along x, flattened because the cat is on its side)
  const spine = new THREE.CatmullRomCurve3([[0.002, -0.262], [0.04, -0.256], [0.062, -0.228], [0.08, -0.175], [0.09, -0.11], [0.086, -0.03], [0.088, 0.04], [0.098, 0.12], [0.1, 0.185], [0.084, 0.232], [0.05, 0.258], [0.002, 0.265]].map(([r, x]) => new THREE.Vector3(r, x, 0)), false, 'centripetal');
  const bodyGeo = new THREE.LatheGeometry(spine.getPoints(22).map((q) => new THREE.Vector2(Math.max(0.001, q.x), q.y)), 28, PI);
  bodyGeo.rotateZ(-PI / 2);
  for (let i = 0, bp = bodyGeo.attributes.position; i < bp.count; i++) {   // heavy on the cushion, belly side gently hollow
    const x = bp.getX(i), y = bp.getY(i), t = x / 0.26;
    bp.setXYZ(i, x, y < 0 ? y * 0.72 : y * 0.84, bp.getZ(i) * (1 + 1.3 * Math.max(0, -y)) + 0.02 * t * t);
  }
  smoothNormals(bodyGeo);
  const breath = T.group('cat-breath');
  breath.add(T.at(new THREE.Mesh(coat(bodyGeo), fur), 0, 0.074, 0.006));
  cat.add(breath);

  // legs: belly faces the room, paws toward the front edge of the cushion
  cat.add(leg([-0.105, 0.03, 0.07], [-0.15, 0.027, 0.2], 0.023), paw(-0.155, 0.027, 0.218, 0.028));
  cat.add(leg([0.14, 0.034, 0.07], [0.09, 0.03, 0.2], 0.028), paw(0.086, 0.03, 0.218));
  cat.add(leg([0.17, 0.097, 0.055], [0.2, 0.052, 0.19], 0.028), paw(0.203, 0.048, 0.208));
  const haunchGeo = new THREE.SphereGeometry(1, 18, 12); haunchGeo.rotateZ(PI / 2); // pole along x: its stripes run with the body's
  const haunch = new THREE.Mesh(uvRect(haunchGeo, A, A, 5, 262, 251, 392), fur); // rounds off the hip over the back legs
  haunch.scale.set(0.085, 0.07, 0.06); haunch.position.set(0.15, 0.1, 0.06);
  cat.add(haunch);
  const reach = T.group('cat-reach'); // the top front leg: this is the one that stretches
  reach.position.set(-0.14, 0.088, 0.055);
  reach.add(leg([0, 0, 0], [-0.05, -0.03, 0.2], 0.024), paw(-0.054, -0.036, 0.222, 0.032));
  cat.add(reach);

  // head: rolled onto its side, face turned up toward the room
  const head = T.group('cat-head');
  head.position.set(-0.243, 0.082, 0.03);
  head.rotation.set(-0.6, 0, 1.0);
  const HR = 0.068;
  head.add(new THREE.Mesh(uvRect(catHeadGeo(HR), A, A, 0, 0, A, 253), fur));
  const nose = new THREE.Mesh(flat(new THREE.SphereGeometry(1, 12, 8), 'pink'), fur);
  nose.scale.set(0.0092, 0.0066, 0.006); nose.position.set(0, -0.0075, 0.0705);
  head.add(nose);
  const ears = [];
  const earOut = flat(new THREE.ConeGeometry(0.035, 0.072, 14), 'fur'); earOut.translate(0, 0.036, 0); earOut.scale(1, 1, 0.62);
  const earIn = flat(new THREE.ConeGeometry(0.024, 0.052, 12), 'pink'); earIn.translate(0, 0.03, 0); earIn.scale(1, 1, 0.62); earIn.translate(0, 0, 0.007);
  const earGeo = mergeGeometries([earOut, earIn], false);
  earOut.dispose(); earIn.dispose();
  for (const s of [-1, 1]) {
    const ear = T.group('ear');
    ear.position.set(s * 0.045, 0.04, -0.004); ear.rotation.z = -s * 0.46;
    ear.add(new THREE.Mesh(earGeo, fur));
    head.add(ear); ears.push(ear);
  }
  cat.add(head);

  // ringed tail: a chain of joints so it can curl and flick
  const tail = [];
  let parent = T.group('cat-tail');
  parent.position.set(0.238, 0.05, -0.006); parent.rotation.set(0, -0.25, -0.2);
  cat.add(parent);
  const SEG = 0.056;
  for (let i = 0; i < 7; i++) {
    const j = T.group('tail-joint');
    if (i) { j.position.x = SEG; j.userData.rest = -(0.2 + i * 0.09); j.rotation.y = j.userData.rest; }
    const geo = flat(new THREE.CapsuleGeometry(0.0215 - i * 0.0014, SEG, 4, 10), i % 2 ? 'fur' : 'dark'); geo.rotateZ(-PI / 2); geo.translate(SEG / 2, 0, 0);
    const seg = new THREE.Mesh(geo, fur);
    if (i > 3) seg.userData.noCast = true;
    j.add(seg);
    parent.add(j); tail.push(j); parent = j;
  }
  tail[1].rotation.z = 0.2; // settle back onto the cushion after the drop from the haunch

  // idle: breathing, ear twitches, a slow tail tip, z's
  const flick = { v: 0 };
  const st = { pets: 0, awake: 0 };
  const zPos = new THREE.Vector3(), heartPos = new THREE.Vector3();
  E.after.push(() => { zPos.copy(worldOf(E, head, -0.02, 0.1, 0.02)); heartPos.copy(worldOf(E, breath, 0, 0.2, 0.05)); });
  let twitchAt = 2.5, twitchEar = 0, twitchT = -1, zAt = 1.2;
  E.ticks.push((dt, t) => {
    const b = Math.sin(t * 1.55);
    breath.scale.set(1, 1 + b * 0.04, 1 + b * 0.028);
    head.position.y = 0.082 + b * 0.0016;
    twitchAt -= dt;
    if (twitchAt <= 0) { twitchAt = 3 + Math.random() * 6; twitchEar = Math.random() < 0.5 ? 0 : 1; twitchT = 0; }
    if (twitchT >= 0) {
      twitchT += dt;
      const u = twitchT / 0.34, e = ears[twitchEar];
      if (u >= 1) { twitchT = -1; e.rotation.x = 0; } else e.rotation.x = Math.sin(u * PI * 3) * 0.4 * (1 - u);
    }
    for (let i = 3; i < 7; i++) tail[i].rotation.y = tail[i].userData.rest + Math.sin(t * 0.85 + i * 0.7) * 0.035 * (i - 2) + Math.sin(t * 15 + i * 1.1) * 0.42 * flick.v;
    tail[1].rotation.z = 0.2 + flick.v * 0.25 * Math.abs(Math.sin(t * 7.5));
    if (st.awake > 0) st.awake -= dt;
    zAt -= dt;
    if (zAt <= 0) { zAt = 2.1 + Math.random() * 0.9; if (st.awake <= 0) fx.glyph('z', zPos.x, zPos.y, zPos.z, 0.062, 2.3); }
  });

  const LINES = { 1: 'Purring. Do not stop.', 3: 'Three pets. You are staff now.', 6: 'The cat has approved your pull request.', 10: 'Ten pets. Best use of this website so far.' };
  function pet() {
    st.pets++; st.awake = 3.2;
    audio.sfx('purr');
    for (const o of [cat.scale, reach.position, head.rotation]) gsap.killTweensOf(o);
    gsap.timeline()                                            // a long, slow, deeply satisfied stretch
      .to(cat.scale, { x: 1.14, y: 0.92, z: 0.97, duration: 0.95, ease: 'sine.inOut' }, 0)
      .to(reach.position, { z: 0.105, x: -0.162, duration: 0.95, ease: 'sine.inOut' }, 0)
      .to(head.rotation, { x: -0.9, z: 1.2, duration: 0.95, ease: 'sine.inOut' }, 0)
      .to(cat.scale, { x: 1, y: 1, z: 1, duration: 1.2, ease: 'elastic.out(1, 0.5)' }, 1.3)
      .to(reach.position, { z: 0.055, x: -0.14, duration: 0.9, ease: 'power2.inOut' }, 1.3)
      .to(head.rotation, { x: -0.6, z: 1.0, duration: 0.9, ease: 'power2.inOut' }, 1.3);
    gsap.fromTo(flick, { v: 1 }, { v: 0, duration: 2.0, ease: 'power2.out', overwrite: true });
    twitchT = 0; twitchEar = st.pets % 2;
    for (let i = 0; i < 3; i++) gsap.delayedCall(0.15 + i * 0.32, () => fx.glyph('heart', heartPos.x + (Math.random() - 0.5) * 0.2, heartPos.y, heartPos.z + (Math.random() - 0.5) * 0.2, 0.075, 1.5));
    if (LINES[st.pets]) ui.toast(LINES[st.pets]);
    return st.pets;
  }
  interact.add(cat, { id: 'cat', label: 'The cat', hint: 'Pet. Gently.', onClick: pet });
  return { group: cat, pet, state: st };
}

// ---------------------------------------------------------------------------------------------------------
// couch + throw pillow
// ---------------------------------------------------------------------------------------------------------
function buildCouch(E) {
  const { L, interact, scroll, audio, fx } = E;
  const g = T.group('couch');
  g.position.set(L.COUCH.x, 0, L.COUCH.z);
  g.rotation.y = PI / 2; // local +z (the front) -> world +x; local +x -> world -z
  const fab = fabricMat(C.couch, 5), fabL = fabricMat(C.couchLight, 5), fabS = fabricMat(C.couchShade, 4), deep = solid(C.couchDeep);
  const pipeM = solid(C.couchShade); // piping is 7 mm thick: a flat colour reads the same as the weave and shares a draw with the buttons
  const footM = woodMat(PAL.woodDark, { planks: 2, seed: 9 });
  const LEN = L.COUCH.len, DEP = L.COUCH.depth;
  const armW = 0.3, armX = LEN / 2 - armW / 2 - 0.015, innerW = (armX - armW / 2) * 2;

  // plinth + bun feet
  g.add(T.at(T.box(LEN - 0.1, 0.05, DEP - 0.09, footM, 0.015), 0, 0.085, 0));
  const footProfile = [[0, 0], [0.036, 0], [0.05, 0.02], [0.058, 0.05], [0.05, 0.075], [0, 0.075]];
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) { if (!sx && sz < 0) continue; g.add(T.at(T.lathe(footProfile, footM, 16), sx * (LEN / 2 - 0.13), 0, sz * (DEP / 2 - 0.12))); }

  // base rail + back frame
  g.add(T.at(T.box(innerW + 0.06, 0.2, DEP - 0.05, fab, 0.04), 0, 0.19, 0));
  g.add(T.at(T.box(innerW + 0.02, 0.02, 0.026, fabS, 0.009), 0, 0.286, DEP / 2 - 0.024));
  g.add(T.at(T.box(innerW + 0.06, 0.68, 0.17, fab, 0.07), 0, 0.6, -DEP / 2 + 0.095));

  // rolled arms with a piped, buttoned front
  for (const sx of [-1, 1]) {
    const arm = T.group('couch-arm');
    arm.userData.fold = true;
    arm.add(T.at(T.box(armW, 0.5, DEP - 0.03, fab, 0.09), 0, 0.33, 0));
    const roll = T.cyl(0.162, 0.162, DEP - 0.04, fabL, 30); roll.rotation.x = PI / 2; roll.position.set(0, 0.62, 0);
    const pipe = new THREE.Mesh(new THREE.TorusGeometry(0.146, 0.011, 8, 40), fabS); pipe.position.set(0, 0.62, DEP / 2 - 0.021);
    const scroll1 = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.007, 6, 28), fabS); scroll1.position.set(0, 0.62, DEP / 2 - 0.02);
    const btn = T.sphere(0.027, deep, 14, 10); btn.scale.z = 0.5; btn.position.set(0, 0.62, DEP / 2 - 0.019);
    arm.add(roll, pipe, scroll1, btn);
    arm.position.x = sx * armX;
    g.add(arm);
  }

  // seat cushions (squishable; group origin is the cushion's underside)
  const SW = innerW / 2 - 0.008;
  const seatGeo = pillowGeo(SW, 0.68, 0.17, { r: 0.07, puff: 0.03, seg: [18, 16, 6] });
  seatGeo.rotateX(-PI / 2);
  const seats = T.group('couch-seats'), seatNodes = [];
  for (const sx of [-1, 1]) {
    const node = T.group('couch-seat');
    node.position.set(sx * (SW / 2 + 0.004), 0.275, 0.115);
    node.add(T.at(new THREE.Mesh(seatGeo, fabL), 0, 0.115, 0), T.at(welt(SW, 0.68, 0.07, 0.0075, pipeM), 0, 0.115, 0));
    seats.add(node); seatNodes.push(node);
  }
  g.add(seats);

  // tufted back cushions
  const BW = SW, BH = 0.5, BD = 0.15, PUFF = 0.04, DEPTH = 0.022;
  const dimples = [[-0.2, 0.1], [0.2, 0.115], [-0.19, -0.11], [0.21, -0.1]];
  const backGeo = pillowGeo(BW, BH, BD, { r: 0.075, puff: PUFF, dimples, dimpleR: 0.05, dimpleDepth: DEPTH, seg: [32, 22, 6] });
  // One texture for the whole cushion: the tufted front (top 512 rows) and a strip of plain weave (bottom 192 rows)
  // that the top, bottom and side faces sample at the same thread pitch. One material, one draw.
  const TW = 1024, TH = 704, ART = 512;
  const tuftTex = T.canvasTex(TW, TH, (c, w, h) => {
    const r = T.rng(17);
    c.fillStyle = C.couch; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.07)'; c.lineWidth = 2;
    for (let x = 0; x < w; x += 6.4) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    c.strokeStyle = 'rgba(80,40,30,0.07)';
    for (let y = 0; y < h; y += 6.4) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    c.lineCap = 'round';
    for (const [dx, dy] of dimples) {
      const px = (dx / BW + 0.5) * w, py = (0.5 - dy / BH) * ART, sx = w / BW, sy = ART / BH; // px per metre
      const sh = c.createRadialGradient(px, py, 4, px, py, 0.06 * sx);
      sh.addColorStop(0, 'rgba(120,70,60,0.34)'); sh.addColorStop(1, 'rgba(120,70,60,0)');
      c.fillStyle = sh; c.fillRect(px - 0.07 * sx, py - 0.07 * sy, 0.14 * sx, 0.14 * sy);
      c.strokeStyle = 'rgba(110,66,58,0.62)';
      const n = 5, a0 = r() * TAU;
      for (let k = 0; k < n; k++) {      // short curved folds radiating from the button
        const a = a0 + (k / n) * TAU + (r() - 0.5) * 0.5, len = 0.036 + r() * 0.034, bend = (r() - 0.5) * 0.7;
        const x0 = px + Math.cos(a) * 0.03 * sx, y0 = py + Math.sin(a) * 0.03 * sy;
        const x1 = px + Math.cos(a + bend) * (0.03 + len) * sx, y1 = py + Math.sin(a + bend) * (0.03 + len) * sy;
        const mx = px + Math.cos(a + bend * 0.2) * (0.03 + len * 0.55) * sx, my = py + Math.sin(a + bend * 0.2) * (0.03 + len * 0.55) * sy;
        c.lineWidth = 3.2 + r() * 1.6;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1); c.stroke();
      }
    }
  }, { key: 'furn-couch-tuft' });
  const tuftM = T.toon('#ffffff', { map: tuftTex });
  const v0 = 1 - ART / TH, strip = (TH - ART - 6) / TH, pxm = TW / BW; // v where the art starts; usable strip height (v); px per metre
  faceUV(backGeo, 4, (u, v) => [u, v0 + v * (1 - v0)]);
  for (const f of [2, 3, 5]) faceUV(backGeo, f, (u, v) => [u, 0.004 + v * strip]);
  for (const f of [0, 1]) faceUV(backGeo, f, (u, v) => [0.2 + v * (BH * pxm / TW), 0.004 + u * strip]);
  backGeo.clearGroups();
  const backs = T.group('couch-backs'), backNodes = [];
  for (const sx of [-1, 1]) {
    const node = T.group('couch-back');
    node.position.set(sx * (SW / 2 + 0.004), 0.46, -0.205);
    node.rotation.x = -0.2;
    node.add(T.at(new THREE.Mesh(backGeo, tuftM), 0, BH / 2, 0));
    const w2 = welt(BW, BH, 0.075, 0.007, pipeM); w2.rotation.x = PI / 2; w2.position.y = BH / 2;
    node.add(w2);
    for (const [dx, dy] of dimples) {
      const fx2 = Math.cos((dx / (BW / 2)) * PI / 2), fy2 = Math.cos((dy / (BH / 2)) * PI / 2);
      const b = T.sphere(0.022, deep, 12, 8); b.scale.z = 0.5;
      b.position.set(dx, BH / 2 + dy, BD / 2 + PUFF * Math.pow(fx2 * fy2, 0.7) - DEPTH + 0.004);
      node.add(b);
    }
    backs.add(node); backNodes.push(node);
  }
  g.add(backs);

  const indexOf = (nodes, e) => { for (let o = e?.hit?.object; o; o = o.parent) { const i = nodes.indexOf(o); if (i >= 0) return i; } return -1; };
  function poof(node) { const p = worldOf(E, node, 0, 0.2, 0.2); fx.dust(p.x, p.y, p.z, 4, '#f6e4d6'); }
  function squish(i = -1, amt = 0.27) {
    audio.sfx('f.pomf');
    seatNodes.forEach((n, k) => { if (i < 0 || i === k) { squash(n, amt); poof(n); } });
  }
  function squishBack(i = -1) {
    audio.sfx('f.pomf');
    backNodes.forEach((n, k) => { if (i < 0 || i === k) squash(n, 0.14, 0.9); });
  }
  interact.add(seats, { id: 'couch', label: 'Couch', hint: 'Sit down and watch', onClick: (e) => { squish(indexOf(seatNodes, e)); scroll.goTo('tv'); } });
  interact.add(backs, { id: 'couch-back', label: 'Back cushion', hint: 'Give it a poke', onClick: (e) => squishBack(indexOf(backNodes, e)) });
  // story beat: the couch takes your weight as the camera sits
  scroll.cross(0.512, (dir) => { if (dir > 0) squish(-1, 0.2); });

  // --- throw pillow ---
  const pil = T.group('throw-pillow');
  pil.rotation.order = 'YXZ';
  pil.position.set(0.6, 0.487, -0.03); pil.rotation.set(-0.3, -0.5, 0.09);
  // one strip atlas: [ stitched face | lettered face | plain | piping ] so the pillow and its welt are a single draw
  const pilTex = T.canvasTex(1024, 256, (c) => {
    const w = 256, h = 256, r = T.rng(21);
    c.fillStyle = C.pillow; c.fillRect(0, 0, 768, h);
    c.fillStyle = C.pillowDeep; c.fillRect(768, 0, 256, h);
    c.save(); c.beginPath(); c.rect(0, 0, w, h); c.clip();
    c.strokeStyle = C.thread; c.lineWidth = 4; c.setLineDash([11, 9]); c.lineCap = 'round';
    for (let i = -4; i <= 8; i++) { scribble(c, [[i * 44, 0], [i * 44 + h, h]], 2, r); scribble(c, [[i * 44, h], [i * 44 + h, 0]], 2, r); }
    c.setLineDash([]); c.strokeStyle = C.pillowDeep; c.lineWidth = 7; c.strokeRect(14, 14, w - 28, h - 28);
    c.restore();
    c.save(); c.translate(256, 0);
    c.strokeStyle = C.thread; c.lineWidth = 4; c.setLineDash([10, 8]); c.lineCap = 'round'; c.strokeRect(22, 22, w - 44, h - 44); c.setLineDash([]);
    c.fillStyle = C.thread; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `46px ${HAND}`;
    ['it works', 'on my', 'machine'].forEach((ln, i) => c.fillText(ln, w / 2, h / 2 + (i - 1) * 50));
    c.restore();
  }, { key: 'furn-pillow' });
  const pilM = T.toon('#ffffff', { map: pilTex });
  const pilGeo = pillowGeo(0.4, 0.4, 0.06, { r: 0.03, puff: 0.062, seg: [16, 16, 4] });
  faceUV(pilGeo, 4, (u, v) => [u * 0.25, v]);
  faceUV(pilGeo, 5, (u, v) => [0.25 + u * 0.25, v]);
  for (const f of [0, 1, 2, 3]) faceUV(pilGeo, f, (u, v) => [0.6 + u * 0.05, 0.3 + v * 0.4]);
  pilGeo.clearGroups();
  const flipNode = T.group('pillow-flip');
  flipNode.add(T.at(new THREE.Mesh(pilGeo, pilM), 0, 0.2, 0));
  const pw = welt(0.4, 0.4, 0.03, 0.0065, pilM); pw.rotation.x = PI / 2; pw.position.y = 0.2;
  uvPoint(pw.geometry, 1024, 256, 896, 128);
  flipNode.add(pw);
  pil.add(flipNode);
  g.add(pil);
  const ps = { side: 0, busy: false, flips: 0 };
  function flip() {
    if (ps.busy) return false;
    ps.busy = true; ps.side ^= 1; ps.flips++;
    audio.sfx('f.flip');
    hop(flipNode, 0.26, { spin: PI, dur: 0.56, onLand: () => { audio.sfx('f.pomf'); const p = worldOf(E, pil, 0, 0, 0.1); fx.dust(p.x, p.y, p.z, 3, '#f6e4d6'); } })
      .add(() => { flipNode.rotation.y = ps.side ? PI : 0; ps.busy = false; });
    return true;
  }
  interact.add(pil, { id: 'throw-pillow', label: 'Throw pillow', hint: () => (ps.side ? 'Flip it back' : 'Flip it over'), onClick: flip });

  // --- the cat rides the +z cushion so it sinks with it ---
  const cat = buildCat(E);
  cat.group.position.set(-0.035, 0.212, 0.01);
  cat.group.rotation.y = 0.13;
  seatNodes[0].add(cat.group);

  E.root.add(g);
  return { couch: { group: g, squish, squishBack, sit: () => squish(-1, 0.2) }, pillow: { group: pil, flip, state: ps }, cat };
}

// ---------------------------------------------------------------------------------------------------------
// rug
// ---------------------------------------------------------------------------------------------------------
function buildRug(E) {
  const { L } = E;
  const R = L.RUG, g = T.group('rug');
  g.position.set(R.x, 0, R.z);
  g.rotation.y = 0.012; // nobody lays a rug perfectly square
  const tex = T.canvasTex(1024, 768, (c, w, h) => {
    const r = T.rng(42);
    c.fillStyle = PAL.rug; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {           // watercolour blotches
      const x = r() * w, y = r() * h, rad = 50 + r() * 150;
      const gr = c.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, r() > 0.5 ? 'rgba(150,100,40,0.06)' : 'rgba(255,250,225,0.09)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
    }
    const band = (inset, wdt, fill) => { c.fillStyle = fill; c.fillRect(inset, inset, w - inset * 2, wdt); c.fillRect(inset, h - inset - wdt, w - inset * 2, wdt); c.fillRect(inset, inset, wdt, h - inset * 2); c.fillRect(w - inset - wdt, inset, wdt, h - inset * 2); };
    band(52, 74, 'rgba(190,146,84,0.62)');   // darker border band
    band(150, 10, 'rgba(190,146,84,0.5)');
    c.strokeStyle = 'rgba(96,60,28,0.6)'; c.lineWidth = 4; c.lineJoin = 'round';
    for (const inset of [52, 126]) scribble(c, [[inset, inset], [w - inset, inset], [w - inset, h - inset], [inset, h - inset], [inset, inset]], 3, r);
    c.strokeStyle = 'rgba(96,60,28,0.32)'; c.lineWidth = 3;
    scribble(c, [[160, 160], [w - 160, 160], [w - 160, h - 160], [160, h - 160], [160, 160]], 3, r);
    // little diamonds marching round the border band
    c.fillStyle = 'rgba(250,236,200,0.75)';
    const dia = (x, y, s) => { c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s, y); c.lineTo(x, y + s); c.lineTo(x - s, y); c.closePath(); c.fill(); };
    for (let x = 110; x <= w - 110; x += 57.4) { dia(x, 89, 11); dia(x, h - 89, 11); }
    for (let y = 146; y <= h - 146; y += 56.6) { dia(89, y, 11); dia(w - 89, y, 11); }
    // field: the storyboard's loose dashes + a faint centre medallion
    c.strokeStyle = 'rgba(120,80,36,0.34)'; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = 0; i < 46; i++) { const x = 200 + r() * (w - 400), y = 200 + r() * (h - 400), a = (r() - 0.5) * 0.5, l = 8 + r() * 12; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
    c.strokeStyle = 'rgba(170,120,60,0.35)'; c.lineWidth = 5;
    c.beginPath(); c.ellipse(w / 2, h / 2, 190, 120, 0, 0, TAU); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.ellipse(w / 2, h / 2, 160, 96, 0, 0, TAU); c.stroke();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; dia(w / 2 + Math.cos(a) * 175, h / 2 + Math.sin(a) * 108, 7); }
  }, { key: 'furn-rug' });
  const rug = slab(R.w, R.d, 0.018, 0.035, T.toon('#ffffff', { map: tex }), { bevel: 0.006 });
  rug.position.y = 0.009;
  g.add(rug);
  // fringe on the two short ends
  const geos = [], r = T.rng(8);
  for (const sx of [-1, 1]) {
    for (let z = -R.d / 2 + 0.075; z <= R.d / 2 - 0.07; z += 0.1023) {
      if (sx < 0 && Math.abs(R.z + z - L.COUCH.z) > L.COUCH.len / 2 - 0.24) continue; // that end is under the couch: no strays poking out beside its feet
      const yaw = (sx < 0 ? PI : 0) + (r() - 0.5) * 0.55, len = 0.1 + r() * 0.03, jz = (r() - 0.5) * 0.016;
      const tuft = new THREE.ConeGeometry(0.036, len, 8, 1, false);      // tip at the knot, flaring outward
      tuft.translate(0, -len / 2, 0); tuft.rotateZ(PI / 2); tuft.scale(1, 0.4, 1);
      tuft.rotateY(yaw); tuft.translate(sx * (R.w / 2 + 0.012), 0.013, z + jz);
      const knot = new THREE.SphereGeometry(0.0175, 10, 8);
      knot.scale(1, 0.8, 1); knot.translate(sx * (R.w / 2 + 0.014), 0.015, z + jz);
      const neck = new THREE.CylinderGeometry(0.008, 0.008, 0.03, 6);      // the cord from the rug edge to the knot
      neck.rotateZ(PI / 2); neck.translate(sx * (R.w / 2 + 0.001), 0.012, z + jz);
      geos.push(tuft, knot, neck);
    }
  }
  const fringe = merged(geos, solid('#f0deb4', { side: THREE.DoubleSide }));
  g.add(fringe);
  E.root.add(g);
  return { group: g };
}

// ---------------------------------------------------------------------------------------------------------
// coffee table + mug, coaster, the Swarm-Boss book
// ---------------------------------------------------------------------------------------------------------
function buildCoffeeTable(E) {
  const { L, interact, audio, ui, fx, bus } = E;
  const CT = L.COFFEE_TABLE, g = T.group('coffee-table');
  g.position.set(CT.x, 0, CT.z);
  g.rotation.y = -0.02;
  const topM = woodMat(C.tableTop, { planks: 3, seed: 14 }), legM = woodMat(C.table, { planks: 2, seed: 15 });
  const TOP = CT.h; // y of the table surface
  g.add(T.at(slab(CT.w, CT.len, 0.05, 0.11, topM, { bevel: 0.014, along: 'z' }), 0, TOP - 0.025, 0));
  g.add(T.at(slab(CT.w - 0.1, CT.len - 0.1, 0.045, 0.09, legM, { bevel: 0.006, along: 'z' }), 0, TOP - 0.07, 0));
  g.add(T.at(slab(CT.w - 0.13, CT.len - 0.16, 0.026, 0.07, legM, { bevel: 0.007, along: 'z' }), 0, 0.125, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = T.cyl(0.037, 0.024, TOP - 0.06, legM, 14);
    leg.position.set(sx * (CT.w / 2 - 0.085), (TOP - 0.06) / 2, sz * (CT.len / 2 - 0.115));
    leg.rotation.set(sz * 0.07, 0, -sx * 0.07);
    g.add(leg);
  }
  // lower shelf: yesterday's reading
  const mag = T.cardTex({ w: 256, h: 340, bg: '#f4ead2', size: 40, lines: ['FORTUITY', 'FORWARD'], key: 'furn-mag', draw: (c, w, h) => { c.fillStyle = '#b89a4e'; c.fillRect(0, 0, w, 64); c.fillRect(0, h - 26, w, 26); c.strokeStyle = 'rgba(58,38,24,0.35)'; c.lineWidth = 3; for (let y = 230; y < 300; y += 16) { c.beginPath(); c.moveTo(34, y); c.lineTo(w - 34, y); c.stroke(); } } });
  const magM = [solid('#efe5cc'), solid('#efe5cc'), T.toon('#ffffff', { map: mag }), solid('#efe5cc'), solid('#efe5cc'), solid('#efe5cc')];
  g.add(T.at(T.box(0.2, 0.012, 0.27, magM), 0.03, 0.145, 0.2, 0, 0.35, 0), T.at(T.box(0.2, 0.01, 0.27, solid('#d9c9a5')), 0.02, 0.134, 0.19, 0, 0.12, 0));

  // --- coaster + mug ---
  const corkTex = T.canvasTex(128, 128, (c, w) => {
    const r = T.rng(3);
    c.fillStyle = C.cork; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 260; i++) { c.fillStyle = r() > 0.5 ? 'rgba(110,70,30,0.3)' : 'rgba(255,240,210,0.3)'; c.fillRect(r() * w, r() * w, 2 + r() * 3, 2 + r() * 2); }
    c.strokeStyle = 'rgba(90,50,20,0.5)'; c.lineWidth = 5; c.beginPath(); c.arc(w / 2 + 6, w / 2 - 4, 36, 0.2, TAU - 0.5); c.stroke(); // coffee ring
  }, { key: 'furn-cork' });
  const corkM = [solid(C.cork), T.toon('#ffffff', { map: corkTex }), solid('#b98f58')];
  const mkCoaster = () => new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.007, 28), corkM);
  g.add(T.at(mkCoaster(), -0.1, TOP + 0.0035, 0.35));

  const mugRoot = T.group('coffee-mug');
  mugRoot.position.set(-0.1, TOP + 0.007, 0.35);
  mugRoot.rotation.y = 0.9;
  const sipNode = T.group('mug-sip');
  const mugM = solid(C.mug);
  sipNode.add(T.lathe([[0, 0], [0.032, 0], [0.039, 0.006], [0.042, 0.02], [0.043, 0.092], [0.045, 0.098], [0.041, 0.098], [0.0385, 0.092], [0.037, 0.014], [0, 0.012]], mugM, 28));
  const band = T.cyl(0.0437, 0.0437, 0.016, solid(C.cream), 28, true); band.position.y = 0.05;
  sipNode.add(band);
  const handleGeo = new THREE.TorusGeometry(0.025, 0.0075, 8, 16, PI); handleGeo.rotateZ(-PI / 2);
  sipNode.add(T.at(new THREE.Mesh(handleGeo, mugM), 0.042, 0.052, 0));
  const coffee = T.cyl(0.038, 0.038, 0.004, solid(C.coffee), 24);
  sipNode.add(coffee);
  mugRoot.add(sipNode);
  g.add(mugRoot);
  const mug = { level: 1, busy: false, sips: 0 };
  const setLevel = () => { coffee.position.y = 0.018 + mug.level * 0.068; coffee.visible = mug.level > 0.02; };
  setLevel();
  const steamAt = new THREE.Vector3();
  E.after.push(() => steamAt.copy(worldOf(E, mugRoot, 0, 0.1, 0)));
  let wispAt = 0.5;
  E.ticks.push((dt) => { if (mug.level > 0.05 && !mug.busy) { wispAt -= dt; if (wispAt <= 0) { wispAt = 0.55 + Math.random() * 0.5; fx.wisp(steamAt.x, steamAt.y, steamAt.z); } } });
  function sip() {
    if (mug.busy) return false;
    mug.busy = true;
    const empty = mug.level <= 0.02;
    for (let i = 0; i < 3; i++) fx.steam(steamAt.x, steamAt.y, steamAt.z, 0.8);
    gsap.timeline({ onComplete: () => { mug.busy = false; } })
      .to(sipNode.position, { y: 0.15, duration: 0.3, ease: 'back.out(1.6)' })
      .to(sipNode.rotation, { z: empty ? 1.9 : 0.95, duration: 0.34, ease: 'power2.inOut' }, 0.14)
      .add(() => {
        if (empty) { audio.sfx('f.clack'); ui.toast('Empty. The coffee maker is on the credenza.'); return; }
        audio.sfx('f.sip'); mug.sips++;
        gsap.to(mug, { level: Math.max(0, mug.level - 0.26), duration: 0.45, onUpdate: setLevel });
      }, 0.44)
      .to(sipNode.rotation, { z: 0, duration: 0.3, ease: 'power2.inOut' }, empty ? 1.0 : 1.05)
      .to(sipNode.position, { y: 0, duration: 0.26, ease: 'power2.in' }, '>-0.12')
      .add(() => { audio.sfx('f.clack'); squash(sipNode, 0.12, 0.45); });
    return true;
  }
  function refill() { gsap.to(mug, { level: 1, duration: 0.6, onUpdate: setLevel }); }
  interact.add(mugRoot, { id: 'coffee-mug', label: 'Mug', hint: () => (mug.level <= 0.02 ? 'Empty. Tragic.' : 'Take a sip'), onClick: sip });

  // --- a spare coaster that flips like a coin ---
  const spare = T.group('coaster');
  spare.position.set(0.14, TOP, 0.42);
  const spareFlip = T.group('coaster-flip');
  spareFlip.add(T.at(mkCoaster(), 0, 0.0035, 0));
  spare.add(spareFlip); g.add(spare);
  const cs = { busy: false, flips: 0 };
  function flipCoaster() {
    if (cs.busy) return false;
    cs.busy = true; cs.flips++;
    audio.sfx('f.flip');
    gsap.timeline({ onComplete: () => { cs.busy = false; spareFlip.rotation.x = 0; } })
      .to(spareFlip.position, { y: 0.3, duration: 0.3, ease: 'power2.out' })
      .to(spareFlip.position, { y: 0, duration: 0.28, ease: 'power2.in' })
      .to(spareFlip.rotation, { x: TAU * 2, duration: 0.58, ease: 'none' }, 0)
      .to(spareFlip.rotation, { y: `+=${1 + Math.random() * 2}`, duration: 0.58, ease: 'none' }, 0)
      .add(() => audio.sfx('f.clack'))
      .to(spareFlip.position, { y: 0.03, duration: 0.07, ease: 'power1.out' })
      .to(spareFlip.position, { y: 0, duration: 0.08, ease: 'power1.in' })
      .add(() => audio.sfx('tick'));
    return true;
  }
  interact.add(spare, { id: 'coaster', label: 'Coaster', hint: 'Flip it', onClick: flipCoaster });

  // --- "How to Boss Around a Swarm of AI Agents" (CK-010) ---
  const proj = E.byId['CK-010'];
  const blue = proj?.color || '#3b7de0';
  const book = T.group('swarm-book');
  book.position.set(0.03, TOP, -0.34);
  book.rotation.y = -PI / 2 + 0.3; // book-local +x = the reader's right when sat on the couch
  const BW = 0.19, BL = 0.26;
  const coverTex = T.canvasTex(380, 520, (c, w, h) => {
    const r = T.rng(77);
    c.fillStyle = blue; c.fillRect(0, 0, w, h);
    c.strokeStyle = C.cream; c.lineWidth = 5; scribble(c, [[20, 20], [w - 20, 20], [w - 20, h - 20], [20, h - 20], [20, 20]], 3, r);
    c.fillStyle = C.cream; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `34px ${HAND}`; c.fillText('HOW TO', w / 2, 70);
    c.font = `74px ${HAND}`; c.fillText('Boss', w / 2, 138); c.fillText('Around', w / 2, 204);
    c.font = `38px ${HAND}`; c.fillText('a Swarm of', w / 2, 264);
    c.font = `62px ${HAND}`; c.fillStyle = '#ffd866'; c.fillText('AI Agents', w / 2, 320);
    // the swarm: a gaggle of tiny square-headed agents, one with a clipboard
    for (let i = 0; i < 7; i++) {
      const x = 62 + i * 43 + (r() - 0.5) * 8, y = 404 + Math.sin(i * 1.7) * 14;
      c.fillStyle = C.cream; c.fillRect(x - 13, y - 12, 26, 24);
      c.fillStyle = blue; c.fillRect(x - 7, y - 4, 4, 5); c.fillRect(x + 3, y - 4, 4, 5);
      c.strokeStyle = C.cream; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 12); c.lineTo(x + (r() - 0.5) * 8, y - 24); c.stroke();
      c.beginPath(); c.arc(x + (r() - 0.5) * 2, y - 26, 3, 0, TAU); c.fillStyle = '#ffd866'; c.fill();
    }
    c.fillStyle = C.cream; c.font = `26px ${HAND}`; c.fillText('a field guide  ·  C. Keith', w / 2, 474);
  }, { key: 'furn-swarm-cover' });
  const pageTex = T.cardTex({ w: 380, h: 520, bg: '#fbf5e4', size: 34, key: 'furn-swarm-page', lines: ['Chapter 1', '', 'Rule one:', 'the swarm will do', 'exactly what you said.', '', 'That is the problem.'], draw: (c, w, h) => { c.strokeStyle = 'rgba(58,38,24,0.25)'; c.lineWidth = 2; c.strokeRect(24, 24, w - 48, h - 48); c.fillStyle = 'rgba(58,38,24,0.5)'; c.font = `22px ${HAND}`; c.textAlign = 'center'; c.fillText('33 pages. No filler.', w / 2, h - 44); } });
  const coverM = solid(blue), paperM = solid('#f6eed9');
  book.add(T.at(T.box(BW, 0.004, BL, coverM), 0, 0.002, 0));
  book.add(T.at(T.box(BW - 0.012, 0.024, BL - 0.012, [paperM, paperM, T.toon('#ffffff', { map: pageTex }), paperM, paperM, paperM]), 0.003, 0.016, 0));
  book.add(T.at(T.box(0.007, 0.034, BL, coverM, 0.003), -BW / 2 + 0.0035, 0.017, 0));
  const hinge = T.group('book-hinge');
  hinge.position.set(-BW / 2 + 0.004, 0.0295, 0);
  hinge.add(T.at(T.box(BW, 0.0045, BL, [coverM, coverM, T.toon('#ffffff', { map: coverTex }), paperM, coverM, coverM]), BW / 2 - 0.004, 0.0022, 0));
  book.add(hinge);
  g.add(book);
  const bk = { open: false };
  function openBook(show = true) {
    if (bk.open) return false;
    bk.open = true;
    audio.sfx('paper');
    gsap.killTweensOf(hinge.rotation);
    gsap.to(hinge.rotation, { z: 2.62, duration: 0.55, ease: 'back.out(1.5)' });
    squash(book, 0.1, 0.5);
    if (show) gsap.delayedCall(0.45, () => { if (bk.open) ui.showProject('CK-010'); });
    return true;
  }
  function closeBook() {
    if (!bk.open) return false;
    bk.open = false;
    gsap.killTweensOf(hinge.rotation);
    gsap.to(hinge.rotation, { z: 0, duration: 0.4, ease: 'power2.in', onComplete: () => audio.sfx('f.shut') });
    return true;
  }
  bus.on('modal', (open) => { if (!open) closeBook(); });
  interact.add(book, { id: 'swarm-book', label: proj ? 'How to Boss Around a Swarm of AI Agents' : 'Book', hint: 'Open it', onClick: () => { if (!openBook()) closeBook(); } });

  E.root.add(g);
  return {
    table: { group: g, topY: TOP },
    mug: { group: mugRoot, sip, refill, state: mug },
    coaster: { group: spare, flip: flipCoaster },
    book: { group: book, open: openBook, close: closeBook, state: bk },
  };
}

// ---------------------------------------------------------------------------------------------------------
// shared casework bits (credenza + cabinet)
// ---------------------------------------------------------------------------------------------------------
/** Hinged door. `side` -1: hinge on the left edge (local -x), +1: hinge on the right. Returns { hinge, open }. */
function mkDoor(w, h, side, mat, panelMat, metal, { handle = 'v' } = {}) {
  const hinge = T.group('door-hinge');
  const t = 0.024, cx = -side * (w / 2 + 0.003);
  hinge.add(T.at(T.box(w, h, t, mat, 0.006), cx, 0, t / 2));
  hinge.add(T.at(T.box(w - 0.15, h - 0.14, 0.012, panelMat, 0.005), cx, 0, t + 0.004));
  const hx = -side * (w - 0.075);
  if (handle === 'v') {
    hinge.add(T.at(T.box(0.019, 0.13, 0.016, metal, 0.007), hx, 0.02, t + 0.03));
    for (const dy of [-0.045, 0.045]) hinge.add(T.at(T.box(0.012, 0.012, 0.024, metal), hx, 0.02 + dy, t + 0.014));
  }
  return { hinge, open: false, side };
}
function swingDoor(E, door, open, angle = 1.85) {
  if (door.open === open) return false;
  door.open = open;
  gsap.killTweensOf(door.hinge.rotation);
  if (open) { E.audio.sfx('f.door'); gsap.to(door.hinge.rotation, { y: door.side * angle, duration: 0.8, ease: 'back.out(1.25)' }); }
  else gsap.to(door.hinge.rotation, { y: 0, duration: 0.42, ease: 'power2.in', onComplete: () => E.audio.sfx('f.shut') });
  return true;
}
/** Drawer: front + open box, slides along local +z. Returns { group, open, travel }. */
function mkDrawer(w, h, depth, mat, inM, metal, travel = 0.26) {
  const group = T.group('drawer');
  const t = 0.024;
  group.add(T.at(T.box(w, h, t, mat, 0.006), 0, 0, t / 2));
  group.add(T.at(T.box(w * 0.22, 0.017, 0.016, metal, 0.007), 0, 0, t + 0.03));
  for (const dx of [-1, 1]) group.add(T.at(T.box(0.012, 0.012, 0.024, metal), dx * w * 0.085, 0, t + 0.014));
  const bw = w - 0.05, bh = h - 0.05;
  group.add(T.at(T.box(bw, 0.012, depth, inM), 0, -bh / 2, -depth / 2));
  for (const dx of [-1, 1]) group.add(T.at(T.box(0.012, bh, depth, mat), dx * (bw / 2 - 0.006), 0, -depth / 2));
  group.add(T.at(T.box(bw, bh, 0.012, mat), 0, 0, -depth + 0.006));
  return { group, open: false, travel, z0: 0, floorY: -bh / 2 + 0.006 };
}
function slideDrawer(E, dr, open) {
  if (dr.open === open) return false;
  dr.open = open;
  E.audio.sfx('f.drawer');
  gsap.killTweensOf(dr.group.position);
  gsap.to(dr.group.position, { z: dr.z0 + (open ? dr.travel : 0), duration: open ? 0.55 : 0.38, ease: open ? 'back.out(1.6)' : 'power2.in', onComplete: () => { if (!open) E.audio.sfx('f.shut'); } });
  return true;
}
/** Flat hand-lettered label (lit, so it sits inside shadowed cupboards properly). */
function labelPlane(w, h, opts) {
  return T.plane(w, h, T.toon('#ffffff', { map: T.cardTex(opts) }));
}

// ---------------------------------------------------------------------------------------------------------
// Tuity, the golden pawn
// ---------------------------------------------------------------------------------------------------------
function buildTuity(E) {
  const { interact, audio, ui, fx, bus, engine } = E;
  const root = T.group('tuity'), hopN = T.group('tuity-hop'), breathN = T.group('tuity-breath');
  const gold = T.toon(C.gold, { steps: 4 }), goldD = T.toon(C.goldDeep, { steps: 4 });
  breathN.add(T.lathe([[0, 0], [0.083, 0], [0.088, 0.01], [0.084, 0.024], [0.07, 0.031], [0.064, 0.05], [0.064, 0.064], [0.05, 0.09], [0.037, 0.13], [0.031, 0.17], [0.03, 0.2]], gold, 36));
  const ring = (R, tube, y, m) => { const q = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 10, 36), m); q.rotation.x = PI / 2; q.position.y = y; return q; };
  breathN.add(ring(0.066, 0.0075, 0.057, goldD), ring(0.079, 0.007, 0.017, goldD));
  const collar = T.lathe([[0, 0.168], [0.047, 0.168], [0.057, 0.176], [0.057, 0.183], [0.047, 0.191], [0, 0.191]], gold, 32);
  breathN.add(collar);
  const faceTex = T.canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = C.gold; c.fillRect(0, 0, w, h);
    const cx = w * 0.25, cy = h * 0.5;
    c.fillStyle = 'rgba(233,120,112,0.6)';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 48, cy + 21, 15, 9, 0, 0, TAU); c.fill(); }
    c.fillStyle = '#2c1b11';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(cx + s * 28, cy - 3, 10, 12.5, 0, 0, TAU); c.fill(); }
    c.fillStyle = '#ffffff';
    for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * 28 - 3.5, cy - 8, 3.6, 0, TAU); c.fill(); }
    c.strokeStyle = '#2c1b11'; c.lineWidth = 4.5; c.lineCap = 'round';
    c.beginPath(); c.arc(cx, cy + 9, 13, 0.16 * PI, 0.84 * PI); c.stroke();
    const hl = c.createRadialGradient(cx - 50, cy - 62, 2, cx - 50, cy - 62, 40); // painted speck of shine
    hl.addColorStop(0, 'rgba(255,250,225,0.85)'); hl.addColorStop(1, 'rgba(255,250,225,0)');
    c.fillStyle = hl; c.fillRect(cx - 100, cy - 110, 110, 100);
  }, { key: 'furn-tuity-face' });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.058, 32, 22), T.toon('#ffffff', { map: faceTex, steps: 4 }));
  head.position.y = 0.229;
  breathN.add(head);
  hopN.add(breathN); root.add(hopN);

  const st = { hops: 0, busy: false };
  const pos = new THREE.Vector3();
  let parentYaw = 0;
  E.after.push(() => { pos.copy(worldOf(E, root)); parentYaw = root.parent ? root.parent.rotation.y : 0; });
  let glanceAt = 4 + Math.random() * 3;
  function glance() {
    if (st.busy) return false;
    const cam = engine.camera.position;
    let yaw = Math.atan2(cam.x - pos.x, cam.z - pos.z) - parentYaw;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    gsap.killTweensOf(root.rotation); gsap.killTweensOf(breathN.rotation);
    gsap.timeline()
      .to(root.rotation, { y: yaw, duration: 0.34, ease: 'back.out(2.2)' })
      .to(breathN.rotation, { z: yaw > 0 ? -0.13 : 0.13, duration: 0.3, ease: 'back.out(2)' }, 0.08)
      .to(breathN.rotation, { z: 0, duration: 0.4, ease: 'power2.inOut' }, 1.5)
      .to(root.rotation, { y: 0, duration: 0.55, ease: 'power2.inOut' }, 1.6);
    return true;
  }
  E.ticks.push((dt, t) => {
    const b = Math.sin(t * 2.2);
    breathN.scale.set(1 - b * 0.012, 1 + b * 0.026, 1 - b * 0.012);
    glanceAt -= dt;
    if (glanceAt <= 0) { glanceAt = 6 + Math.random() * 6; glance(); }
  });
  const LINES = { 1: 'That is Tuity. Head of morale.', 4: 'Tuity does not get tired. Tuity is a chess piece.', 9: 'Nine hops. A promotion is overdue.' };
  function hopNow(quiet = false) {
    if (st.busy) return false;
    st.busy = true; st.hops++;
    audio.sfx('boing'); gsap.delayedCall(0.14, () => audio.sfx('f.squeak'));
    hop(hopN, 0.2, { spin: TAU, dur: 0.52, onLand: () => { audio.sfx('f.clack'); fx.dust(pos.x, pos.y + 0.01, pos.z, 3, '#fff1c9'); } })
      .add(() => { hopN.rotation.y = 0; st.busy = false; });
    gsap.delayedCall(0.3, () => fx.burst('star', pos.x, pos.y + 0.3, pos.z, 5, 0.05, 0.3));
    if (quiet !== true && LINES[st.hops]) ui.toast(LINES[st.hops]);
    glanceAt = 5;
    return true;
  }
  bus.on('tv:on', () => hopNow(true));
  interact.add(root, { id: 'tuity', label: 'Tuity', hint: 'Boop the mascot', onClick: () => hopNow() });
  return { group: root, hop: () => hopNow(), glance, state: st };
}

// ---------------------------------------------------------------------------------------------------------
// coffee maker
// ---------------------------------------------------------------------------------------------------------
function buildCoffeeMaker(E, links) {
  const { interact, audio, ui, fx } = E;
  const g = T.group('coffee-maker');
  const body = solid(C.charcoal), bodyL = solid(C.charcoalLight), black = solid('#2b282b'), steel = solid(PAL.steel);
  g.add(T.at(T.box(0.19, 0.022, 0.22, body, 0.008), 0, 0.011, 0.005));
  g.add(T.at(T.cyl(0.064, 0.064, 0.006, steel, 24), 0, 0.025, 0.035));
  g.add(T.at(T.box(0.17, 0.25, 0.07, body, 0.014), 0, 0.146, -0.068));
  g.add(T.at(T.box(0.19, 0.078, 0.215, bodyL, 0.022), 0, 0.293, 0.003));
  g.add(T.at(T.cyl(0.06, 0.046, 0.052, body, 24), 0, 0.227, 0.035));
  g.add(T.at(T.cyl(0.009, 0.006, 0.012, black, 10), 0, 0.196, 0.035));
  for (let i = 0; i < 3; i++) g.add(T.at(T.box(0.09, 0.005, 0.009, black), 0, 0.3325, -0.06 + i * 0.022));
  g.add(T.at(T.box(0.008, 0.11, 0.022, solid('#9fc4cf')), 0.086, 0.15, -0.068)); // water gauge
  g.add(T.at(labelPlane(0.085, 0.02, { w: 256, h: 60, bg: C.goldDeep, size: 34, text: 'DRIP-O-MATIC', key: 'furn-drip-plate' }), 0, 0.293, 0.1115));
  g.add(T.at(T.box(0.03, 0.013, 0.01, black, 0.004), 0.035, 0.012, 0.116));
  const ledM = T.glow('#7a2f22', 0.9);
  const led = T.at(T.sphere(0.0065, ledM, 10, 8), 0.068, 0.012, 0.116);
  T.noOutline(led); led.userData.noShadow = true;
  g.add(led);

  const carafe = T.group('carafe');
  carafe.position.set(0, 0.028, 0.035);
  // blending is linear, so pale glass over dark coffee needs a very low alpha or the pot goes grey
  const glassM = T.glass('#f6ead6', 0.03); glassM.side = THREE.FrontSide;
  const glass = T.lathe([[0.03, 0.001], [0.055, 0.008], [0.061, 0.05], [0.055, 0.085], [0.043, 0.106]], glassM, 24);
  // ink-only twin: draws nothing in the colour pass, but gives the (no-outline) glass a silhouette line in the ink pre-pass
  const inkHull = new THREE.Mesh(glass.geometry, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  inkHull.userData.noShadow = true;
  const glint = new THREE.Mesh(new THREE.CylinderGeometry(0.0578, 0.0615, 0.044, 8, 1, true, 0.55, 0.2), T.flat('#ffffff', { transparent: true, opacity: 0.38, depthWrite: false }));
  glint.position.y = 0.062;
  T.noOutline(glass); glass.userData.noShadow = true; T.noOutline(glint); glint.userData.noShadow = true;
  const cGeo = new THREE.CylinderGeometry(0.056, 0.05, 1, 24); cGeo.translate(0, 0.5, 0);
  const coffee = new THREE.Mesh(cGeo, solid(C.coffee));
  coffee.position.y = 0.006;
  const hGeo = new THREE.TorusGeometry(0.036, 0.008, 8, 18, PI); hGeo.rotateZ(-PI / 2);
  carafe.add(glass, glint, coffee, inkHull, T.at(T.cyl(0.036, 0.046, 0.016, black, 20), 0, 0.112, 0), T.at(T.cyl(0.03, 0.037, 0.01, black, 20), 0, 0.125, 0),
    T.at(T.sphere(0.008, black, 10, 8), 0, 0.134, 0), T.at(new THREE.Mesh(hGeo, black), 0.058, 0.066, 0));
  g.add(carafe);

  const drops = [];
  for (let i = 0; i < 2; i++) { const d = T.sphere(0.0048, solid(C.coffee), 8, 6); d.visible = false; d.userData.noShadow = true; T.noOutline(d); g.add(d); drops.push(d); }

  const cm = { level: 0.2, brewing: false, pouring: false, pots: 0 };
  const setLevel = () => { coffee.scale.y = 0.004 + cm.level * 0.08; };
  setLevel();
  const vent = new THREE.Vector3(), pourAt = new THREE.Vector3();
  E.after.push(() => { vent.copy(worldOf(E, g, 0, 0.345, -0.03)); pourAt.copy(worldOf(E, g, 0, 0.2, 0.2)); });
  let steamAt = 0, gurgleAt = 0, dripAt = 0;
  E.ticks.push((dt, t) => {
    if (!cm.brewing) return;
    g.rotation.z = Math.sin(t * 41) * 0.006;
    steamAt -= dt; if (steamAt <= 0) { steamAt = 0.2; fx.steam(vent.x, vent.y, vent.z, 0.75); }
    gurgleAt -= dt; if (gurgleAt <= 0) { gurgleAt = 0.85 + Math.random() * 0.4; audio.sfx('f.gurgle'); }
    dripAt -= dt; if (dripAt <= 0) { dripAt = 0.36; audio.sfx('f.drip'); }
    const top = 0.028 + 0.006 + coffee.scale.y;
    for (let i = 0; i < 2; i++) {
      const u = (t * 2.8 + i * 0.5) % 1;
      drops[i].position.set(0, 0.19 - (0.19 - top) * u * u, 0.035);
    }
  });
  const LINES = ['Fresh pot. Click again to top off your mug.', 'Pot number two. Productivity is a liquid.', 'Pot number three. Somebody should check on you.'];
  function brew() {
    if (cm.brewing || cm.pouring) return false;
    cm.brewing = true;
    audio.sfx('switch');
    T.setGlow(ledM, '#ff9a2e', 2.4);
    for (const d of drops) d.visible = true;
    gsap.to(cm, {
      level: 1, duration: 5.2, ease: 'none', onUpdate: setLevel,
      onComplete: () => {
        cm.brewing = false; cm.pots++;
        for (const d of drops) d.visible = false;
        g.rotation.z = 0;
        T.setGlow(ledM, '#58e07a', 2.4);
        audio.sfx('ding');
        for (let i = 0; i < 4; i++) fx.steam(vent.x, vent.y + i * 0.03, vent.z, 1.1);
        squash(g, 0.1, 0.6);
        ui.toast(LINES[Math.min(cm.pots, LINES.length) - 1].replace('three', cm.pots > 3 ? String(cm.pots) : 'three'));
      },
    });
    return true;
  }
  function pour() {
    if (cm.brewing || cm.pouring) return false;
    if (cm.level < 0.45) return brew();
    cm.pouring = true;
    gsap.timeline({ onComplete: () => { cm.pouring = false; if (cm.level < 0.45) T.setGlow(ledM, '#7a2f22', 0.9); } })
      .to(carafe.position, { z: 0.14, y: 0.06, duration: 0.32, ease: 'back.out(1.4)' })
      .to(carafe.rotation, { x: 0.95, duration: 0.3, ease: 'power2.inOut' })
      .add(() => { audio.sfx('f.pour'); gsap.to(cm, { level: cm.level - 0.3, duration: 0.7, onUpdate: setLevel }); links.mug?.refill(); for (let i = 0; i < 3; i++) fx.steam(pourAt.x, pourAt.y + i * 0.03, pourAt.z, 0.7); })
      .to(carafe.rotation, { x: 0, duration: 0.3, ease: 'power2.inOut' }, '+=0.75')
      .to(carafe.position, { z: 0.035, y: 0.028, duration: 0.3, ease: 'power2.in' })
      .add(() => { audio.sfx('f.clack'); ui.toast('Topped off. Your mug on the coffee table is full again.'); });
    return true;
  }
  interact.add(g, {
    id: 'coffee-maker', label: 'Coffee maker',
    hint: () => (cm.brewing ? 'Brewing. Patience.' : cm.level >= 0.45 ? 'Pour a cup' : 'Brew a pot'),
    onClick: () => (cm.level >= 0.45 ? pour() : brew()),
  });
  return { group: g, brew, pour, state: cm };
}

// ---------------------------------------------------------------------------------------------------------
// the "meh" doodle frame
// ---------------------------------------------------------------------------------------------------------
function buildMeh(E) {
  const { interact, audio } = E;
  const g = T.group('meh-frame'), spin = T.group('meh-spin');
  const MOODS = [['meh', 'sad'], ['fine.', 'flat'], ['ok!', 'smile']];
  const texFor = (i) => T.canvasTex(200, 264, (c, w, h) => {
    const r = T.rng(31 + i);
    const [word, mouth] = MOODS[i];
    c.fillStyle = '#fbf6e6'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(58,38,24,0.35)'; c.lineWidth = 6; c.strokeRect(3, 3, w - 6, h - 6);
    c.fillStyle = PAL.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `66px ${HAND}`;
    c.fillText(word, w / 2, 58);
    c.strokeStyle = PAL.ink; c.lineWidth = 5; c.lineCap = 'round';
    const cx = w / 2, cy = 164;
    c.beginPath(); for (let k = 0; k <= 24; k++) { const a = (k / 24) * TAU, rad = 56 + (r() - 0.5) * 3; c.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } c.closePath(); c.stroke();
    c.fillStyle = PAL.ink;
    for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * 20, cy - 12, 5, 0, TAU); c.fill(); }
    if (mouth === 'sad') {
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * 32, cy - 24); c.lineTo(cx + s * 12, cy - 32); c.stroke(); }
      c.beginPath(); c.arc(cx, cy + 40, 22, 1.2 * PI, 1.8 * PI); c.stroke();
      c.fillStyle = '#7fb6d9'; c.beginPath(); c.moveTo(cx + 30, cy - 2); c.quadraticCurveTo(cx + 40, cy + 14, cx + 30, cy + 18); c.quadraticCurveTo(cx + 20, cy + 14, cx + 30, cy - 2); c.fill();
    } else if (mouth === 'flat') { c.beginPath(); c.moveTo(cx - 20, cy + 22); c.lineTo(cx + 20, cy + 20); c.stroke(); }
    else { c.beginPath(); c.arc(cx, cy + 8, 24, 0.15 * PI, 0.85 * PI); c.stroke(); }
  }, { key: `furn-meh-${i}` });
  const texes = MOODS.map((_, i) => texFor(i));
  const frameM = woodMat(C.frame, { planks: 2, seed: 31 });
  const art = T.plane(0.118, 0.156, T.toon('#ffffff', { map: texes[0] }));
  spin.add(T.at(T.box(0.16, 0.2, 0.018, frameM, 0.006), 0, 0.1, 0), T.at(art, 0, 0.1, 0.0096));
  spin.add(T.at(T.box(0.03, 0.15, 0.006, solid(C.frameDark)), 0, 0.072, -0.03, 0.42, 0, 0));
  g.add(spin);
  g.rotation.x = -0.17;
  const st = { mood: 0, busy: false };
  function next() {
    if (st.busy) return false;
    st.busy = true; st.mood = (st.mood + 1) % MOODS.length;
    audio.sfx('pop');
    gsap.timeline({ onComplete: () => { st.busy = false; spin.rotation.y = 0; } })
      .to(spin.position, { y: 0.07, duration: 0.2, ease: 'power2.out' })
      .to(spin.rotation, { y: TAU, duration: 0.5, ease: 'power2.inOut' }, 0)
      .add(() => { art.material.map = texes[st.mood]; }, 0.25)
      .to(spin.position, { y: 0, duration: 0.18, ease: 'power2.in' }, 0.32)
      .add(() => { audio.sfx('f.clack'); squash(spin, 0.14, 0.5); });
    return true;
  }
  interact.add(g, { id: 'meh-frame', label: 'Doodle', hint: () => ['Cheer it up', 'Keep going', 'That will do. Reset?'][st.mood], onClick: next });
  return { group: g, next, state: st };
}

// ---------------------------------------------------------------------------------------------------------
// credenza under the TV (storyboard panel 4) + everything in and on it
// ---------------------------------------------------------------------------------------------------------
function buildCredenza(E, links) {
  const { L, interact, ui } = E;
  const CR = L.CREDENZA, g = T.group('credenza');
  g.position.set(CR.x, 0, CR.z);
  g.rotation.y = -PI / 2; // local +z (front) -> world -x; local +x -> world +z
  const W = CR.w, D = CR.d, H = CR.h;
  const wood = woodMat(C.credenza, { planks: 3, seed: 21 }), woodV = woodMat(C.credenza, { planks: 3, seed: 22, vertical: true });
  const panelM = woodMat('#c48849', { planks: 2, seed: 24, vertical: true }), topM = woodMat(C.credenzaTop, { planks: 4, seed: 23 });
  const inM = solid(C.inside), metal = solid('#7d6c5b');
  const CW = W - 0.1, CD = D - 0.06, t = 0.028, y0 = 0.1, y1 = H - 0.055, floorY = y0 + t, midY = (y0 + y1) / 2, DIV = 0.4;

  // carcass
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(T.at(T.box(0.075, y0 + 0.012, 0.075, wood, 0.014), sx * (CW / 2 - 0.05), (y0 + 0.012) / 2, sz * (CD / 2 - 0.045), 0, 0, sx * 0.03));
  g.add(T.at(T.box(CW - t * 2, t, CD, wood), 0, y0 + t / 2, 0), T.at(T.box(CW - t * 2, 0.012, CD, wood), 0, y1 - 0.006, 0));
  for (const sx of [-1, 1]) {
    g.add(T.at(T.box(t, y1 - y0, CD, woodV), sx * (CW / 2 - t / 2), midY, 0));
    g.add(T.at(T.box(t, y1 - floorY - 0.012, CD - 0.02, woodV), sx * DIV, (floorY + y1 - 0.012) / 2, 0.01));
  }
  g.add(T.at(T.box(CW - t * 2, y1 - y0, 0.016, inM), 0, midY, -CD / 2 + 0.008));
  g.add(T.at(slab(W, D, 0.055, 0.035, topM, { bevel: 0.013 }), 0, H - 0.0275, 0));
  g.add(T.at(T.box(DIV * 2 - t, 0.022, CD - 0.03, wood), 0, 0.32, 0.002)); // shelf over the drawer

  // doors
  const DW = CW / 2 - 0.004 - DIV - 0.006, DH = y1 - y0 - 0.008;
  const doors = [-1, 1].map((side) => {
    const d = mkDoor(DW, DH, side, woodV, panelM, metal);
    d.hinge.position.set(side * (CW / 2 - 0.004), midY, CD / 2);
    g.add(d.hinge);
    return d;
  });
  const toggleDoor = (i, open = !doors[i].open) => swingDoor(E, doors[i], open);
  doors.forEach((d, i) => interact.add(d.hinge, {
    id: i ? 'credenza-door-r' : 'credenza-door-l', label: 'Credenza door', hint: () => (d.open ? 'Close it' : 'See what is in there'), onClick: () => toggleDoor(i),
  }));

  // drawer
  const dr = mkDrawer(DIV * 2 - 0.012, 0.2, 0.36, wood, inM, metal, 0.27);
  dr.group.position.set(0, y0 + 0.104, CD / 2); dr.z0 = CD / 2;
  g.add(dr.group);
  const toggleDrawer = (open = !dr.open) => slideDrawer(E, dr, open);
  interact.add(dr.group, { id: 'credenza-drawer', label: 'Drawer', hint: () => (dr.open ? 'Shut it' : 'Slide it out'), onClick: () => toggleDrawer() });
  // drawer contents: the remote's dead batteries and a cable that fits nothing
  const fy = dr.floorY;
  const battM = [solid('#3a3a3f'), solid('#c9a24b'), solid('#c9a24b')];
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.05, 12), battM); b.rotation.set(PI / 2, 0, 0.3 + i * 0.5); b.position.set(-0.22 + i * 0.035, fy + 0.0075, -0.1 - i * 0.03); dr.group.add(b); }
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 8, 28), solid('#2b282b')); coil.rotation.x = PI / 2; coil.position.set(0.2, fy + 0.006, -0.14);
  const coil2 = coil.clone(); coil2.scale.setScalar(0.8); coil2.position.y += 0.011;
  dr.group.add(coil, coil2);
  dr.group.add(T.at(labelPlane(0.11, 0.11, { w: 256, h: 256, bg: PAL.sticky, size: 44, lines: ['batteries', '(dead)', '+ a cable', 'for nothing'], key: 'furn-note-batt' }), -0.02, fy + 0.002, -0.17, -PI / 2, 0, 0.2));

  // open shelf: the set-top box that runs FortuiTV (CK-083), some cases and a gamepad
  const stb = T.group('stb');
  stb.position.set(-0.13, 0.331, 0.03);
  stb.add(T.at(T.box(0.24, 0.042, 0.17, solid(C.charcoal), 0.012), 0, 0.021, 0));
  stb.add(T.at(labelPlane(0.075, 0.017, { w: 256, h: 58, bg: C.charcoalLight, color: C.gold, size: 40, text: 'FortuiTV', key: 'furn-stb-plate' }), -0.065, 0.021, 0.0856));
  const stbLed = T.at(T.sphere(0.005, T.glow('#58e07a', 2.2), 8, 6), 0.09, 0.021, 0.086);
  T.noOutline(stbLed); stbLed.userData.noShadow = true;
  stb.add(stbLed);
  g.add(stb);
  interact.add(stb, { id: 'credenza-stb', label: 'Set-top box', hint: 'The little box behind FortuiTV', onClick: () => { E.audio.sfx('beep'); squash(stb, 0.16, 0.5); gsap.delayedCall(0.3, () => ui.showProject('CK-083')); } });
  const caseCols = ['#8c2f39', '#3aa7b5', '#6b5be0'];
  caseCols.forEach((col, i) => g.add(T.at(T.box(0.15, 0.015, 0.2, solid(col)), 0.2 + (i - 1) * 0.006, 0.331 + 0.0075 + i * 0.0152, 0.01, 0, (i - 1) * 0.12, 0)));
  const pad = T.group('gamepad');
  pad.position.set(0.2, 0.331 + 0.046, 0.03); pad.rotation.y = 0.35;
  pad.add(T.at(T.box(0.13, 0.022, 0.06, solid('#ddd4c0'), 0.011), 0, 0.011, 0));
  pad.add(T.at(T.box(0.03, 0.005, 0.01, solid('#3a3a3f')), -0.035, 0.0235, 0), T.at(T.box(0.01, 0.005, 0.03, solid('#3a3a3f')), -0.035, 0.0235, 0));
  pad.add(T.at(T.cyl(0.007, 0.007, 0.005, solid(PAL.red), 10), 0.03, 0.0235, 0.008), T.at(T.cyl(0.007, 0.007, 0.005, solid(PAL.yellow), 10), 0.046, 0.0235, -0.006));
  g.add(pad);

  // left cupboard: binders (CK-051) and a router that has seen things (CK-050)
  const BINDERS = [['#8c2f39', 'MSP invoices (retired)'], ['#d8cfb8', 'Vendor promises'], ['#4f6d7a', 'Printer apologies']];
  const binders = BINDERS.map(([col, text], i) => {
    const m = solid(col);
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.27), [m, m, m, m, T.toon('#ffffff', { map: spineTex(`furn-binder-${i}`, 96, 480, col, text, { size: 46, bands: false }) }), m]);
    b.position.set(-1.066 + i * 0.066, floorY + 0.15, -0.045);
    if (i === 2) { b.rotation.z = -0.11; b.position.x += 0.02; }
    const ringHole = T.cyl(0.011, 0.011, 0.004, solid('#2b282b'), 12); ringHole.rotation.x = PI / 2; ringHole.position.set(0, -0.1, 0.136);
    b.add(ringHole);
    g.add(b);
    return b;
  });
  interact.add(binders[0], { id: 'credenza-binder', label: 'MSP invoices (retired)', hint: 'Read the receipts', enabled: () => doors[0].open,
    onClick: () => { E.audio.sfx('paper'); gsap.fromTo(binders[0].position, { z: -0.045 }, { z: 0.02, duration: 0.25, ease: 'back.out(2)', yoyo: true, repeat: 1, repeatDelay: 0.5 }); gsap.delayedCall(0.3, () => ui.showProject('CK-051')); } });
  const router = T.group('router');
  router.position.set(-0.63, floorY, 0.04); router.rotation.y = 0.18;
  router.add(T.at(T.box(0.21, 0.035, 0.13, solid('#e6dfcd'), 0.012), 0, 0.0175, 0));
  for (const sx of [-1, 1]) router.add(T.at(T.cyl(0.0045, 0.006, 0.13, solid('#2b282b'), 8), sx * 0.085, 0.09, -0.055, -0.12, 0, -sx * 0.22));
  const leds = [];
  for (let i = 0; i < 4; i++) { const l = T.at(T.box(0.009, 0.006, 0.004, T.glow(i === 3 ? '#ffb02e' : '#58e07a', 2.3)), -0.06 + i * 0.022, 0.018, 0.0655); T.noOutline(l); l.userData.noShadow = true; router.add(l); leds.push(l); }
  router.add(T.at(labelPlane(0.075, 0.075, { w: 256, h: 256, bg: PAL.sticky, size: 50, lines: ['5,200', 'banned.', '0 invited', 'back.'], key: 'furn-note-router' }), 0.03, 0.0358, 0, -PI / 2, 0, 0.25));
  g.add(router);
  E.ticks.push((dt, t) => { for (let i = 0; i < 4; i++) leds[i].visible = Math.sin(t * (7 + i * 3.7) + i * 2) > (i === 3 ? 0.55 : -0.35); });
  interact.add(router, { id: 'credenza-router', label: 'A very tired router', hint: 'Ask it about the attackers', enabled: () => doors[0].open,
    onClick: () => { E.audio.sfx('hdd'); wobble(router, 'z', 0.12, 0, 0.7); gsap.delayedCall(0.35, () => ui.showProject('CK-050')); } });

  // right cupboard: the backup drives (CK-057) and a box of cursed dongles (CK-040)
  const drives = T.group('drives');
  drives.position.set(0.61, floorY, 0.03);
  ['#3b3a40', '#55545c', '#2f2e33'].forEach((col, i) => drives.add(T.at(T.box(0.14, 0.036, 0.2, solid(col), 0.008), (i - 1) * 0.008, 0.018 + i * 0.037, 0, 0, (i - 1) * 0.1, 0)));
  drives.add(T.at(labelPlane(0.1, 0.04, { w: 320, h: 128, bg: '#efe6cf', size: 50, lines: ['4TB. All of it.'], key: 'furn-tape-4tb' }), 0.008, 0.1112, 0.02, -PI / 2, 0, 0.1));
  const dLed = T.at(T.box(0.012, 0.005, 0.004, T.glow('#4aa8ff', 2.4)), 0.045, 0.092, 0.1005); T.noOutline(dLed); dLed.userData.noShadow = true;
  drives.add(dLed);
  g.add(drives);
  interact.add(drives, { id: 'credenza-drives', label: 'Backup drives', hint: 'Four terabytes of paranoia', enabled: () => doors[1].open,
    onClick: () => { E.audio.sfx('hdd'); squash(drives, 0.12, 0.5); gsap.delayedCall(0.35, () => ui.showProject('CK-057')); } });
  const cb = solid(C.cardboard);
  const dongles = T.group('dongle-box');
  dongles.position.set(0.94, floorY, -0.02); dongles.rotation.y = -0.1;
  dongles.add(T.at(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.3), [cb, cb, solid('#8a6a40'), cb, T.toon('#ffffff', { map: T.cardTex({ w: 384, h: 300, bg: C.cardboard, size: 62, lines: ['BLUETOOTH', 'DONGLES', '(cursed)'], key: 'furn-box-dongles' }) }), cb]), 0, 0.1, 0));
  dongles.add(T.at(T.box(0.26, 0.006, 0.13, cb), 0, 0.225, -0.2, 0.9, 0, 0)); // open flap
  dongles.add(tube([[0.05, 0.19, 0.05], [0.08, 0.26, 0.1], [0.1, 0.22, 0.17], [0.09, 0.1, 0.19], [0.11, 0.02, 0.2]], 0.006, solid('#2b282b'), 20, 6));
  dongles.add(T.at(T.box(0.016, 0.008, 0.03, solid('#3b7de0')), 0.112, 0.012, 0.215, 0, 0.4, 0));
  g.add(dongles);
  interact.add(dongles, { id: 'credenza-dongles', label: 'Box of dongles', hint: 'Every one of them almost worked', enabled: () => doors[1].open,
    onClick: () => { E.audio.sfx('f.rustle'); wobble(dongles, 'z', 0.1, 0, 0.7); gsap.delayedCall(0.35, () => ui.showProject('CK-040')); } });

  // on top: doodle frame, coffee maker (+z end), Tuity (-z end). All stay below the TV's bottom edge.
  const meh = buildMeh(E);
  meh.group.position.set(0.48, H, 0.05); meh.group.rotation.y = -0.12;
  const coffee = buildCoffeeMaker(E, links);
  coffee.group.position.set(1.03, H, -0.01); coffee.group.rotation.y = -0.14;
  const tuity = buildTuity(E);
  tuity.group.position.set(-1.09, H, 0.04);
  g.add(meh.group, coffee.group, tuity.group);

  E.root.add(g);
  return { credenza: { group: g, topY: H, doors, drawer: dr, toggleDoor, toggleDrawer }, meh, coffee, tuity };
}

// ---------------------------------------------------------------------------------------------------------
// cabinet on the south wall (storyboard panel 3) + photo of Chad + the trophy
// ---------------------------------------------------------------------------------------------------------
const texLoader = new THREE.TextureLoader();
function loadPhoto(url) {
  return new Promise((res) => texLoader.load(url, (tx) => { tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; res(tx); }, undefined, () => res(null)));
}

function buildCabinet(E, chadTex) {
  const { L, interact, ui, audio, fx } = E;
  const CB = L.CABINET, g = T.group('cabinet');
  g.position.set(CB.x, 0, CB.z);
  g.rotation.y = PI; // faces north into the room; local +x -> world -x
  const W = CB.w, D = CB.d, H = CB.h;
  const wood = woodMat(C.cabinet, { planks: 3, seed: 41 }), woodV = woodMat(C.cabinet, { planks: 3, seed: 42, vertical: true });
  const panelM = woodMat('#b97a45', { planks: 2, seed: 43, vertical: true }), topM = woodMat(C.cabinetTop, { planks: 3, seed: 44 });
  const inM = solid('#74471f'), metal = solid('#7d6c5b');
  const CW = W - 0.06, CD = D - 0.05, t = 0.026, y0 = 0.07, y1 = H - 0.045, floorY = y0 + t, railY = 0.565;

  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(T.at(T.box(0.065, y0 + 0.012, 0.065, wood, 0.012), sx * (CW / 2 - 0.045), (y0 + 0.012) / 2, sz * (CD / 2 - 0.04)));
  g.add(T.at(T.box(CW - t * 2, t, CD, wood), 0, y0 + t / 2, 0), T.at(T.box(CW - t * 2, 0.012, CD, wood), 0, y1 - 0.006, 0));
  for (const sx of [-1, 1]) g.add(T.at(T.box(t, y1 - y0, CD, woodV), sx * (CW / 2 - t / 2), (y0 + y1) / 2, 0));
  g.add(T.at(T.box(CW - t * 2, y1 - y0, 0.016, inM), 0, (y0 + y1) / 2, -CD / 2 + 0.008));
  g.add(T.at(slab(W, D, 0.045, 0.03, topM, { bevel: 0.012 }), 0, H - 0.0225, 0));
  g.add(T.at(T.box(CW - t * 2, 0.022, CD - 0.004, wood), 0, railY, 0));
  g.add(T.at(T.box(CW - t * 2, 0.018, CD - 0.07, wood), 0, 0.32, -0.025));
  g.add(T.at(T.box(0.03, railY - y0 - 0.02, 0.03, woodV), 0, (railY + y0) / 2, CD / 2 - 0.016)); // centre stile behind the doors
  g.add(T.at(T.box(CW - t * 2, 0.05, 0.018, wood), 0, railY + 0.002, CD / 2 - 0.0095));        // face rail between doors and drawer

  const dr = mkDrawer(CW - 0.012, 0.166, 0.33, wood, inM, metal, 0.25);
  dr.group.position.set(0, (railY + 0.011 + y1) / 2 + 0.001, CD / 2); dr.z0 = CD / 2;
  g.add(dr.group);
  const toggleDrawer = (open = !dr.open) => slideDrawer(E, dr, open);
  interact.add(dr.group, { id: 'cabinet-drawer', label: 'Drawer', hint: () => (dr.open ? 'Shut it' : 'Slide it out'), onClick: () => toggleDrawer() });
  // drawer contents: sticky pads, markers, the eternal to-do list
  const fy = dr.floorY;
  [[PAL.sticky, -0.3, -0.1], ['#f4a6b7', -0.2, -0.16], ['#a8dba8', -0.31, -0.22]].forEach(([col, x, z], i) => dr.group.add(T.at(T.box(0.075, 0.016, 0.075, solid(col)), x, fy + 0.008, z, 0, i * 0.4, 0)));
  [PAL.red, PAL.blue, PAL.green].forEach((col, i) => { const m = T.cyl(0.008, 0.008, 0.12, solid(col), 10); m.rotation.set(PI / 2, 0, 0.2 + i * 0.25); m.position.set(0.24 + i * 0.03, fy + 0.008, -0.12 - i * 0.03); dr.group.add(m); });
  dr.group.add(T.at(labelPlane(0.16, 0.2, { w: 320, h: 400, bg: '#fbf6e6', size: 44, align: 'left', lines: ['TO DO:', '[x] everything', '[  ] the rest', '[  ] sleep'], key: 'furn-note-todo' }), 0.0, fy + 0.002, -0.16, -PI / 2, 0, -0.12));

  const DW = CW / 2 - 0.004 - 0.003, DH = railY - 0.011 - y0 - 0.008, doorY = y0 + 0.004 + DH / 2;
  const doors = [-1, 1].map((side) => {
    const d = mkDoor(DW, DH, side, woodV, panelM, metal);
    d.hinge.position.set(side * (CW / 2 - 0.004), doorY, CD / 2);
    g.add(d.hinge);
    return d;
  });
  const toggleDoor = (i, open = !doors[i].open) => swingDoor(E, doors[i], open, 1.75);
  doors.forEach((d, i) => interact.add(d.hinge, {
    id: i ? 'cabinet-door-r' : 'cabinet-door-l', label: 'Cabinet door', hint: () => (d.open ? 'Close it' : 'Have a look'), onClick: () => toggleDoor(i),
  }));

  // contents. Upper shelf: a jar of acorns (CK-095) and a board game nobody survives (CK-104).
  const jar = T.group('acorn-jar');
  jar.position.set(-0.23, 0.329, 0.0);
  const jGlass = T.lathe([[0.02, 0.002], [0.052, 0.006], [0.056, 0.03], [0.056, 0.105], [0.04, 0.125], [0.04, 0.14]], T.glass('#e4f3f6', 0.26), 20);
  T.noOutline(jGlass); jGlass.userData.noShadow = true;
  const ar = T.rng(19), nuts = [], caps = [];
  for (let i = 0; i < 16; i++) {
    const a = ar() * TAU, rad = ar() * 0.036, y = 0.016 + Math.floor(i / 4) * 0.021 + ar() * 0.006;
    const n = new THREE.SphereGeometry(0.0125, 8, 6); n.scale(1, 1.25, 1); n.rotateZ((ar() - 0.5) * 1.4); n.translate(Math.cos(a) * rad, y, Math.sin(a) * rad);
    const c2 = new THREE.SphereGeometry(0.0115, 8, 4, 0, TAU, 0, PI / 2); c2.rotateZ((ar() - 0.5) * 1.4); c2.translate(Math.cos(a) * rad, y + 0.008, Math.sin(a) * rad);
    nuts.push(n); caps.push(c2);
  }
  jar.add(jGlass, merged(nuts, solid('#b07a3c')), merged(caps, solid('#6e4a26')), T.at(T.cyl(0.043, 0.04, 0.02, solid(C.cork), 16), 0, 0.148, 0));
  jar.add(T.at(labelPlane(0.07, 0.04, { w: 280, h: 160, bg: '#fbf6e6', size: 50, lines: ['squirrel', 'payroll'], key: 'furn-jar-label' }), 0, 0.07, 0.0572));
  g.add(jar);
  interact.add(jar, { id: 'cabinet-acorns', label: 'Jar of acorns', hint: 'Squirrel Wrangler operating budget', enabled: () => doors[0].open,
    onClick: () => { audio.sfx('f.rustle'); wobble(jar, 'z', 0.14, 0, 0.8); gsap.delayedCall(0.35, () => ui.showProject('CK-095')); } });
  const octo = T.group('octotetris-box');
  octo.position.set(0.22, 0.329, -0.01); octo.rotation.y = 0.08;
  const lidTex = T.canvasTex(384, 256, (c, w, h) => {
    c.fillStyle = '#2d2a4a'; c.fillRect(0, 0, w, h);
    const cols = ['#e0563b', '#3b7de0', '#c08a2e', '#2e9c6a', '#6b5be0', '#3aa7b5', '#d1478f', '#f2c230'];
    const r = T.rng(8);
    for (let i = 0; i < 8; i++) { c.fillStyle = cols[i]; const x = 24 + i * 43, y = 150 + Math.floor(r() * 3) * 22; c.fillRect(x, y, 20, 20); c.fillRect(x, y + 22, 20, 20); c.fillRect(x + (i % 2 ? 22 : -22), y + 22, 20, 20); }
    c.fillStyle = C.cream; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `70px ${HAND}`; c.fillText('OctoTetris', w / 2, 62);
    c.font = `28px ${HAND}`; c.fillText('four edges. zero mercy.', w / 2, 112);
  }, { key: 'furn-octo-lid' });
  const ob = solid('#2d2a4a');
  octo.add(T.at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.2), [ob, ob, T.toon('#ffffff', { map: lidTex }), ob, T.toon('#ffffff', { map: T.cardTex({ w: 480, h: 80, bg: '#2d2a4a', color: C.cream, size: 56, text: 'OctoTetris', key: 'furn-octo-side' }) }), ob]), 0, 0.025, 0));
  octo.add(T.at(T.box(0.304, 0.012, 0.204, solid('#3a3663')), 0, 0.043, 0));
  g.add(octo);
  interact.add(octo, { id: 'cabinet-octotetris', label: 'OctoTetris', hint: 'Tetris, from four sides at once', enabled: () => doors[1].open,
    onClick: () => { audio.sfx('f.clack'); squash(octo, 0.2, 0.5); gsap.delayedCall(0.35, () => ui.showProject('CK-104')); } });
  // lower shelf: paperwork and a shoebox of cables (decor)
  ['#e3c58e', '#d8b97e', '#ecd3a0', '#d9b06c'].forEach((col, i) => g.add(T.at(T.box(0.24, 0.012, 0.31, solid(col)), -0.22 + (i % 2) * 0.012, floorY + 0.006 + i * 0.0125, -0.01, 0, (i - 1.5) * 0.07, 0)));
  g.add(T.at(labelPlane(0.12, 0.05, { w: 300, h: 128, bg: '#fbf6e6', size: 46, lines: ['Paperwork Kit'], key: 'furn-folder-label' }), -0.22, floorY + 0.0505, 0.05, -PI / 2, 0, 0.1));
  g.add(T.at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.2), [cbM(), cbM(), solid('#8a6a40'), cbM(), T.toon('#ffffff', { map: T.cardTex({ w: 420, h: 180, bg: C.cardboard, size: 60, lines: ['CABLES, misc.'], key: 'furn-box-cables' }) }), cbM()]), 0.22, floorY + 0.065, -0.02));

  // --- on top: photo of Chad ---
  const frameM = woodMat(C.frame, { planks: 2, seed: 46 });
  const photo = T.group('chad-photo'), pNode = T.group('chad-photo-node');
  if (chadTex) { chadTex.repeat.set(0.765, 1); chadTex.offset.set(0.1175, 0); }
  const photoMat = chadTex ? T.flat('#f1ebdf', { map: chadTex })
    : T.toon('#ffffff', { map: T.cardTex({ w: 260, h: 340, bg: '#f4ead2', size: 44, lines: ['Chad', '(artist unavailable)'], key: 'furn-chad-fallback' }) });
  pNode.add(T.at(T.box(0.2, 0.26, 0.02, frameM, 0.007), 0, 0.13, 0));
  pNode.add(T.at(T.plane(0.166, 0.226, solid('#f7efdc')), 0, 0.13, 0.0103), T.at(T.plane(0.13, 0.17, photoMat), 0, 0.134, 0.0108));
  pNode.add(T.at(T.box(0.035, 0.2, 0.006, solid(C.frameDark)), 0, 0.094, -0.04, 0.42, 0, 0));
  pNode.rotation.x = -0.2;
  photo.add(pNode);
  photo.position.set(0.24, H, -0.02); photo.rotation.y = 0.2;
  g.add(photo);
  function look() {
    audio.sfx('f.clack');
    hop(pNode, 0.05, { dur: 0.3 });
    ui.toast('That is Chad. He built everything in here.');
    gsap.delayedCall(0.9, () => ui.showIndex());
    return true;
  }
  interact.add(photo, { id: 'chad-photo', label: 'Photo of Chad', hint: 'See everything he has built', onClick: look });

  // --- on top: the trophy ---
  const trophy = T.group('trophy'), tNode = T.group('trophy-node');
  const gold = T.toon(C.gold, { steps: 4 });
  tNode.add(T.at(T.box(0.085, 0.03, 0.085, woodMat(PAL.woodDark, { planks: 2, seed: 47 }), 0.006), 0, 0.015, 0));
  tNode.add(T.at(labelPlane(0.066, 0.018, { w: 300, h: 82, bg: C.gold, size: 44, text: '3 GITHUB STARS', key: 'furn-trophy-plaque' }), 0, 0.015, 0.0431));
  tNode.add(T.lathe([[0, 0.03], [0.028, 0.03], [0.03, 0.037], [0.013, 0.046], [0.009, 0.075], [0.014, 0.083], [0.034, 0.1], [0.046, 0.13], [0.05, 0.166], [0.053, 0.172], [0.047, 0.172], [0.043, 0.136], [0.03, 0.11], [0, 0.102]], gold, 28));
  for (const sx of [-1, 1]) { const hg = new THREE.TorusGeometry(0.021, 0.005, 8, 16, PI); hg.rotateZ(sx > 0 ? -PI / 2 : PI / 2); tNode.add(T.at(new THREE.Mesh(hg, gold), sx * 0.046, 0.137, 0)); }
  trophy.add(tNode);
  trophy.position.set(-0.23, H, -0.03); trophy.rotation.y = -0.15;
  g.add(trophy);
  const TROPHY = ['Awarded for three GitHub stars on chad code. Framing the screenshot was next.', 'Three stars. Count them. It will not take long.', 'The engraving cost more than the marketing budget.'];
  const ts = { n: 0, busy: false };
  const tPos = new THREE.Vector3();
  E.after.push(() => tPos.copy(worldOf(E, trophy, 0, 0.17, 0)));
  function celebrate() {
    if (ts.busy) return false;
    ts.busy = true;
    audio.sfx('f.twinkle');
    hop(tNode, 0.12, { spin: TAU, dur: 0.46, onLand: () => audio.sfx('f.clack') }).add(() => { tNode.rotation.y = 0; ts.busy = false; });
    fx.burst('star', tPos.x, tPos.y, tPos.z, 7, 0.055, 0.35);
    ui.toast(TROPHY[ts.n++ % TROPHY.length]);
    return true;
  }
  interact.add(trophy, { id: 'trophy', label: 'Trophy', hint: 'Admire the achievement', onClick: celebrate });

  E.root.add(g);
  return { cabinet: { group: g, topY: H, doors, drawer: dr, toggleDoor, toggleDrawer }, photo: { group: photo, look }, trophy: { group: trophy, celebrate, state: ts } };
}
function cbM() { return solid(C.cardboard); }

// ---------------------------------------------------------------------------------------------------------
// wall frames
// ---------------------------------------------------------------------------------------------------------
/** Hanging picture frame that swings from a nail at its top centre. Faces local +z. Returns { root, swing }. */
function mkFrame(W, H, artMat, { bar = 0.06, dep = 0.04, seed = 50 } = {}) {
  const root = T.group('frame'), swing = T.group('frame-swing');
  const m = woodMat(C.frame, { planks: 2, seed }), mV = woodMat(C.frame, { planks: 2, seed: seed + 1, vertical: true }), lip = solid(C.frameDark);
  swing.position.y = H / 2;
  const cy = -H / 2;
  swing.add(T.at(T.box(W - 0.02, H - 0.02, 0.008, lip), 0, cy, -dep / 2 + 0.004));
  swing.add(T.at(T.box(W, bar, dep, m, 0.008), 0, cy + H / 2 - bar / 2, 0), T.at(T.box(W, bar, dep, m, 0.008), 0, cy - H / 2 + bar / 2, 0));
  for (const sx of [-1, 1]) swing.add(T.at(T.box(bar, H - bar * 2 + 0.004, dep, mV, 0.008), sx * (W / 2 - bar / 2), cy, 0));
  const iw = W - bar * 2, ih = H - bar * 2;
  for (const sy of [-1, 1]) swing.add(T.at(T.box(iw, 0.011, dep * 0.6, lip), 0, cy + sy * (ih / 2 - 0.0055), -dep * 0.1));
  for (const sx of [-1, 1]) swing.add(T.at(T.box(0.011, ih - 0.02, dep * 0.6, lip), sx * (iw / 2 - 0.0055), cy, -dep * 0.1));
  swing.add(T.at(T.plane(iw - 0.02, ih - 0.02, artMat), 0, cy, -dep * 0.12));
  const nail = T.cyl(0.006, 0.006, 0.03, solid(PAL.steelDark), 8); nail.rotation.x = PI / 2; nail.position.set(0, H / 2 + 0.014, 0);
  root.add(swing, nail);
  return { root, swing };
}

function buildFrames(E, catTex) {
  const { L, interact, audio, ui } = E;
  // --- the stick figure above the couch (storyboard panels 2 + 3) ---
  const stickTex = T.canvasTex(512, 660, (c, w, h) => {
    const r = T.rng(64);
    c.fillStyle = '#f6ecd4'; c.fillRect(0, 0, w, h);                       // pale mat
    const m = 44;
    c.fillStyle = '#eef3ee'; c.fillRect(m, m, w - m * 2, h - m * 2);       // paper behind glass
    const sky = c.createLinearGradient(0, m, w, h - m);
    sky.addColorStop(0, 'rgba(160,205,225,0.3)'); sky.addColorStop(0.55, 'rgba(255,255,255,0)'); sky.addColorStop(1, 'rgba(160,205,225,0.2)');
    c.fillStyle = sky; c.fillRect(m, m, w - m * 2, h - m * 2);
    c.save(); c.beginPath(); c.rect(m, m, w - m * 2, h - m * 2); c.clip();  // glass streaks
    c.fillStyle = 'rgba(255,255,255,0.6)';
    for (const [x, wd] of [[90, 46], [160, 16], [360, 30]]) { c.beginPath(); c.moveTo(x, m); c.lineTo(x + wd, m); c.lineTo(x + wd - 190, h - m); c.lineTo(x - 190, h - m); c.closePath(); c.fill(); }
    c.restore();
    c.strokeStyle = 'rgba(58,38,24,0.4)'; c.lineWidth = 3; c.strokeRect(m, m, w - m * 2, h - m * 2);
    c.strokeStyle = PAL.ink; c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
    const cx = w / 2, hy = 190;
    c.beginPath(); for (let k = 0; k <= 26; k++) { const a = (k / 26) * TAU + 0.3, rad = 46 + (r() - 0.5) * 3; c.lineTo(cx + Math.cos(a) * rad, hy + Math.sin(a) * rad); } c.stroke();
    scribble(c, [[cx, hy + 47], [cx + 2, hy + 150], [cx, hy + 232]], 3, r);       // body
    scribble(c, [[cx - 104, hy + 64], [cx - 50, hy + 98], [cx, hy + 104]], 3, r); // arms out
    scribble(c, [[cx, hy + 104], [cx + 52, hy + 96], [cx + 106, hy + 60]], 3, r);
    scribble(c, [[cx, hy + 232], [cx - 34, hy + 300], [cx - 64, hy + 372]], 3, r); // legs
    scribble(c, [[cx, hy + 232], [cx + 30, hy + 304], [cx + 62, hy + 370]], 3, r);
    c.fillStyle = 'rgba(58,38,24,0.55)'; c.font = `26px ${HAND}`; c.textAlign = 'right'; c.fillText('self portrait, 1 of 1', w - m - 14, h - m - 16);
  }, { key: 'furn-stick-art' });
  const SF = L.STICK_FRAME;
  const stick = mkFrame(0.74, 0.94, T.toon('#ffffff', { map: stickTex }), { bar: 0.062, dep: 0.04, seed: 50 });
  stick.root.position.set(SF.x, SF.y, SF.z);
  stick.root.rotation.y = PI / 2; // faces +x
  stick.swing.rotation.z = 0.012;
  E.root.add(stick.root);
  const ss = { crooked: false, knocks: 0 };
  function knock() {
    ss.crooked = !ss.crooked; ss.knocks++;
    gsap.killTweensOf(stick.swing.rotation);
    if (ss.crooked) {
      audio.sfx('creak'); audio.sfx('f.clack');
      gsap.to(stick.swing.rotation, { z: ss.knocks % 4 === 1 ? -0.2 : 0.17, duration: 1.5, ease: 'elastic.out(1.5, 0.26)' });
      if (ss.knocks === 1) ui.toast('Great. Now that is going to bother everyone.');
    } else {
      audio.sfx('tick');
      gsap.to(stick.swing.rotation, { z: 0.012, duration: 1.0, ease: 'elastic.out(1.1, 0.34)' });
    }
    return ss.crooked;
  }
  interact.add(stick.root, { id: 'stick-frame', label: 'Self portrait', hint: () => (ss.crooked ? 'Straighten it' : 'Knock it crooked'), onClick: knock });

  // --- the cat photo by the door ---
  const CF = L.CAT_FRAME;
  if (catTex) { catTex.repeat.set(1, 0.74); catTex.offset.set(0, 0.2); }
  const catArt = catTex ? T.flat('#efe9dc', { map: catTex })
    : T.toon('#ffffff', { map: T.cardTex({ w: 300, h: 400, bg: '#f4ead2', size: 50, lines: ['the cat', '(camera shy)'], key: 'furn-cat-fallback' }) });
  const catF = mkFrame(0.46, 0.6, solid('#f7efdc'), { bar: 0.05, dep: 0.036, seed: 54 });
  catF.swing.add(T.at(T.plane(0.29, 0.385, catArt), 0, -0.3, 0.0015)); // photo inside a cream mat
  catF.root.position.set(CF.x, CF.y, CF.z);
  catF.root.rotation.y = PI; // faces -z
  catF.swing.rotation.z = -0.014;
  E.root.add(catF.root);
  function meow() {
    audio.sfx('meow');
    wobble(catF.swing, 'z', 0.09, -0.014, 1.1);
    return true;
  }
  interact.add(catF.root, { id: 'cat-frame', label: 'Photo of the cat', hint: 'Say hello', onClick: meow });
  return { stickFrame: { group: stick.root, knock, state: ss }, catFrame: { group: catF.root, meow } };
}

// ---------------------------------------------------------------------------------------------------------
// the plant
// ---------------------------------------------------------------------------------------------------------
function buildPlant(E) {
  const { L, interact, audio } = E;
  const g = T.group('plant');
  g.position.set(L.PLANT.x, 0, L.PLANT.z);
  const potM = solid(PAL.pot, { steps: 4 });
  g.add(T.lathe([[0, 0], [0.125, 0], [0.14, 0.012], [0.165, 0.12], [0.19, 0.27], [0.205, 0.3], [0.207, 0.33], [0.196, 0.34], [0.176, 0.335], [0.17, 0.3], [0, 0.3]], potM, 30));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 8, 36), potM); rim.rotation.x = PI / 2; rim.position.y = 0.318;
  g.add(rim, T.at(T.cyl(0.172, 0.172, 0.01, solid('#4a3222'), 24), 0, 0.303, 0));
  g.add(T.at(T.cyl(0.15, 0.16, 0.012, solid('#2d2f36'), 24), 0, 0.006, 0)); // saucer foot
  const bark = solid(C.bark);
  const top = [-0.19, 1.14, -0.05];
  g.add(tube([[0, 0.3, 0], [0.025, 0.55, 0.01], [-0.05, 0.82, -0.02], [-0.15, 1.02, -0.04], top], 0.021, bark, 28, 8));
  const leafTex = T.canvasTex(256, 256, (c, w, h) => {   // soft painted dabs: reads as foliage, not camouflage
    const r = T.rng(90);
    c.fillStyle = '#82b55a'; c.fillRect(0, 0, w, h);
    const dab = (x, y, a, len, fill) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { c.save(); c.translate(x + ox, y + oy); c.rotate(a); c.fillStyle = fill; c.beginPath(); c.moveTo(-len, 0); c.quadraticCurveTo(0, -len * 0.62, len, 0); c.quadraticCurveTo(0, len * 0.62, -len, 0); c.fill(); c.restore(); } };
    for (let i = 0; i < 70; i++) dab(r() * w, r() * h, r() * PI, 13 + r() * 9, r() > 0.5 ? 'rgba(104,156,70,0.5)' : 'rgba(160,206,112,0.5)');
    for (let i = 0; i < 26; i++) dab(r() * w, r() * h, r() * PI, 8 + r() * 6, 'rgba(196,228,140,0.55)');
  }, { key: 'furn-leaf2', repeat: [2, 2] });
  const leafM = T.toon('#ffffff', { map: leafTex, steps: 3 }), leafD = T.toon('#e6f1d6', { map: leafTex, steps: 3 });
  const canopy = T.group('canopy');
  canopy.position.set(top[0], top[1], top[2]);
  const MASSES = [[0, 0.26, 0, 0.23], [-0.17, 0.16, 0.08, 0.165], [0.16, 0.18, -0.04, 0.165], [0.02, 0.45, 0.02, 0.185], [-0.1, 0.36, -0.14, 0.15], [0.1, 0.33, 0.14, 0.155], [-0.02, 0.1, 0.03, 0.14], [0.12, 0.04, 0.1, 0.1], [-0.15, 0.02, -0.08, 0.095]];
  MASSES.forEach(([x, y, z, r], i) => {
    const m = new THREE.Mesh(lumpGeo(r, 0.05, 6.5, i * 1.7 + 1), i % 3 === 2 ? leafD : leafM);
    m.position.set(x, y, z); m.rotation.set(i * 0.7, i * 1.3, 0);
    canopy.add(m);
  });
  // loose leaves poking out of the masses so the silhouette reads as foliage
  const lr = T.rng(133), sprigs = [[], []];
  MASSES.forEach(([x, y, z, r], i) => {
    const n = Math.round(6 + r * 50);
    for (let k = 0; k < n; k++) {
      const u = lr() * 2 - 1, a = lr() * TAU, q = Math.sqrt(1 - u * u);
      const nx = q * Math.cos(a), ny = u * 0.8 + 0.2, nz = q * Math.sin(a), nl = Math.hypot(nx, ny, nz);
      const len = 0.042 + lr() * 0.03;
      const leaf = new THREE.SphereGeometry(1, 10, 6);
      leaf.scale(len * 0.46, len * 0.16, len); leaf.translate(0, 0, len * 0.5);        // a fat little leaf pointing +z
      const N = new THREE.Vector3(nx / nl, ny / nl, nz / nl);
      const Tn = new THREE.Vector3(lr() - 0.5, -0.35 - lr() * 0.5, lr() - 0.5);              // tangent, biased to droop
      Tn.addScaledVector(N, -Tn.dot(N)).normalize();
      const Zd = Tn.clone().addScaledVector(N, 0.38 + lr() * 0.3).normalize();                   // leaf axis: mostly along the surface, tip lifted
      const Yd = N.clone().addScaledVector(Zd, -N.dot(Zd)).normalize();
      leaf.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Yd, Zd), Yd, Zd));
      leaf.translate(x + (nx / nl) * r * 0.9, y + (ny / nl) * r * 0.9, z + (nz / nl) * r * 0.9);
      sprigs[(i + k) % 2].push(leaf);
    }
  });
  canopy.add(merged(sprigs[0], solid('#93c468')), merged(sprigs[1], solid('#6fa64c')));
  for (const [x, y, z] of [[0.12, 0.04, 0.1], [-0.15, 0.02, -0.08], [0.0, 0.14, 0]]) canopy.add(limb([0, -0.03, 0], [x * 0.85, y, z * 0.85], 0.011, bark));
  g.add(canopy);

  // falling leaves (pooled, fade out on the floor)
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.04); leafShape.quadraticCurveTo(0.03, -0.012, 0, 0.045); leafShape.quadraticCurveTo(-0.03, -0.012, 0, -0.04);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 6);
  const leaves = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(leafGeo, new THREE.MeshBasicMaterial({ color: i % 2 ? C.leaf : C.leafLight, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false; m.userData.noShadow = true; T.noOutline(m);
    E.root.add(m);
    leaves.push({ m, on: false, t: 0, life: 3.2, x: 0, y: 0, z: 0, ph: 0, dx: 0, dz: 0 });
  }
  const cPos = new THREE.Vector3();
  E.after.push(() => cPos.copy(worldOf(E, canopy, 0, 0.2, 0)));
  const st = { rustles: 0, shake: 0 };
  function dropLeaf() {
    const lf = leaves.find((q) => !q.on) || leaves[0];
    lf.on = true; lf.t = 0; lf.life = 2.8 + Math.random() * 0.9; lf.ph = Math.random() * TAU;
    lf.x = cPos.x - 0.12 - Math.random() * 0.2; lf.y = cPos.y - 0.1 + Math.random() * 0.2; lf.z = cPos.z - 0.1 - Math.random() * 0.22;
    lf.dx = -0.05 - Math.random() * 0.08; lf.dz = -0.03 - Math.random() * 0.08;
    lf.m.visible = true;
  }
  E.ticks.push((dt, t) => {
    canopy.rotation.z = Math.sin(t * 0.7) * 0.016 + Math.sin(t * 23) * 0.05 * st.shake;
    canopy.rotation.x = Math.sin(t * 0.53 + 1) * 0.012 + Math.cos(t * 19) * 0.04 * st.shake;
    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i];
      if (!lf.on) continue;
      lf.t += dt;
      const u = lf.t / lf.life;
      if (u >= 1) { lf.on = false; lf.m.visible = false; continue; }
      const fall = Math.min(1, u / 0.78);                 // lands at 78% of its life, then fades on the floor
      const y = lf.y + (0.012 - lf.y) * (fall * fall * 0.55 + fall * 0.45);
      const sway = (1 - fall) * 0.11;
      lf.m.position.set(lf.x + lf.dx * lf.t + Math.sin(lf.ph + lf.t * 3.3) * sway, y, lf.z + lf.dz * lf.t + Math.cos(lf.ph + lf.t * 2.4) * sway);
      if (fall < 1) lf.m.rotation.set(Math.sin(lf.ph + lf.t * 3.3) * 0.9 - 0.6, lf.ph + lf.t * 1.7, Math.cos(lf.ph + lf.t * 2.9) * 0.7);
      else lf.m.rotation.set(-PI / 2, 0, lf.ph);
      lf.m.material.opacity = Math.min(1, u * 8) * Math.min(1, (1 - u) / 0.16);
    }
  });
  const LINES = { 3: 'It is a real plant. It survives on neglect and window light.', 8: 'Eight shakes. You are raking those up.' };
  function rustle() {
    st.rustles++;
    audio.sfx('f.rustle');
    gsap.fromTo(st, { shake: 1 }, { shake: 0, duration: 0.9, ease: 'power2.out', overwrite: true });
    squash(canopy, 0.07, 0.8);
    dropLeaf(); if (st.rustles % 3 === 0) gsap.delayedCall(0.25, dropLeaf);
    if (LINES[st.rustles]) E.ui.toast(LINES[st.rustles]);
    return true;
  }
  interact.add(g, { id: 'plant', label: 'Plant', hint: 'Give it a shake', onClick: rustle });
  E.root.add(g);
  return { group: g, rustle, state: st };
}

// ---------------------------------------------------------------------------------------------------------
// the shelf: real works as hand-lettered spines
// ---------------------------------------------------------------------------------------------------------
const SHELF_BOOKS = [
  // top shelf
  [['CK-001', 'ConversaTrait', 0.064, 0.275], ['CK-003', 'SharkSale', 0.056, 0.25], ['CK-026', 'SharkLeads', 0.046, 0.235], ['CK-005', 'OSiris Agent OS', 0.052, 0.262],
    ['CK-007', 'chad code', 0.044, 0.222], ['CK-019', 'Slop Cop', 0.042, 0.243], ['CK-036', 'Chadobe Keithrobat', 0.052, 0.255]],
  // lower shelf
  [['CK-060', 'Fortuity Plus', 0.06, 0.262], ['CK-059', 'Atlas', 0.05, 0.275], ['CK-050', 'Fleet Self-Defense', 0.056, 0.246], ['CK-028', 'SecondLog', 0.042, 0.222],
    ['CK-043', 'my name sucks .com', 0.05, 0.252], ['CK-099', 'goBrr / BrrOS', 0.042, 0.214], ['CK-104', 'OctoTetris', 0.046, 0.232]],
];

function buildShelf(E) {
  const { L, interact, audio, ui, bus, byId } = E;
  const g = T.group('shelf');
  const Z0 = 1.78, Z1 = 2.9, LEN = Z1 - Z0, DEPTH = 0.24, XW = L.ROOM.x1, XC = XW - DEPTH / 2, TOPS = [1.5, 1.05];
  const boardM = woodMat(C.shelf, { planks: 2, seed: 61 }), brM = solid(C.bracket), brassM = T.toon(C.gold, { steps: 4 });
  const pagesFor = (col) => T.canvasTex(64, 64, (c, w) => {
    c.fillStyle = col; c.fillRect(0, 0, w, w);
    c.fillStyle = '#f6eeda'; c.fillRect(5, 6, w, w - 12);
    c.strokeStyle = 'rgba(120,90,50,0.35)'; c.lineWidth = 1;
    for (let y = 10; y < w - 8; y += 4) { c.beginPath(); c.moveTo(6, y); c.lineTo(w, y); c.stroke(); }
  }, { key: `furn-pages:${col}` });
  const books = new Map();
  let open = null;
  const r = T.rng(303);

  TOPS.forEach((topY, si) => {
    const board = T.box(DEPTH, 0.036, LEN, boardM, 0.008);
    board.position.set(XC, topY - 0.018, (Z0 + Z1) / 2);
    g.add(board);
    for (const z of [Z0 + 0.14, Z1 - 0.14]) {   // brackets: wall plate, arm, a quarter-round brace and a scroll at its tip
      g.add(T.at(T.box(0.2, 0.014, 0.034, brM, 0.004), XW - 0.105, topY - 0.043, z), T.at(T.box(0.014, 0.19, 0.034, brM, 0.004), XW - 0.011, topY - 0.125, z));
      const brace = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.0085, 8, 20, PI / 2), brM);
      brace.rotation.z = PI; brace.position.set(XW - 0.016, topY - 0.05, z);
      const curl = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0065, 8, 16, PI * 1.5), brM);
      curl.rotation.z = PI * 0.5; curl.position.set(XW - 0.165, topY - 0.069, z);
      g.add(brace, curl);
      for (const dy of [-0.07, -0.19]) { const sc = T.cyl(0.007, 0.007, 0.006, brassM, 10); sc.rotation.z = PI / 2; sc.position.set(XW - 0.02, topY + dy, z); g.add(sc); }
    }
    let z = Z0 + (si ? 0.3 : 0.07);
    SHELF_BOOKS[si].forEach(([id, short, th, h], bi) => {
      const p = byId[id];
      const col = p?.color || '#b9773c';
      const depth = 0.155 + r() * 0.02;
      const cov = solid(col);
      const spine = T.toon('#ffffff', { map: spineTex(`furn-spine-${id}`, 96, 440, col, short, { size: 50, foot: id.replace('CK-', '') }) });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(depth, h, th), [cov, spine, T.toon('#ffffff', { map: pagesFor(col) }), cov, cov, cov]);
      const node = T.group(`book-${id}`);
      const x0 = XW - DEPTH + 0.016 + r() * 0.016 + depth / 2;
      mesh.position.y = h / 2;
      node.add(mesh);
      node.position.set(x0, topY, z + th / 2);
      const last = si === 1 && bi === SHELF_BOOKS[si].length - 1;
      if (last) { node.rotation.x = 0.2; node.position.z += 0.022; }   // the last one leans on the bookend
      else node.rotation.y = (r() - 0.5) * 0.05;
      z += th + 0.003 + (last ? 0.03 : 0);
      g.add(node);
      const b = { id, node, x0, name: p?.name || short };
      books.set(id, b);
      interact.add(node, { id: `book-${id}`, label: b.name, hint: 'Pull it off the shelf', onClick: () => pull(id) });
    });
    // bookend after the last book
    const be = T.group('bookend');
    be.position.set(XC - 0.02, topY, z + (si ? 0.05 : 0.012));
    be.add(T.at(T.box(0.11, 0.008, 0.09, brM), 0, 0.004, 0.04), T.at(T.box(0.11, 0.15, 0.01, brM, 0.003), 0, 0.075, 0));
    be.add(T.at(T.sphere(0.02, T.toon(C.gold, { steps: 4 }), 12, 10), 0, 0.17, 0), T.at(T.cyl(0.012, 0.018, 0.016, T.toon(C.gold, { steps: 4 }), 12), 0, 0.152, 0));
    g.add(be);
  });

  function pull(id) {
    const b = books.get(id);
    if (!b) return false;
    if (open && open !== b) putBack(open);
    open = b;
    audio.sfx('paper'); audio.sfx('f.clack');
    gsap.killTweensOf(b.node.position); gsap.killTweensOf(b.node.rotation);
    gsap.to(b.node.position, { x: b.x0 - 0.1, duration: 0.42, ease: 'back.out(1.8)' });
    gsap.to(b.node.rotation, { z: 0.28, duration: 0.5, ease: 'back.out(2.2)' });
    gsap.delayedCall(0.4, () => { if (open === b) ui.showProject(id); });
    return true;
  }
  function putBack(b) {
    gsap.killTweensOf(b.node.position); gsap.killTweensOf(b.node.rotation);
    gsap.to(b.node.position, { x: b.x0, duration: 0.3, ease: 'power2.in', onComplete: () => audio.sfx('f.shut') });
    gsap.to(b.node.rotation, { z: 0, duration: 0.3, ease: 'power2.in' });
    if (open === b) open = null;
  }
  bus.on('modal', (isOpen) => { if (!isOpen && open) putBack(open); });

  // --- rubber duck (top shelf): the senior reviewer ---
  const duck = T.group('rubber-duck'), dNode = T.group('duck-node');
  const dm = solid(C.duck);
  const dBody = T.sphere(1, dm, 20, 14); dBody.scale.set(0.05, 0.04, 0.062); dBody.position.y = 0.04;
  const dTail = T.sphere(1, dm, 12, 10); dTail.scale.set(0.022, 0.018, 0.03); dTail.position.set(0, 0.058, -0.052); dTail.rotation.x = -0.6;
  const dHead = T.sphere(0.032, dm, 18, 12); dHead.position.set(0, 0.088, 0.036);
  const beak = T.sphere(1, solid(C.beak), 12, 8); beak.scale.set(0.018, 0.008, 0.02); beak.position.set(0, 0.083, 0.068);
  dNode.add(dBody, dTail, dHead, beak);
  for (const sx of [-1, 1]) dNode.add(T.at(T.sphere(0.0048, solid('#2b1a10'), 8, 6), sx * 0.014, 0.096, 0.063));
  for (const sx of [-1, 1]) { const wing = T.sphere(1, solid('#e6b528'), 12, 8); wing.scale.set(0.012, 0.022, 0.034); wing.position.set(sx * 0.047, 0.045, -0.004); dNode.add(wing); }
  duck.add(dNode);
  duck.position.set(XC - 0.01, TOPS[0], 2.52); duck.rotation.y = -PI / 2 + 0.45; // looking out into the room
  g.add(duck);
  const DUCK = ['The duck has reviewed your code. The duck has notes.', 'Explain the bug to the duck. Slowly.', 'The duck was right. The duck is always right.', 'Squeak. (That means "did you try reading the error?")'];
  const ds = { n: 0 };
  function squeak() {
    audio.sfx('f.quack');
    squash(dNode, 0.38, 0.8);
    ui.toast(DUCK[ds.n++ % DUCK.length]);
    return true;
  }
  interact.add(duck, { id: 'rubber-duck', label: 'Rubber duck', hint: 'Senior code reviewer', onClick: squeak });

  // --- tiny succulent (lower shelf) ---
  const suc = T.group('succulent'), sNode = T.group('succulent-node');
  sNode.add(T.lathe([[0, 0], [0.03, 0], [0.034, 0.006], [0.044, 0.062], [0.047, 0.07], [0.04, 0.07], [0.037, 0.058], [0, 0.056]], solid(C.terracotta), 20));
  sNode.add(T.at(T.cyl(0.038, 0.038, 0.004, solid('#4a3222'), 16), 0, 0.058, 0));
  const lg = [];
  for (let ring = 0; ring < 3; ring++) {
    const n = 7 - ring * 2;
    for (let i = 0; i < n; i++) {
      const leaf = new THREE.SphereGeometry(1, 8, 6);
      leaf.scale(0.011, 0.007, 0.03 - ring * 0.006); leaf.translate(0, 0, 0.024 - ring * 0.006);
      leaf.rotateX(-(0.35 + ring * 0.42)); leaf.rotateY((i / n) * TAU + ring * 0.5); leaf.translate(0, 0.064 + ring * 0.006, 0);
      lg.push(leaf);
    }
  }
  sNode.add(merged(lg, solid('#7fae7a')));
  suc.add(sNode);
  suc.position.set(XC - 0.02, TOPS[1], Z0 + 0.14);
  g.add(suc);
  const SUC = ['Low maintenance. Like good infrastructure.', 'Watered quarterly, whether it needs it or not.'];
  const sst = { n: 0 };
  function poke() {
    audio.sfx('pop');
    hop(sNode, 0.05, { dur: 0.3, onLand: () => audio.sfx('f.clack') });
    ui.toast(SUC[sst.n++ % SUC.length]);
    return true;
  }
  interact.add(suc, { id: 'succulent', label: 'Succulent', hint: 'Poke it', onClick: poke });

  E.root.add(g);
  return { shelf: { group: g, pull, ids: [...books.keys()] }, duck: { group: duck, squeak }, succulent: { group: suc, poke } };
}

// ---------------------------------------------------------------------------------------------------------
// module entry
// ---------------------------------------------------------------------------------------------------------
export async function build(ctx) {
  const E = makeEnv(ctx);
  defineSounds(ctx.audio);
  const [chadTex, catTex] = await Promise.all([loadPhoto('./assets/img/chad.jpg'), loadPhoto('./assets/img/cat.jpg')]);

  const api = { group: E.root, tableTopY: ctx.L.COFFEE_TABLE.h, credenzaTopY: ctx.L.CREDENZA.h };
  api.rug = buildRug(E);
  Object.assign(api, buildCouch(E));
  Object.assign(api, buildCoffeeTable(E));
  Object.assign(api, buildCredenza(E, api));   // the coffee maker tops off api.mug
  Object.assign(api, buildCabinet(E, chadTex));
  Object.assign(api, buildFrames(E, catTex));
  api.plant = buildPlant(E);
  Object.assign(api, buildShelf(E));

  T.shadows(E.root);
  E.root.traverse((o) => {
    if (o.userData.noShadow) o.traverse((q) => { q.castShadow = false; q.receiveShadow = false; });
    else if (o.userData.noCast) o.traverse((q) => { q.castShadow = false; });
  });
  bake(E.root, E.touchable);
  ctx.scene.add(E.root);
  E.root.updateMatrixWorld(true);
  for (const fn of E.after) fn();

  const ticks = E.ticks, fx = E.fx;
  ctx.engine.onUpdate((dt, t) => {
    for (let i = 0; i < ticks.length; i++) ticks[i](dt, t);
    fx.update(dt);
  });
  return api;
}
