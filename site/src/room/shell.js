// Room module "shell": the envelope everything else sits in.
//   - office floor, ceiling, perimeter soffit (LED cove), SOUTH / WEST / EAST walls with film-style panel moulding
//     (the NORTH wall belongs to room/windows.js)
//   - the door (scroll-scrubbed, knockable), casing, threshold, hinges, lever handle
//   - the hallway the visitor starts in: runner, wainscot, lantern sconce, brass name plate
//   - the first-person striped arm that pushes the door (storyboard panel 1)
//   - entry mat (with a spare key under it) and the main light switch
//
// Public API (ctx.room.shell):
//   group                      root Group
//   cove { y, inset, drop, lip, ceilY, x0, x1, z0, z1 }   soffit underside height, LED line distance from the wall,
//                              drop (m); x0..z1 is that LED line as a rectangle; the soffit's nose stands `lip`
//                              further into the room, so a ribbon on the line is hidden from most of the floor
//   door { pivot, leaf, lever, open }   pivot.rotation.y is scrubbed by scroll; `open` = 0..1
//   setDoorOpen(t)             test hook: pose the door (0 closed .. 1 open)
//   knock()  tryHandle()       same things the click handlers call
//   setLights(on) / lightsOn   wall switch; emits bus 'lights:main' (bool)
//   peekMat()                  lift the mat corner
//   hall { group, sconce, light, namePlate, runner, setSconce(on), toggleSconce(), sconceOn }
//   arm { root, hand }         first-person arm (child of the camera)
//
// Interact ids: door, door-handle, nameplate, sconce, entry-mat, light-switch
import * as THREE from 'three';
import { bake } from '../core/bake.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t) => t * t * (3 - 2 * t);
const backOut = (t, s = 1.7) => { const u = t - 1; return u * u * ((s + 1) * u + s) + 1; };
const cubicIn = (t) => t * t * t;

// ---- exposure -----------------------------------------------------------------------------------------------------
/**
 * Soft highlight shoulder for a lit (toon) material. The rig is hemisphere + sun + fill with no tone mapping, so a
 * near-white surface in direct sun adds up to well over 1.0, clips to paper white and trips the bloom pass. This
 * rolls the brightest channel off between `knee` and `cap` and scales the other two with it, so the hue survives:
 * sunlit cream stays cream. Anything under the knee is untouched. Shared by windows.js and lights.js.
 */
export function sunSafe(mat, knee = 0.56, cap = 0.9) {
  const k = knee.toFixed(4), r = (cap - knee).toFixed(4);
  mat.userData.sunSafe = [knee, cap];
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      `{ float sunPk = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        if (sunPk > ${k}) outgoingLight *= (${k} + ${r} * (1.0 - exp((${k} - sunPk) / ${r}))) / sunPk; }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `sunSafe:${k}:${r}`;
  return mat;
}

// ---- geometry helpers (build-time only) --------------------------------------------------------------------------
/** Strip to position + flat vertex colour, non-indexed, so trims of any kind can be merged into one mesh. */
function prep(geo, col = WHITE) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/** Same idea but keeps the index + normals (smooth shading) for small organic bits like tassels. */
function prepSmooth(geo, col = WHITE) {
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = col[0]; c[i * 3 + 1] = col[1]; c[i * 3 + 2] = col[2]; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}
const WHITE = [1, 1, 1];

// Small trim is drawn the way an illustrator would: every face of a moulding sits within ~28 degrees of its
// neighbours, so the ink post-pass (which fires on sharp normal changes) leaves it alone instead of stippling
// sub-pixel creases, and the pen lines are thin dark bands of real geometry ('line' segments, their own mesh).
const LN = 'line';
function geoFrom(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col ? new Float32Array(col) : new Float32Array(pos.length).fill(1), 3));
  return g;
}

/**
 * Rectangular picture-frame moulding lying on the wall. prof = [[inset, depth, key], ...] from the outer edge inward;
 * key colours the band that starts at that ring: LN, one colour, or four colours [bottom, s1 side, top, s0 side].
 * off = depth of the surface the frame sits on. Returns { body, line } geometries.
 */
function frameGeo(s0, s1, y0, y1, prof, off = 0) {
  const pos = [], col = [], lpos = [];
  const rings = prof.map(([ins, d]) => [[d + off, y0 + ins, s0 + ins], [d + off, y0 + ins, s1 - ins], [d + off, y1 - ins, s1 - ins], [d + off, y1 - ins, s0 + ins]]);
  const tri = (a, b, c, k) => {
    if (k === LN) { lpos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); return; }
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); col.push(k[0], k[1], k[2], k[0], k[1], k[2], k[0], k[1], k[2]);
  };
  const quad = (a, b, c, d, k) => {
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]); // face must look out of the wall (+x)
    if (nx >= 0) { tri(a, b, c, k); tri(a, c, d, k); } else { tri(a, c, b, k); tri(a, d, c, k); }
  };
  for (let j = 0; j < rings.length - 1; j++) {
    const key = prof[j][2];
    for (let c = 0; c < 4; c++) quad(rings[j][c], rings[j][(c + 1) % 4], rings[j + 1][(c + 1) % 4], rings[j + 1][c], key === LN || typeof key[0] === 'number' ? key : key[c]);
  }
  return { body: geoFrom(pos, col), line: geoFrom(lpos) };
}

/**
 * Moulding run from an OPEN profile [[depth, y, key], ...] listed bottom -> top, swept along the wall from s0 to s1.
 * The segment that starts at a point takes that point's key (a colour, or LN). cap = colour for fan-filled ends.
 * Returns { body, line } geometries.
 */
function ribbonGeo(profile, s0, s1, cap) {
  const pos = [], col = [], lpos = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [d0, y0, k] = profile[i], [d1, y1] = profile[i + 1];
    const tgt = k === LN ? lpos : pos;
    tgt.push(d0, y0, s0, d1, y1, s0, d1, y1, s1, d0, y0, s0, d1, y1, s1, d0, y0, s1);
    if (k !== LN) for (let v = 0; v < 6; v++) col.push(k[0], k[1], k[2]);
  }
  if (cap) {
    const n = profile.length - 1, wy = profile[0][1];
    for (let i = 0; i <= n; i++) {
      const a = profile[i], b = i < n ? profile[i + 1] : [-0.004, profile[n][1]];
      pos.push(-0.004, wy, s1, a[0], a[1], s1, b[0], b[1], s1, -0.004, wy, s0, b[0], b[1], s0, a[0], a[1], s0);
      for (let v = 0; v < 6; v++) col.push(cap[0], cap[1], cap[2]);
    }
  }
  return { body: geoFrom(pos, col), line: geoFrom(lpos) };
}

/** Flat plate on a wall from an outline of [s, y] points, `depth` thick, optional bevel. Keeps UVs (metres). */
function plateGeo(pts, depth, bevel = 0) {
  const sh = new THREE.Shape(pts.map(([s, y]) => V2(-s, y)));
  const g = new THREE.ExtrudeGeometry(sh, bevel
    ? { depth: depth - bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, steps: 1 }
    : { depth, bevelEnabled: false, steps: 1 });
  g.rotateY(Math.PI / 2);
  return g;
}

/** Axis-aligned slab given by its extents, with UVs in world metres so textures run seamlessly across pieces. */
function slab(x0, x1, y0, y1, z0, z1, mat, su = 2.6, sv = su) {
  const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const X = p.getX(i) + cx, Y = p.getY(i) + cy, Z = p.getZ(i) + cz;
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, Z / su, X / sv);       // floors + ceilings: U runs north-south
    else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, Z / su, Y / sv);
    else uv.setXY(i, X / su, Y / sv);
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.set(cx, cy, cz);
  return m;
}

/** Thin cylinder between two points. */
function rod(a, b, r, mat, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/** One tassel lying on the floor at (x, z), pointing along (ox, oz). */
function tasselGeo(x, y, z, ox, oz, len, colKnot, colFringe, yaw = 0) {
  const knot = new THREE.SphereGeometry(0.014, 8, 6);
  knot.scale(1, 0.7, 1);
  knot.translate(0.012, 0, 0);
  const fr = new THREE.CylinderGeometry(0.027, 0.007, len, 8, 1);
  fr.rotateZ(-Math.PI / 2);
  fr.scale(1, 0.36, 1);
  fr.translate(len / 2 + 0.016, 0, 0);
  const t = mergeGeometries([prepSmooth(knot, colKnot), prepSmooth(fr, colFringe)]);
  t.rotateY(Math.atan2(-oz, ox) + yaw);
  t.translate(x, y, z);
  return t;
}

export async function build(ctx) {
  const { T, L, engine, interact, scroll, audio, bus, ui, gsap } = ctx;
  const PAL = T.PAL, R = L.ROOM, HL = L.HALL, D = L.DOOR, P = L.P;
  const WT = R.wallT, HW = HL.halfW;
  const HF = R.z1 + WT + 0.006;              // hallway-side face of the south wall
  const OW = D.w / 2 + 0.03, OH = D.h + 0.03; // rough opening (jamb lining is 3 cm)
  const g = T.group('shell');
  const hallG = T.group('hall');
  g.add(hallG);

  // ---- materials -------------------------------------------------------------------------------------------------
  const wallTex = T.washTex(PAL.wall, { key: 'shell:wallwash', strength: 0.05, seed: 11, repeat: [1, 1] });
  const floorTex = T.woodTex({ base: PAL.floor, planks: 8, size: 1024, seed: 5, key: 'shell:floor', repeat: [1, 1] });
  // Walls, trim and ceiling only ever see the hemisphere light's warm underside, which paints cream as khaki. They
  // carry a little bounce light of their own (emissive), scaled every frame by the hemisphere light's level, so the
  // room still dims with the wall switch and the time of day. Albedo is pulled down a touch in exchange, so a patch
  // of direct sun on a cream wall stays a patch of sun instead of a white-out.
  const lifted = []; // { m, k, hall }
  const lift = (m, k) => { m.userData.lift = k; m.emissiveIntensity = k; lifted.push({ m, k, hall: false }); return m; };
  const mWall = sunSafe(lift(T.toon('#e6e6e6', { map: wallTex, emissive: '#fff1da', emissiveMap: wallTex }), 0.36));
  const mFloor = sunSafe(T.toon('#ffffff', { map: floorTex }), 0.7, 0.96);
  const mCeil = sunSafe(lift(T.toon(PAL.ceiling, { emissive: '#fff4e2' }), 0.38));
  const mTrim = sunSafe(lift(T.toon(new THREE.Color(PAL.trim).multiplyScalar(0.9), { vertexColors: true, emissive: '#fbf4e4' }), 0.2));
  const mSoffit = sunSafe(lift(T.toon(PAL.ceiling, { vertexColors: true, emissive: '#fff4e2' }), 0.35));
  const mLine = T.toon('#6a4830');   // the pen line on mouldings
  const C_BODY = [1, 1, 1], C_HI = [1, 1, 1], C_MID = [0.94, 0.89, 0.8], C_SH = [0.8, 0.69, 0.52], C_DADO = [0.985, 0.93, 0.82];

  // The hallway is the same paint under worse lighting: every hall material is the office colour multiplied down
  // (and cooled), and eases toward a brighter tint as the door opens and the office light spills out.
  const HALL_DIM = 0.5, HALL_LIT = 0.86;
  const hallMats = [];
  const DUSK = new THREE.Color(0.885, 0.86, 0.95);
  const hallMat = (mat, dusk = true) => {
    const m = mat.clone();
    if (mat.userData.sunSafe) sunSafe(m, mat.userData.sunSafe[0], mat.userData.sunSafe[1]); // clone() drops the shader hook
    const lit = m.color.clone();
    if (dusk) lit.multiply(DUSK);
    hallMats.push({ m, lit });
    m.color.copy(lit).multiplyScalar(HALL_DIM);
    if (mat.userData.lift) { m.emissiveIntensity = mat.userData.lift * HALL_DIM; lifted.push({ m, k: mat.userData.lift, hall: true }); }
    return m;
  };
  const mHallWall = hallMat(mWall), mHallFloor = hallMat(mFloor, false), mHallCeil = hallMat(mCeil), mHallTrim = hallMat(mTrim), mHallLine = hallMat(mLine);

  // door wood: hand-drawn grain running along U, tileable both ways
  const woodBase = T.canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#a9714a'; c.fillRect(0, 0, w, h);
    const r = T.rng(21);
    for (let i = 0; i < 16; i++) { // broad watercolour streaks
      const y = r() * h, hh = 18 + r() * 64;
      c.fillStyle = r() > 0.5 ? 'rgba(222,168,112,0.17)' : 'rgba(92,48,20,0.13)';
      for (const oy of [-h, 0, h]) c.fillRect(0, y + oy, w, hh);
    }
    c.lineCap = 'round';
    for (let i = 0; i < 30; i++) { // grain strokes
      const y0 = r() * h, amp = 2 + r() * 7, n = 1 + Math.floor(r() * 3), ph = r() * 6.28;
      c.strokeStyle = `rgba(80,40,16,${0.16 + r() * 0.26})`; c.lineWidth = 2 + r() * 3.5;
      for (const oy of [-h, 0, h]) {
        c.beginPath();
        for (let x = 0; x <= w; x += 16) { const y = y0 + oy + Math.sin((x / w) * 6.2832 * n + ph) * amp; if (x === 0) c.moveTo(x, y); else c.lineTo(x, y); }
        c.stroke();
      }
    }
    for (let i = 0; i < 3; i++) { // knots
      const kx = 60 + r() * (w - 120), ky = 40 + r() * (h - 80);
      c.strokeStyle = 'rgba(80,40,16,0.34)'; c.lineWidth = 2.5;
      for (let q = 1; q <= 3; q++) { c.beginPath(); c.ellipse(kx, ky, q * 17, q * 6, 0, 0, Math.PI * 2); c.stroke(); }
    }
  }, { key: 'shell:doorwood', repeat: [1, 1] });
  // (sx = tiles along the grain, sy = tiles across it; rot = PI/2 stands the grain up)
  const texVariant = (rot, sx, sy, ox = 0, oy = 0) => { const t = woodBase.clone(); t.center.set(0.5, 0.5); t.rotation = rot; t.repeat.set(sx, sy); t.offset.set(ox, oy); t.needsUpdate = true; return t; };
  const UPR = Math.PI / 2;
  const mStileA = T.toon('#ffffff', { map: texVariant(UPR, 1, 0.3) }), mStileB = T.toon('#ffffff', { map: texVariant(UPR, 1, 0.3, 0.37, 0.52) });
  const mRailA = T.toon('#ffffff', { map: texVariant(0, 0.5, 0.36, 0.1, 0.2) }), mRailB = T.toon('#ffffff', { map: texVariant(0, 0.5, 0.3, 0.55, 0.7) });
  const mMuntin = T.toon('#ffffff', { map: texVariant(UPR, 0.6, 0.2, 0.2, 0.8) });
  const mPanel = T.toon('#f3e2d0', { map: texVariant(UPR, 0.55, 0.7, 0.3, 0.1) });
  const mCaseH = T.toon('#e2cdbb', { map: texVariant(0, 0.5, 2.7) });
  const mCaseV = T.toon('#e2cdbb', { map: texVariant(UPR, 0.5, 2.7) });
  const mSill = T.toon(PAL.woodDark);
  const mBrass = T.toon(PAL.brass, { steps: 4 });
  const mBrassDark = T.toon('#8a6a26');
  const mIron = T.toon('#2d2724');
  const mInk = T.toon(PAL.black);

  // ---- envelope --------------------------------------------------------------------------------------------------
  const X0 = R.x0 - WT, X1 = R.x1 + WT, Z0 = R.z0 - WT, Z1 = R.z1 + WT;
  const FLOOR_U = 2.4, FLOOR_V = 8 * 0.14; // one texture tile = 8 planks of 14 cm, 2.4 m long
  const env = T.group('envelope');
  env.add(
    slab(X0, X1, -0.1, 0, Z0, Z1, mFloor, FLOOR_U, FLOOR_V),
    slab(X0, X1, R.h, R.h + 0.1, Z0, Z1, mCeil),
    slab(X0, R.x0, 0, R.h, Z0, Z1, mWall),                 // west
    slab(R.x1, X1, 0, R.h, Z0, Z1, mWall),                 // east
    slab(R.x0, -OW, 0, R.h, R.z1, Z1, mWall),              // south, west of the door
    slab(OW, R.x1, 0, R.h, R.z1, Z1, mWall),               // south, east of the door
    slab(-OW, OW, OH, R.h, R.z1, Z1, mWall),               // south, over the door
  );
  T.shadows(env);
  g.add(env);

  const hallEnv = T.group('hall-envelope');
  hallEnv.add(
    slab(-HW - WT, HW + WT, -0.1, 0, Z1, HL.z1 + WT, mHallFloor, FLOOR_U, FLOOR_V),
    slab(-HW - WT, HW + WT, HL.h, HL.h + 0.1, Z1, HL.z1 + WT, mHallCeil),
    slab(-HW - WT, -HW, 0, HL.h, Z1, HL.z1 + WT, mHallWall),
    slab(HW, HW + WT, 0, HL.h, Z1, HL.z1 + WT, mHallWall),
    slab(-HW, HW, 0, HL.h, HL.z1, HL.z1 + WT, mHallWall),
    slab(-HW, -OW, 0, HL.h, Z1, HF, mHallWall),            // hall-side skin of the south wall
    slab(OW, HW, 0, HL.h, Z1, HF, mHallWall),
    slab(-OW, OW, OH, HL.h, Z1, HF, mHallWall),
  );
  T.shadows(hallEnv);
  hallG.add(hallEnv);

  // ---- trim ------------------------------------------------------------------------------------------------------
  // Each wall gets a local frame: x = out of the wall, y = up, z = "s", the distance along the wall.
  const WALLS = {
    W: { x: R.x0, z: 0, ry: 0 },               // s = z
    E: { x: R.x1, z: 0, ry: Math.PI },         // s = -z
    S: { x: 0, z: R.z1, ry: Math.PI / 2 },     // s = x
    N: { x: 0, z: R.z0, ry: -Math.PI / 2 },    // s = -x
    HW: { x: -HW, z: 0, ry: 0 },               // s = z
    HE: { x: HW, z: 0, ry: Math.PI },          // s = -z
    HS: { x: 0, z: HF, ry: -Math.PI / 2 },     // s = -x
    HB: { x: 0, z: HL.z1, ry: Math.PI / 2 },   // s = x
  };
  const onWall = (obj, wall) => { obj.position.set(wall.x, 0, wall.z); obj.rotation.y = wall.ry; return obj; };
  function kit(wall, mat, parent, name, lineMat = mLine) {
    const geos = [], lines = [];
    const both = (r) => { geos.push(r.body); if (r.line.attributes.position.count) lines.push(r.line); else r.line.dispose(); return k; };
    const k = {
      ribbon(profile, s0, s1, cap) { return both(ribbonGeo(profile, s0, s1, cap)); },
      frame(s0, s1, y0, y1, off = 0) { return both(frameGeo(s0, s1, y0, y1, FRAME, off)); },
      box(s0, s1, y0, y1, d0, d1, col) {
        const b = new THREE.BoxGeometry(d1 - d0, y1 - y0, s1 - s0);
        b.translate((d0 + d1) / 2, (y0 + y1) / 2, (s0 + s1) / 2);
        geos.push(prep(b, col)); return k;
      },
      done() {
        const bake = (list, material, nm) => {
          const merged = mergeGeometries(list);
          for (const q of list) q.dispose();
          merged.computeVertexNormals();
          const m = onWall(new THREE.Mesh(merged, material), wall);
          m.name = nm; m.receiveShadow = true;
          parent.add(m);
          return m;
        };
        if (lines.length) bake(lines, lineMat, name + '-lines');
        return bake(geos, mat, name);
      },
    };
    return k;
  }

  // moulding profiles, bottom -> top: [depth from wall, y, colour of the face that starts here] (see ribbonGeo)
  const BASE = [[0.024, 0, C_BODY], [0.024, 0.105, C_HI], [0.012, 0.132, LN], [0.008, 0.141, C_BODY], [0.002, 0.155]];
  const RAIL_Y = 0.80;
  const RAIL = [[0.003, RAIL_Y - 0.036, LN], [0.007, RAIL_Y - 0.028, C_SH], [0.019, RAIL_Y - 0.004, C_BODY], [0.019, RAIL_Y + 0.004, C_HI], [0.007, RAIL_Y + 0.028, LN], [0.003, RAIL_Y + 0.036]];
  // crown: pen line, fascia, a two-facet cove (30 and 60 degrees), fillet that meets the ceiling square
  const crown = (Y) => [[0.003, Y - 0.152, LN], [0.007, Y - 0.144, C_BODY], [0.013, Y - 0.106, C_MID], [0.038, Y - 0.063, C_SH], [0.086, Y - 0.035, C_BODY], [0.092, Y - 0.001]];
  // panel moulding, outer edge -> inner: [inset, depth, colour(s)] (see frameGeo); lit from above
  const FRAME = [[0, 0, LN], [0.007, 0.0035, [C_SH, C_MID, C_HI, C_MID]], [0.019, 0.009, C_BODY], [0.029, 0.009, [C_HI, C_MID, C_SH, C_MID]], [0.041, 0.0035, LN], [0.048, 0]];
  const COVE = { inset: 0.35, drop: 0.12, lip: 0.04 };
  const SOF_Y = R.h - COVE.drop;
  // soffit, wall -> room: underside (the LED ribbon hides under it, a lip's width in from the edge), a 4.5 cm nose,
  // a pen line, then a fascia that leans back to the ceiling. The faces that look into the room are painted darker
  // because they catch far more light than the underside does.
  const C_SOF_NOSE = [0.7, 0.68, 0.66], C_SOF_FACE = [0.6, 0.57, 0.54], NOSE = COVE.inset + COVE.lip;
  const SOFFIT = [[-0.004, SOF_Y, C_BODY], [NOSE, SOF_Y, C_SOF_NOSE], [NOSE, SOF_Y + 0.045, LN], [NOSE - 0.004, SOF_Y + 0.053, C_SOF_FACE], [NOSE - 0.034, R.h + 0.002]];
  const DADO_D = 0.006; // the wainscot field stands this far off the wall
  const LOW = [0.235, 0.705], UP = [0.93, 2.6], HUP = [0.93, 2.36];
  const REVEAL = 0.022, CAS_IN = D.w / 2 + REVEAL, CAS_W = 0.11, CAS_OUT = CAS_IN + CAS_W + 0.012; // casing edges; trims stop at CAS_OUT

  // -- office walls
  const panelsW = [[-3.3, -2.24], [-2.1, -1.04], [-0.9, 1.5], [1.64, 2.4], [2.54, 3.3]];            // z ranges; centre one frames the stick-figure picture
  const panelsE = [[-3.3, -2.32], [-2.18, -1.02], [-0.9, 1.5], [1.64, 2.4], [2.54, 3.3]];           // z ranges; clock bay, then the TV bay
  const panelsS = [[-3.3, -2.76], [-2.62, -1.18], [1.26, 2.11], [2.25, 3.3]];                       // x ranges; second one frames the cat; the gap east of the door is for the switches
  const dress = (k, s0, s1, panels, gaps = []) => {
    // baseboard / dado / chair rail run s0..s1 minus `gaps`; panels = [[a, b], ...] in s
    const runs = [];
    let a = s0;
    for (const [g0, g1] of gaps) { runs.push([a, g0]); a = g1; }
    runs.push([a, s1]);
    for (const [r0, r1] of runs) {
      k.ribbon(BASE, r0, r1, C_BODY).ribbon(RAIL, r0, r1, C_BODY).box(r0, r1, 0.125, RAIL_Y - 0.024, -0.002, DADO_D, C_DADO);
    }
    for (const [p0, p1] of panels) k.frame(p0, p1, LOW[0], LOW[1], DADO_D);
    return k;
  };
  const kW = dress(kit(WALLS.W, mTrim, g, 'trim-west'), R.z0, R.z1, panelsW);
  for (const [a, b] of panelsW) kW.frame(a, b, UP[0], UP[1]);
  kW.ribbon(crown(SOF_Y), R.z0, R.z1).done();

  const kE = dress(kit(WALLS.E, mTrim, g, 'trim-east'), -R.z1, -R.z0, panelsE.map(([a, b]) => [-b, -a]));
  for (const [a, b] of panelsE) kE.frame(-b, -a, UP[0], UP[1]);
  kE.ribbon(crown(SOF_Y), -R.z1, -R.z0).done();

  const kS = dress(kit(WALLS.S, mTrim, g, 'trim-south'), R.x0, R.x1, panelsS, [[-CAS_OUT, CAS_OUT]]);
  for (const [a, b] of panelsS) kS.frame(a, b, UP[0], UP[1]);
  kS.ribbon(crown(SOF_Y), R.x0, R.x1).done();

  // -- soffit / LED cove ring (all four sides; overlapping ends make the inside mitres)
  const sof = T.group('soffit');
  kit(WALLS.W, mSoffit, sof, 'soffit-w').ribbon(SOFFIT, R.z0, R.z1).done();
  kit(WALLS.E, mSoffit, sof, 'soffit-e').ribbon(SOFFIT, -R.z1, -R.z0).done();
  kit(WALLS.S, mSoffit, sof, 'soffit-s').ribbon(SOFFIT, R.x0, R.x1).done();
  kit(WALLS.N, mSoffit, sof, 'soffit-n').ribbon(SOFFIT, -R.x1, -R.x0).done();
  g.add(sof);

  // -- hallway walls
  const HCROWN = crown(HL.h);
  const hz0 = Z1, hz1 = HL.z1;
  const panelsH = [[3.84, 4.92], [5.06, 6.14], [6.28, 7.4]];
  const kHW = dress(kit(WALLS.HW, mHallTrim, hallG, 'hall-trim-west', mHallLine), hz0, hz1, panelsH);
  for (const [a, b] of panelsH) kHW.frame(a, b, HUP[0], HUP[1]);
  kHW.ribbon(HCROWN, hz0, hz1).done();
  const kHE = dress(kit(WALLS.HE, mHallTrim, hallG, 'hall-trim-east', mHallLine), -hz1, -hz0, panelsH.map(([a, b]) => [-b, -a]));
  for (const [a, b] of panelsH) kHE.frame(-b, -a, HUP[0], HUP[1]);
  kHE.ribbon(HCROWN, -hz1, -hz0).done();
  const panelsHB = [[-1.3, -0.5], [-0.36, 0.36], [0.5, 1.3]];
  const kHB = dress(kit(WALLS.HB, mHallTrim, hallG, 'hall-trim-back', mHallLine), -HW, HW, panelsHB);
  for (const [a, b] of panelsHB) kHB.frame(a, b, HUP[0], HUP[1]);
  kHB.ribbon(HCROWN, -HW, HW).done();
  const panelsHS = [[-1.3, -0.72], [0.72, 1.3]]; // symmetric in s, so no sign juggling; the east one frames sconce + name plate
  const kHS = dress(kit(WALLS.HS, mHallTrim, hallG, 'hall-trim-south', mHallLine), -HW, HW, panelsHS, [[-CAS_OUT, CAS_OUT]]);
  for (const [a, b] of panelsHS) kHS.frame(a, b, HUP[0], HUP[1]);
  kHS.ribbon(HCROWN, -HW, HW).done();

  // ---- door frame: jamb lining, stops, casing (both sides), threshold --------------------------------------------
  const frameG = T.group('door-frame');
  const jz0 = R.z1 - 0.003, jz1 = HF + 0.003;
  frameG.add(
    slab(-OW, -D.w / 2, 0, D.h, jz0, jz1, mCaseV, 1),
    slab(D.w / 2, OW, 0, D.h, jz0, jz1, mCaseV, 1),
    slab(-OW, OW, D.h, OH, jz0, jz1, mCaseH, 1),
  );
  const leafZ = R.z1 - 0.004, LEAF_D = 0.05;           // leaf occupies leafZ .. leafZ + LEAF_D when closed
  const stopZ = leafZ + LEAF_D + 0.004;
  frameG.add(
    slab(-D.w / 2, -D.w / 2 + 0.013, 0, D.h, stopZ, stopZ + 0.016, mCaseV, 1),
    slab(D.w / 2 - 0.013, D.w / 2, 0, D.h, stopZ, stopZ + 0.016, mCaseV, 1),
    slab(-D.w / 2, D.w / 2, D.h - 0.013, D.h, stopZ, stopZ + 0.016, mCaseH, 1),
  );
  const topIn = D.h + REVEAL, topOut = topIn + CAS_W;   // a chunky reveal: at the door pose a 6 mm one is a pixel wide and its ink lines fuse
  const casing = (wall) => {
    const side = (sg) => plateGeo([[sg * (CAS_IN + CAS_W), 0], [sg * CAS_IN, 0], [sg * CAS_IN, topIn], [sg * (CAS_IN + CAS_W), topOut]], 0.03, 0.007);
    const sides = new THREE.Mesh(mergeGeometries([side(-1), side(1)]), mCaseV);
    const head = new THREE.Mesh(plateGeo([[-(CAS_IN + CAS_W), topOut], [-CAS_IN, topIn], [CAS_IN, topIn], [CAS_IN + CAS_W, topOut]], 0.03, 0.007), mCaseH);
    const grp = onWall(T.group('casing', sides, head), wall);
    for (const sg of [-1, 1]) grp.add(T.at(T.box(0.04, 0.2, CAS_W + 0.024, mCaseV, 0.008), 0.017, 0.1, sg * (CAS_IN + CAS_W / 2))); // plinth blocks
    return grp;
  };
  frameG.add(casing(WALLS.S), casing(WALLS.HS));
  frameG.add(T.at(T.box(D.w, 0.03, WT + 0.05, mSill, 0.007), 0, 0, R.z1 + WT / 2 + 0.003));   // threshold saddle (top at y = 0.015)
  frameG.add(T.at(T.box(D.w - 0.04, 0.006, 0.022, mBrass, 0.002), 0, 0.0155, R.z1 + 0.02));    // brass wear strip
  T.shadows(frameG);
  g.add(frameG);

  // ---- the door --------------------------------------------------------------------------------------------------
  // pivot (scrubbed by scroll) > leaf (one-shot rattles) > parts. Leaf-local: x from the hinge toward the latch,
  // y up, z = 0 on the office face .. LEAF_D on the hallway face.
  const pivot = T.group('door-pivot');
  pivot.position.set(D.hingeX, 0, leafZ);
  const leaf = T.group('door');
  pivot.add(leaf);
  const LW = D.w - 0.016, lx0 = 0.008, lx1 = lx0 + LW, ly0 = 0.021, ly1 = D.h - 0.009, zc = LEAF_D / 2;
  const SW = 0.125, MUN = 0.08, ix0 = lx0 + SW, ix1 = lx1 - SW, mx = (lx0 + lx1) / 2;
  const yRB = 0.235, yLK0 = 0.955, yLK1 = 1.115, yBar0 = 1.505, yBar1 = 1.565, yTop = ly1 - 0.135;
  const member = (x0, x1, y0, y1, mat, depth = LEAF_D) => T.at(T.box(x1 - x0, y1 - y0, depth, mat, 0.007), (x0 + x1) / 2, (y0 + y1) / 2, zc);
  leaf.add(
    member(lx0, ix0, ly0, ly1, mStileA), member(ix1, lx1, ly0, ly1, mStileB),                     // stiles
    member(ix0 - 0.004, ix1 + 0.004, ly0, yRB, mRailA),                                            // bottom rail
    member(ix0 - 0.004, ix1 + 0.004, yLK0, yLK1, mRailB),                                          // lock rail
    member(ix0 - 0.004, ix1 + 0.004, yTop, ly1, mRailA),                                           // top rail
    member(mx - MUN / 2, mx + MUN / 2, yRB - 0.004, yLK0 + 0.004, mMuntin),                        // muntin between the panels
    member(mx - MUN / 2 + 0.008, mx + MUN / 2 - 0.008, yLK1 - 0.004, yTop + 0.004, mMuntin, LEAF_D - 0.012), // glazing bars sit back a little
    member(ix0 - 0.004, ix1 + 0.004, yBar0, yBar1, mRailB, LEAF_D - 0.014),
  );
  const bays = [[ix0, mx - MUN / 2], [mx + MUN / 2, ix1]];
  for (const [bx0, bx1] of bays) { // two raised panels
    const w = bx1 - bx0, h = yLK0 - yRB, cx = (bx0 + bx1) / 2, cy = (yRB + yLK0) / 2;
    leaf.add(T.at(T.box(w + 0.01, h + 0.01, 0.02, mPanel), cx, cy, zc));
    leaf.add(T.at(T.box(w - 0.085, h - 0.085, LEAF_D - 0.006, mPanel, 0.013), cx, cy, zc));
  }
  // glass: 2 x 2 panes, each with a hand-drawn glint
  const glassMat = T.glass('#ffffff', 0.5);
  glassMat.map = T.canvasTex(64, 128, (c, w, h) => { // cool at the top, warm office light pooling at the bottom
    const gr = c.createLinearGradient(0, 0, w * 0.5, h);
    gr.addColorStop(0, '#cfe7f2'); gr.addColorStop(0.55, '#e6f1ee'); gr.addColorStop(1, '#fff0cf');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
  }, { key: 'shell:glass' });
  const glintTex = T.canvasTex(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.lineCap = 'round'; c.strokeStyle = 'rgba(255,255,255,0.85)';
    const stroke = (x0, y0, x1, y1, lw) => { c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
    stroke(26, 74, 62, 26, 7); stroke(44, 86, 70, 54, 4); stroke(84, 104, 104, 78, 3);
  }, { key: 'shell:glint' });
  const glintMat = T.flat('#ffffff', { map: glintTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const glassG = T.group('door-glass');
  for (const [bx0, bx1] of bays) for (const [gy0, gy1] of [[yLK1, yBar0], [yBar1, yTop]]) {
    const w = bx1 - bx0, h = gy1 - gy0, cx = (bx0 + bx1) / 2, cy = (gy0 + gy1) / 2;
    const pane = T.at(T.plane(w + 0.01, h + 0.01, glassMat), cx, cy, zc);
    const glint = T.at(T.plane(w, h, glintMat), cx, cy, zc + 0.001);
    glint.renderOrder = 2;
    glassG.add(pane, glint);
  }
  T.noOutline(glassG);
  leaf.add(glassG);

  // lever handle + keyhole plate, one per side. sg = +1 hallway face, -1 office face.
  const HX = (ix1 + lx1) / 2, HY = 1.045;
  const levers = [];
  const handleSet = (sg) => {
    const zf = sg > 0 ? LEAF_D : 0;
    const hs = T.group('door-handle');
    hs.position.set(HX, HY, zf);
    const plate = T.at(T.box(0.052, 0.2, 0.01, mBrass, 0.004), 0, -0.045, sg * 0.004);
    const capT = T.at(T.cyl(0.026, 0.026, 0.01, mBrass, 20), 0, 0.055, sg * 0.004, Math.PI / 2);
    const capB = T.at(T.cyl(0.026, 0.026, 0.01, mBrass, 20), 0, -0.145, sg * 0.004, Math.PI / 2);
    const rose = T.at(T.cyl(0.021, 0.024, 0.008, mBrassDark, 20), 0, 0, sg * 0.012, Math.PI / 2);
    const keyRing = T.at(T.cyl(0.011, 0.011, 0.004, mBrassDark, 16), 0, -0.098, sg * 0.0105, Math.PI / 2);
    const keyHole = T.at(T.cyl(0.0058, 0.0058, 0.005, mInk, 12), 0, -0.095, sg * 0.0115, Math.PI / 2);
    const keySlot = T.at(T.box(0.0055, 0.016, 0.005, mInk), 0, -0.106, sg * 0.0115);
    const lever = T.group('lever');
    lever.position.set(0, 0, sg * 0.012);
    lever.add(
      T.at(T.cyl(0.0105, 0.0105, 0.042, mBrass, 14), 0, 0, sg * 0.021, Math.PI / 2),
      T.at(T.box(0.118, 0.021, 0.017, mBrass, 0.0082), -0.05, -0.002, sg * 0.04, 0, 0, 0.05),
      T.at(T.sphere(0.0135, mBrass, 14, 10), -0.108, -0.006, sg * 0.04),
    );
    hs.add(plate, capT, capB, rose, keyRing, keyHole, keySlot, lever);
    for (const sy of [0.04, -0.13]) hs.add(T.at(T.cyl(0.0042, 0.0042, 0.003, mBrassDark, 8), 0, sy, sg * 0.0095, Math.PI / 2)); // screws
    levers.push(lever);
    leaf.add(hs);
    return hs;
  };
  const handleHall = handleSet(1), handleRoom = handleSet(-1);

  // three brass hinges: real knuckles on the office side (the way it swings), storyboard plates on the hallway face
  for (const hy of [0.3, 1.06, 1.82]) {
    leaf.add(
      T.at(T.cyl(0.0115, 0.0115, 0.112, mBrass, 12), 0, hy, -0.007),
      T.at(T.cyl(0.0135, 0.0135, 0.008, mBrassDark, 12), 0, hy + 0.058, -0.007),
      T.at(T.cyl(0.0135, 0.0135, 0.008, mBrassDark, 12), 0, hy - 0.058, -0.007),
      T.at(T.box(0.036, 0.1, 0.005, mBrass, 0.002), 0.03, hy, -0.0015),
      T.at(T.box(0.034, 0.105, 0.005, mBrass, 0.002), 0.03, hy, LEAF_D + 0.0015),
      T.at(T.cyl(0.009, 0.009, 0.105, mBrass, 10), 0.008, hy, LEAF_D + 0.003),
    );
    frameG.add(T.at(T.box(0.036, 0.1, 0.005, mBrass, 0.002), D.hingeX - 0.03, hy, R.z1 - 0.0335)); // jamb leaf on the casing
    for (const sy of [-0.032, 0, 0.032]) leaf.add(T.at(T.cyl(0.0034, 0.0034, 0.003, mBrassDark, 6), 0.033, hy + sy, LEAF_D + 0.0045, Math.PI / 2));
  }
  T.shadows(pivot);
  glassG.traverse((o) => { o.castShadow = false; o.receiveShadow = false; });
  g.add(pivot);

  // ---- hallway dressing: runner, glass-light patches, sconce, name plate -----------------------------------------
  const RUN = { w: 1.15, z0: 3.98, z1: 7.38 };
  const runnerTex = T.canvasTex(256, 768, (c, w, h) => {
    c.fillStyle = '#31466f'; c.fillRect(0, 0, w, h);
    const rnd = T.rng(9);
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '10,16,40'},${0.03 + rnd() * 0.04})`; c.fillRect(rnd() * w, rnd() * h, 2 + rnd() * 5, 1.5); }
    c.strokeStyle = PAL.ink; c.lineWidth = 7; c.strokeRect(3.5, 3.5, w - 7, h - 7);
    c.strokeStyle = '#d8b25a'; c.lineWidth = 7; c.strokeRect(21, 21, w - 42, h - 42);
    c.lineWidth = 2.5; c.strokeRect(35, 35, w - 70, h - 70);
    c.fillStyle = '#d8b25a';
    for (let y = 96; y < h - 60; y += 96) { // a line of lozenges down the middle
      c.beginPath(); c.moveTo(w / 2, y - 22); c.lineTo(w / 2 + 15, y); c.lineTo(w / 2, y + 22); c.lineTo(w / 2 - 15, y); c.closePath(); c.fill();
      c.fillRect(w / 2 - 44, y - 1.5, 18, 3); c.fillRect(w / 2 + 26, y - 1.5, 18, 3);
    }
  }, { key: 'shell:runner' });
  const mRunTop = hallMat(T.toon('#ffffff', { map: runnerTex }), false), mRunSide = hallMat(T.toon('#273859'), false);
  const runner = new THREE.Mesh(new THREE.BoxGeometry(RUN.w, 0.012, RUN.z1 - RUN.z0), [mRunSide, mRunSide, mRunTop, mRunSide, mRunSide, mRunSide]);
  runner.position.set(0, 0.006, (RUN.z0 + RUN.z1) / 2);
  runner.name = 'runner';
  const fringeGeos = [];
  const rr = T.rng(4);
  for (let i = 0; i < 15; i++) {
    const x = -RUN.w / 2 + 0.04 + (i / 14) * (RUN.w - 0.08);
    fringeGeos.push(tasselGeo(x, 0.008, RUN.z0, 0, -1, 0.06, [0.85, 0.7, 0.36], [0.95, 0.88, 0.7], (rr() - 0.5) * 0.4));
    fringeGeos.push(tasselGeo(x, 0.008, RUN.z1, 0, 1, 0.06, [0.85, 0.7, 0.36], [0.95, 0.88, 0.7], (rr() - 0.5) * 0.4));
  }
  const fringe = new THREE.Mesh(mergeGeometries(fringeGeos), hallMat(T.toon('#ffffff', { vertexColors: true }), false));
  fringeGeos.forEach((q) => q.dispose());
  fringe.name = 'runner-fringe';
  T.shadows(runner, false, true); T.shadows(fringe, false, true);
  hallG.add(runner, fringe);

  // office light falling through the four panes onto the hall floor (fades as the door opens)
  const patchTex = T.canvasTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.filter = 'blur(7px)';
    for (const [x, y, ww, hh, a] of [[52, 30, 62, 78, 0.9], [142, 30, 62, 78, 0.9], [46, 128, 70, 96, 0.6], [140, 128, 70, 96, 0.6]]) {
      c.fillStyle = `rgba(255,226,170,${a})`;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + ww, y); c.lineTo(x + ww + 6, y + hh); c.lineTo(x - 6, y + hh); c.closePath(); c.fill();
    }
    c.filter = 'none';
  }, { key: 'shell:panelight' });
  const patchMat = T.flat('#ffffff', { map: patchTex, transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending });
  const patch = T.at(T.plane(1.25, 1.9, patchMat), 0, 0.016, HF + 1.12, -Math.PI / 2);
  patch.renderOrder = 3;
  T.noOutline(patch);
  hallG.add(patch);

  // -- lantern sconce (storyboard panel 2)
  const sconce = T.group('sconce');
  sconce.position.set(L.SCONCE.x, L.SCONCE.y, HF);
  const armTip = [0, 0.085, 0.132];
  sconce.add(
    T.at(T.box(0.085, 0.23, 0.02, mIron, 0.008), 0, 0.01, 0.01),
    T.at(T.box(0.06, 0.05, 0.03, mIron, 0.008), 0, 0.085, 0.022),
    T.at(T.box(0.016, 0.016, 0.125, mIron, 0.004), 0, 0.085, 0.075),
    T.at(T.sphere(0.014, mIron, 12, 8), 0, 0.085, 0.14),
  );
  const brace = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.006, 8, 20, Math.PI * 0.62), mIron); // scroll under the arm
  brace.position.set(0, 0.014, 0.02); brace.rotation.set(0, -Math.PI / 2, 0.42);
  sconce.add(brace);
  for (const sy of [0.1, -0.08]) sconce.add(T.at(T.cyl(0.006, 0.006, 0.006, mBrassDark, 8), 0.024, sy, 0.021, Math.PI / 2), T.at(T.cyl(0.006, 0.006, 0.006, mBrassDark, 8), -0.024, sy, 0.021, Math.PI / 2));
  const HALO_A = 0.32, POOL_A = 0.3;
  const lantern = T.group('lantern'); // hangs (and swings) from the arm tip
  lantern.position.set(...armTip);
  const S2 = Math.SQRT2, la = 0.052, lb = 0.035, lyT = -0.085, lyB = -0.222;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0038, 8, 16), mIron);
  ring.position.y = -0.016;
  lantern.add(
    ring,
    T.at(T.cyl(0.006, 0.006, 0.02, mIron, 8), 0, -0.032, 0),
    T.at(T.cyl(0.012, (la + 0.02) * S2, 0.052, mIron, 4), 0, -0.058, 0, 0, Math.PI / 4),            // pagoda cap
    T.at(T.box((la + 0.022) * 2, 0.009, (la + 0.022) * 2, mIron, 0.003), 0, lyT, 0),
    T.at(T.box(lb * 2 + 0.02, 0.012, lb * 2 + 0.02, mIron, 0.003), 0, lyB, 0),                       // base tray
    T.at(T.cyl((lb + 0.004) * S2, 0.01, 0.026, mIron, 4), 0, lyB - 0.018, 0, 0, Math.PI / 4),
    T.at(T.sphere(0.011, mIron, 12, 8), 0, lyB - 0.036, 0),
    T.at(T.cyl(0.011, 0.011, 0.03, T.toon(PAL.steelDark), 12), 0, lyT - 0.02, 0),                    // bulb socket
  );
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) lantern.add(rod([sx * la, lyT, sz * la], [sx * lb, lyB, sz * lb], 0.0052, mIron, 6));
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0042, 8, 18, Math.PI * 1.45), mIron);
  hook.position.set(0.004, lyB - 0.062, 0); hook.rotation.z = -Math.PI * 0.42;
  lantern.add(hook);
  const lampGlass = new THREE.Mesh(new THREE.CylinderGeometry(la * S2, lb * S2, lyT - lyB, 4, 1, true), T.glass('#ffe9bd', 0.2));
  lampGlass.position.y = (lyT + lyB) / 2; lampGlass.rotation.y = Math.PI / 4;
  const bulbMat = T.glow('#ffd58a', 2.3);
  const bulb = T.lathe([[0.0001, 0.036], [0.012, 0.03], [0.012, 0.016], [0.02, 0.0], [0.026, -0.016], [0.024, -0.034], [0.014, -0.046], [0.0001, -0.05]], bulbMat, 18);
  bulb.position.y = lyT - 0.065;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puffTex('#ffcf8a'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: HALO_A }));
  halo.position.y = bulb.position.y - 0.01; halo.scale.setScalar(0.62);
  T.noOutline(lampGlass); T.noOutline(bulb); T.noOutline(halo);
  const SCONCE_I = 0.8;
  const sconceLight = new THREE.PointLight('#ffb96a', SCONCE_I, 5.2, 1.35);
  sconceLight.position.set(0, bulb.position.y, 0.05);
  sconceLight.layers.enable(T.LAYER_FX);
  lantern.add(lampGlass, bulb, halo, sconceLight);
  sconce.add(lantern);
  // painted light pool on the wall behind the lantern (the real light is faded out once you are inside, so it
  // cannot leak through the wall into the office)
  const poolMat = T.flat('#ffffff', { map: T.puffTex('#ffb054'), transparent: true, opacity: POOL_A, depthWrite: false, blending: THREE.AdditiveBlending });
  const pool = T.at(T.plane(1.5, 1.7, poolMat), 0, -0.12, 0.003);
  T.noOutline(pool);
  sconce.add(pool);
  T.shadows(sconce, false, false);
  hallG.add(sconce);

  // -- brass name plate, under the sconce
  const plateTex = T.cardTex({
    w: 1024, h: 600, bg: null, lines: [], key: 'shell:nameplate',
    draw(c, w, h) {
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#ecd083'); gr.addColorStop(0.45, '#d2ac55'); gr.addColorStop(1, '#b08a36');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      const rnd = T.rng(31);
      for (let i = 0; i < 520; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? '255,244,200' : '90,62,14'},${0.04 + rnd() * 0.06})`; c.fillRect(rnd() * w, rnd() * h, 60 + rnd() * 240, 1.5); }
      c.strokeStyle = 'rgba(255,240,190,0.7)'; c.lineWidth = 4; c.strokeRect(41, 42, w - 80, h - 80);
      c.strokeStyle = '#6a4f17'; c.lineWidth = 5; c.strokeRect(38, 38, w - 76, h - 76);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const engrave = (txt, y, font, sp) => {
        c.font = font; try { c.letterSpacing = sp; } catch { /* older canvases: default tracking */ }
        c.fillStyle = 'rgba(255,240,190,0.75)'; c.fillText(txt, w / 2 + 2, y + 3, w - 140);
        c.fillStyle = '#3a2705'; c.fillText(txt, w / 2, y, w - 140);
      };
      engrave('CHAD KEITH', 232, '600 152px "Cormorant", Georgia, serif', '10px');
      c.fillStyle = '#6a4f17'; c.fillRect(w / 2 - 190, 338, 160, 4); c.fillRect(w / 2 + 30, 338, 160, 4);
      c.save(); c.translate(w / 2, 340); c.rotate(Math.PI / 4); c.fillRect(-11, -11, 22, 22); c.restore();
      engrave('CITO', 436, '600 104px "Cormorant", Georgia, serif', '44px');
      try { c.letterSpacing = '0px'; } catch { /* ignore */ }
    },
  });
  const namePlate = T.group('nameplate');
  namePlate.position.set(L.SCONCE.x, 1.47, HF);
  namePlate.rotation.z = -0.012;
  const mPlateFace = T.toon('#d9d2c4', { map: plateTex, emissive: '#4a3a16', emissiveIntensity: 0.22 });
  namePlate.add(
    T.at(T.box(0.372, 0.222, 0.014, mBrassDark, 0.006), 0, 0, 0.007),
    T.at(T.plane(0.352, 0.2062, mPlateFace), 0, 0, 0.0146),
  );
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    namePlate.add(T.at(T.cyl(0.0075, 0.0075, 0.005, mBrassDark, 10), sx * 0.162, sy * 0.089, 0.0165, Math.PI / 2));
    namePlate.add(T.at(T.box(0.011, 0.0022, 0.002, mInk), sx * 0.162, sy * 0.089, 0.0192, 0, 0, sx * sy * 0.6));
  }
  T.shadows(namePlate, false, true);
  hallG.add(namePlate);

  // ---- entry mat (storyboard panels 2 + 3) with a spare key under one corner -------------------------------------
  const M = L.MAT;
  const matG = T.group('entry-mat');
  matG.position.set(M.x, 0, M.z);
  matG.rotation.y = 0.035;
  const matTex = T.canvasTex(1024, 640, (c, w, h) => {
    c.fillStyle = PAL.rug; c.fillRect(0, 0, w, h);
    const rnd = T.rng(12);
    for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${rnd() > 0.5 ? '255,246,220' : '120,80,30'},${0.05 + rnd() * 0.07})`; c.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 9, 2); }
    c.strokeStyle = PAL.ink; c.lineWidth = 9; c.strokeRect(4.5, 4.5, w - 9, h - 9);
    c.fillStyle = PAL.rugDark;
    c.fillRect(64, 64, w - 128, 56); c.fillRect(64, h - 120, w - 128, 56); c.fillRect(64, 64, 56, h - 128); c.fillRect(w - 120, 64, 56, h - 128);
    c.strokeStyle = 'rgba(58,38,24,0.75)'; c.lineWidth = 4.5; c.strokeRect(64, 64, w - 128, h - 128); c.strokeRect(120, 120, w - 240, h - 240);
    c.strokeStyle = 'rgba(58,38,24,0.4)'; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = 0; i < 26; i++) { // little woven dashes inside the field, like the storyboard
      const x = 170 + rnd() * (w - 340), y = 165 + rnd() * (h - 330);
      if (Math.abs(y - h / 2) < 70 && Math.abs(x - w / 2) < 330) continue;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + 14 + rnd() * 10, y); c.stroke();
    }
    c.fillStyle = 'rgba(58,38,24,0.78)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '112px "Patrick Hand", "Comic Sans MS", cursive';
    c.fillText("oh. it's you.", w / 2, h / 2 + 4);
  }, { key: 'shell:mat' });
  const mMatTop = T.toon('#ffffff', { map: matTex }), mMatSide = T.toon(PAL.rugDark);
  const MAT_T = 0.014;
  const matGeo = new THREE.BoxGeometry(M.w, MAT_T, M.d, 26, 1, 16);
  matGeo.translate(0, MAT_T / 2 + 0.001, 0);
  const matMesh = new THREE.Mesh(matGeo, [mMatSide, mMatSide, mMatTop, mMatSide, mMatSide, mMatSide]);
  const tGeos = [], tr = T.rng(77);
  const KNOT = [0.78, 0.6, 0.34], FRINGE = [0.96, 0.86, 0.64];
  for (let i = 0; i < 11; i++) {
    const x = -M.w / 2 + 0.06 + (i / 10) * (M.w - 0.12);
    tGeos.push(tasselGeo(x, 0.009, -M.d / 2, 0, -1, 0.082, KNOT, FRINGE, (tr() - 0.5) * 0.5), tasselGeo(x, 0.009, M.d / 2, 0, 1, 0.082, KNOT, FRINGE, (tr() - 0.5) * 0.5));
  }
  for (let i = 0; i < 6; i++) {
    const z = -M.d / 2 + 0.08 + (i / 5) * (M.d - 0.16);
    tGeos.push(tasselGeo(-M.w / 2, 0.009, z, -1, 0, 0.082, KNOT, FRINGE, (tr() - 0.5) * 0.5), tasselGeo(M.w / 2, 0.009, z, 1, 0, 0.082, KNOT, FRINGE, (tr() - 0.5) * 0.5));
  }
  const tasselMesh = new THREE.Mesh(mergeGeometries(tGeos), T.toon('#ffffff', { vertexColors: true }));
  tGeos.forEach((q) => q.dispose());
  // spare key, hidden under the north-east corner
  const key = T.group('spare-key');
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0045, 8, 18), mBrass);
  bow.rotation.x = Math.PI / 2;
  key.add(bow, T.at(T.box(0.052, 0.005, 0.007, mBrass, 0.002), 0.04, 0, 0), T.at(T.box(0.008, 0.005, 0.012, mBrass), 0.056, 0, 0.008), T.at(T.box(0.006, 0.005, 0.009, mBrass), 0.045, 0, 0.007));
  key.position.set(0.45, 0.006, -0.22); key.rotation.y = 0.7; key.scale.setScalar(1.6);
  matG.add(matMesh, tasselMesh, key);
  matG.userData.keep = true; // the mat and its tassels are re-shaped by the peel deformer: never baked
  T.shadows(matG, false, true);
  g.add(matG);

  // page-curl deformer shared by the mat and its tassels
  const peelDir = new THREE.Vector2(0.8, -0.6).normalize();
  const PEEL_MAX = (M.w / 2) * peelDir.x + (-M.d / 2) * peelDir.y;
  const deformables = [matGeo, tasselMesh.geometry].map((geo) => ({ geo, attr: geo.attributes.position, base: geo.attributes.position.array.slice() }));
  const matState = { k: 0, applied: 0 };
  function applyPeel(k) {
    const ax = peelDir.x, az = peelDir.y, d0 = PEEL_MAX - 0.4 * k, phiMax = 2.5 * k, Rc = 0.075;
    for (const d of deformables) {
      const a = d.attr.array, b = d.base;
      for (let i = 0; i < b.length; i += 3) {
        const x = b[i], y = b[i + 1], z = b[i + 2];
        const s = x * ax + z * az - d0;
        if (k <= 0 || s <= 0) { a[i] = x; a[i + 1] = y; a[i + 2] = z; continue; }
        const phi = Math.min(s / Rc, phiMax), rest = s - phi * Rc, sn = Math.sin(phi), cs = Math.cos(phi);
        const dl = (Rc - y) * sn + rest * cs - s;
        a[i] = x + ax * dl; a[i + 1] = Rc - (Rc - y) * cs + rest * sn; a[i + 2] = z + az * dl;
      }
      d.attr.needsUpdate = true;
      d.geo.computeVertexNormals();
    }
    matState.applied = k;
  }

  // ---- light switch ----------------------------------------------------------------------------------------------
  const sw = T.group('light-switch');
  sw.position.set(L.LIGHT_SWITCH.x, L.LIGHT_SWITCH.y, R.z1);
  sw.rotation.set(0, Math.PI, 0.02);     // local +z looks into the room
  const mPlastic = T.toon(PAL.paper), mPlasticShade = T.toon(PAL.crtShade);
  const rocker = T.group('rocker');
  rocker.position.set(0, 0, 0.0135);
  rocker.add(T.at(T.box(0.03, 0.058, 0.012, mPlastic, 0.003), 0, 0, 0.002));
  const pilot = T.at(T.sphere(0.0034, T.glow('#ff9a3c', 0.25), 8, 6), 0, -0.019, 0.0085);
  T.noOutline(pilot);
  rocker.add(pilot);
  sw.add(
    T.at(T.box(0.086, 0.126, 0.012, mPlastic, 0.006), 0, 0, 0.006),
    T.at(T.box(0.042, 0.07, 0.004, mPlasticShade, 0.002), 0, 0, 0.0125),
    rocker,
  );
  for (const sy of [0.048, -0.048]) {
    sw.add(T.at(T.cyl(0.0048, 0.0048, 0.003, T.toon(PAL.steel), 10), 0, sy, 0.0128, Math.PI / 2));
    sw.add(T.at(T.box(0.0075, 0.0016, 0.0016, mInk), 0, sy, 0.0146, 0, 0, sy > 0 ? 0.5 : -0.3));
  }
  T.shadows(sw, false, true);
  g.add(sw);

  // ---- first-person arm (storyboard panel 1) ---------------------------------------------------------------------
  // Lives in camera space. The wrist is driven toward a point on the door each frame, so the palm stays planted
  // on the leaf while the camera walks and the door swings; the sleeve stretches from an off-screen elbow.
  const armRoot = T.group('fp-arm');
  armRoot.visible = false;
  const mSkin = T.toon(new THREE.Color(PAL.skin).multiplyScalar(0.8)), mNail = T.toon(new THREE.Color('#f7d9c4').multiplyScalar(0.84));
  const STRIPE = 0.104; // metres per red + yellow pair
  const stripeTex = T.canvasTex(32, 256, (c, w, h) => {
    c.fillStyle = '#cf4638'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ecc04a'; c.fillRect(0, 128, w, 128);
    c.fillStyle = '#4563ad'; c.fillRect(0, 118, w, 13); c.fillRect(0, 246, w, 10); c.fillRect(0, 0, w, 3);
  }, { key: 'shell:sleeve', repeat: [1, 5] });
  const mSleeve = T.toon('#d2d2d2', { map: stripeTex });
  const sleeveProfile = [];
  const fold = (y, at, w) => Math.exp(-(((y - at) / w) ** 2));
  for (let i = 0; i <= 28; i++) { // soft knit: a slow ripple plus two gathered folds toward the wrist
    const y = i / 28;
    sleeveProfile.push([0.092 + (0.066 - 0.092) * y + 0.003 * Math.sin(y * 11) + 0.0055 * fold(y, 0.6, 0.035) + 0.0065 * fold(y, 0.85, 0.04) - 0.004 * fold(y, 0.72, 0.05), y]);
  }
  const sleeve = T.lathe(sleeveProfile, mSleeve, 22);
  const cuffGeo = new THREE.TorusGeometry(0.064, 0.0155, 10, 22);
  cuffGeo.rotateX(Math.PI / 2);
  const cuff = new THREE.Mesh(cuffGeo, T.toon('#a8372d'));
  const HS = 1.3; // chunky
  const hand = T.group('hand');
  const handParts = T.group('hand-parts'); // origin = wrist, +y = fingers, +z = back of the hand, +x = thumb side
  handParts.add(
    T.at(T.sphere(0.04, mSkin, 16, 12), 0, -0.004, 0),                       // wrist
    T.at(T.sphere(0.031, mSkin, 12, 10), 0.034, 0.03, -0.002),               // thumb pad
  );
  const palm = T.sphere(1, mSkin, 22, 16);                                    // one soft mitten shape, no hard corners
  palm.scale.set(0.0555, 0.064, 0.0235); palm.position.set(-0.001, 0.056, 0);
  handParts.add(palm);
  const fingers = [];
  const finger = (x, y, len, r, baseZ, nail = true) => {
    const piv = T.group('finger');
    piv.position.set(x, y, 0);
    const f = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mSkin);
    f.position.y = len / 2;
    piv.add(f);
    if (nail) { const n = T.sphere(r * 0.62, mNail, 10, 8); n.scale.set(1, 1.2, 0.3); n.position.set(0, len + r * 0.1, r * 0.84); piv.add(n); }
    handParts.add(piv);
    fingers.push({ piv, baseZ });
    return piv;
  };
  finger(-0.036, 0.098, 0.05, 0.0112, 0.36);   // pinky
  finger(-0.0125, 0.104, 0.064, 0.0122, 0.13);
  finger(0.0115, 0.105, 0.072, 0.0126, -0.07);
  finger(0.035, 0.1, 0.064, 0.0124, -0.27);    // index
  finger(0.052, 0.034, 0.046, 0.0142, -1.08);
  handParts.scale.setScalar(HS);
  hand.add(handParts);
  armRoot.add(sleeve, cuff, hand);
  armRoot.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
  ctx.camera.add(armRoot);

  const armS = { t: 0 };
  scroll.tween(armS, { t: 1, from: { t: 0 }, ease: 'none' }, P.HAND_START, P.HAND_END);
  const ELBOW = new THREE.Vector3(-0.44, -0.52, -0.4);      // off-screen, lower left
  const P_REST = new THREE.Vector3(-0.4, -0.47, -0.5);      // wrist while hidden
  const P_PRE = new THREE.Vector3(-0.17, -0.19, -0.66);     // wrist mid-reach
  const CONTACT = new THREE.Vector3(0.345, 0.935, LEAF_D + 0.03); // wrist target, leaf-local
  const Q_REST = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0.22, -0.2));
  const Q_ROLL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.1));
  const REACH_MAX = 0.92, REACH_MIN = 0.45, UP_Y = new THREE.Vector3(0, 1, 0);
  const _t = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  const cam = ctx.camera;
  function updateArm(time) {
    const u = armS.t, vis = u > 0.002 && u < 0.998;
    if (armRoot.visible !== vis) armRoot.visible = vis;
    if (!vis) return;
    const reach = backOut(clamp01(u / 0.42), 1.25);
    const plant = smooth(clamp01((u - 0.2) / 0.3));
    const out = cubicIn(clamp01((u - 0.79) / 0.21));
    const hold = plant * (1 - out);
    cam.updateMatrixWorld();
    leaf.updateWorldMatrix(true, false);
    _t.copy(CONTACT); leaf.localToWorld(_t); cam.worldToLocal(_t);
    const dist = _t.length();
    if (dist > REACH_MAX) _t.multiplyScalar(REACH_MAX / dist); else if (dist < REACH_MIN) _t.multiplyScalar(REACH_MIN / Math.max(dist, 0.001));
    _w.copy(P_REST).lerp(P_PRE, reach);
    _w.x += Math.sin(time * 1.7) * 0.004 * (1 - hold); _w.y += Math.sin(time * 2.3) * 0.004 * (1 - hold);
    _w.lerp(_t, plant).lerp(P_REST, out);
    // palm flat on the leaf: door orientation expressed in camera space
    leaf.getWorldQuaternion(_q1); cam.getWorldQuaternion(_q2).invert().multiply(_q1).multiply(Q_ROLL);
    hand.quaternion.copy(Q_REST).slerp(_q2, hold);
    hand.position.copy(_w);
    // squash on impact, fingers pop open
    const hit = Math.sin(Math.PI * clamp01((u - 0.43) / 0.12));
    hand.scale.set(1 + 0.09 * hit, 1 - 0.07 * hit, 1);
    const spread = 0.5 + 0.22 * clamp01(reach) + 0.34 * backOut(clamp01((u - 0.4) / 0.14), 2.6) - 0.3 * out;
    const curl = 0.42 * (1 - plant) + 0.3 * out;
    for (let i = 0; i < fingers.length; i++) { const f = fingers[i]; f.piv.rotation.z = f.baseZ * spread; f.piv.rotation.x = -curl * (i === 4 ? 0.4 : 1); }
    // sleeve from the elbow to the wrist; stripes keep their width as it stretches
    _d.copy(_w).sub(ELBOW);
    const len = _d.length();
    _d.divideScalar(len);
    sleeve.position.copy(ELBOW);
    sleeve.quaternion.setFromUnitVectors(UP_Y, _d);
    sleeve.scale.set(1, len, 1);
    stripeTex.repeat.y = len / STRIPE;
    cuff.position.copy(_w).addScaledVector(_d, -0.004);
    cuff.quaternion.copy(sleeve.quaternion);
  }

  // ---- sounds ----------------------------------------------------------------------------------------------------
  audio.define('knock', (n = 3) => {
    for (let i = 0; i < n; i++) {
      const at = i * 0.17;
      audio.tone({ freq: 168 - i * 6, type: 'triangle', dur: 0.1, vol: 0.4, slide: -70, at });
      audio.tone({ freq: 430, type: 'square', dur: 0.025, vol: 0.06, at });
      audio.noise({ dur: 0.045, vol: 0.3, freq: 760, q: 1.4, at });
    }
  });
  audio.define('pat', () => { audio.tone({ freq: 118, type: 'sine', dur: 0.09, vol: 0.26, slide: -40 }); audio.noise({ dur: 0.05, vol: 0.14, freq: 520, q: 0.8 }); });
  audio.define('matflap', () => { audio.noise({ dur: 0.26, vol: 0.2, filter: 'lowpass', freq: 620, q: 0.6, slide: -380 }); audio.tone({ freq: 90, dur: 0.08, vol: 0.12, at: 0.18 }); });
  audio.define('tink', () => { audio.tone({ freq: 2350, dur: 0.3, vol: 0.06 }); audio.tone({ freq: 3520, dur: 0.18, vol: 0.03 }); audio.noise({ dur: 0.03, vol: 0.12, freq: 3000, q: 2 }); });
  audio.define('leverclack', () => { audio.noise({ dur: 0.035, vol: 0.32, freq: 1800, q: 2.4 }); audio.tone({ freq: 260, type: 'triangle', dur: 0.05, vol: 0.14, at: 0.02 }); audio.noise({ dur: 0.03, vol: 0.2, freq: 2400, q: 2, at: 0.16 }); });

  // ---- behaviour -------------------------------------------------------------------------------------------------
  const doorOpen = () => clamp01(pivot.rotation.y / D.openAngle);
  scroll.tween(pivot.rotation, { y: D.openAngle, from: { y: 0 }, ease: 'power2.inOut' }, P.DOOR_START, P.DOOR_END);
  scroll.cross(P.DOOR_START + 0.002, (dir) => {
    if (dir > 0) { audio.sfx('creak'); dipLever(0.32); } else audio.sfx('latch');
  });
  scroll.cross(P.HAND_START + (P.HAND_END - P.HAND_START) * 0.46, (dir) => { if (dir > 0) audio.sfx('pat'); });
  scroll.cross(P.DOOR_END - 0.006, (dir) => { // the swing runs out of push: a little overshoot, then it settles
    if (dir < 0) return;
    gsap.killTweensOf(leaf.rotation);
    gsap.timeline().to(leaf.rotation, { y: 0.03, duration: 0.16, ease: 'power2.out' }).to(leaf.rotation, { y: 0, duration: 1.2, ease: 'elastic.out(1, 0.32)' });
  });

  function dipLever(amount = 0.5) {
    for (const lv of levers) {
      gsap.killTweensOf(lv.rotation);
      // the two levers are mirrored on z, so the same sign dips both
      gsap.timeline().to(lv.rotation, { z: amount, duration: 0.1, ease: 'power2.out' }).to(lv.rotation, { z: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.35)' });
    }
  }
  function rattle(strength = 1) {
    gsap.killTweensOf(leaf.rotation); gsap.killTweensOf(leaf.position);
    leaf.rotation.y = 0; leaf.position.z = 0;
    const tl = gsap.timeline();
    for (let i = 0; i < 3; i++) {
      const at = i * 0.17, a = 0.014 * strength * (1 - i * 0.15);
      tl.to(leaf.rotation, { y: a, duration: 0.04, ease: 'power2.out' }, at).to(leaf.rotation, { y: 0, duration: 0.13, ease: 'power1.in' }, at + 0.04);
      tl.to(leaf.position, { z: -0.003, duration: 0.04 }, at).to(leaf.position, { z: 0, duration: 0.1 }, at + 0.04);
    }
    tl.to(leaf.rotation, { y: -0.004 * strength, duration: 0.06 }, 0.52).to(leaf.rotation, { y: 0, duration: 0.5, ease: 'elastic.out(1.4, 0.3)' }, 0.58);
    for (const lv of levers) { gsap.killTweensOf(lv.rotation); gsap.fromTo(lv.rotation, { z: 0.1 }, { z: 0, duration: 0.9, ease: 'elastic.out(1.6, 0.18)' }); }
  }
  const KNOCK_LINES = ['Nobody answers. It’s unlocked — scroll.', 'Still unlocked. Still just a scroll away.', 'You knock like a process server.'];
  let knocks = 0;
  function knock() {
    audio.sfx('knock');
    rattle(1);
    knocks++;
    if (knocks % 3 === 0) ui.toast(KNOCK_LINES[(knocks / 3 - 1) % KNOCK_LINES.length]);
  }
  let walkingUntil = 0;
  function tryHandle() {
    audio.sfx('leverclack');
    dipLever(0.55);
    const now = performance.now();
    if (scroll.p < P.DOOR_START && now > walkingUntil) { walkingUntil = now + 3400; scroll.goTo('room', { duration: 3.2 }); }
    else if (now > walkingUntil) rattle(0.5);
  }

  let sconceOn = true;
  const sconceFx = { v: 1 };
  function setSconce(on) {
    on = !!on;
    if (on === sconceOn) return;
    sconceOn = on;
    gsap.killTweensOf(sconceFx);
    if (on) gsap.timeline().to(sconceFx, { v: 0.7, duration: 0.05 }).to(sconceFx, { v: 0.15, duration: 0.07 }).to(sconceFx, { v: 1, duration: 0.3, ease: 'power2.out' });
    else gsap.to(sconceFx, { v: 0, duration: 0.22, ease: 'power2.in' });
  }
  function toggleSconce() {
    setSconce(!sconceOn);
    audio.sfx('switch'); audio.sfx('tink');
    gsap.killTweensOf(lantern.rotation);
    gsap.fromTo(lantern.rotation, { z: 0.2 }, { z: 0, duration: 2.6, ease: 'elastic.out(1.1, 0.16)' });
    gsap.fromTo(lantern.rotation, { x: -0.07 }, { x: 0, duration: 2.1, ease: 'elastic.out(1, 0.2)' });
    return sconceOn;
  }

  const PLATE_LINES = ['CITO. The engraver charged by the letter.', 'Solid brass. Hollow title. Kidding. Mostly.'];
  let plateHits = 0;
  function tapPlate() {
    audio.sfx('ding');
    gsap.killTweensOf(namePlate.rotation); gsap.killTweensOf(namePlate.scale);
    gsap.fromTo(namePlate.rotation, { z: 0.09 }, { z: -0.012, duration: 1.3, ease: 'elastic.out(1.2, 0.22)' });
    gsap.fromTo(namePlate.scale, { x: 1.06, y: 0.95 }, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1.3, 0.4)' });
    gsap.fromTo(mPlateFace, { emissiveIntensity: 1.5 }, { emissiveIntensity: 0.22, duration: 0.9, ease: 'power2.out' });
    ui.toast(PLATE_LINES[plateHits++ % PLATE_LINES.length]);
  }

  let matPeeks = 0;
  function peekMat() {
    audio.sfx('matflap');
    gsap.killTweensOf(matState);
    gsap.timeline()
      .to(matState, { k: 1, duration: 0.5, ease: 'back.out(1.6)' })
      .to(matState, { k: 0, duration: 0.55, ease: 'bounce.out', delay: 1.5, onStart: () => audio.sfx('matflap') });
    if (matPeeks++ === 0) ui.toast('Spare key under the mat. I am the security team.');
  }

  let lightsOn = true;
  const ROCK = 0.2;
  rocker.rotation.x = ROCK;
  function setLights(on, silent = false) {
    on = !!on;
    if (on === lightsOn) return;
    lightsOn = on;
    gsap.killTweensOf(rocker.rotation);
    gsap.to(rocker.rotation, { x: on ? ROCK : -ROCK, duration: 0.14, ease: 'back.out(3)' });
    T.setGlow(pilot.material, '#ff9a3c', on ? 0.25 : 2.6);
    if (!silent) audio.sfx('switch');
    bus.emit('lights:main', on);
  }
  bus.on('lights:main', (on) => setLights(on, true)); // the LED card can flip the mains too: keep the rocker honest

  // ---- interactions ----------------------------------------------------------------------------------------------
  interact.add(leaf, { id: 'door', label: 'The door', hint: 'Click to knock', always: true, onClick: knock });
  for (const hs of [handleHall, handleRoom]) {
    interact.add(hs, {
      id: hs === handleHall ? 'door-handle' : 'door-handle-inside', label: 'Door handle', always: true,
      hint: () => (scroll.p < P.DOOR_START ? 'Click to walk in' : 'Click to jiggle'), onClick: tryHandle,
    });
  }
  interact.add(namePlate, { id: 'nameplate', label: 'Chad Keith, CITO', hint: 'Click to polish', always: true, onClick: tapPlate });
  interact.add(sconce, { id: 'sconce', label: 'Hall lantern', hint: () => (sconceOn ? 'Click to switch off' : 'Click to switch on'), always: true, onClick: toggleSconce });
  interact.add(matG, { id: 'entry-mat', label: 'Entry mat', hint: 'Click to look under it', highlight: [matMesh], onClick: peekMat });
  interact.add(sw, { id: 'light-switch', label: 'Light switch', hint: () => (lightsOn ? 'Click: lights off' : 'Click: lights on'), onClick: () => setLights(!lightsOn) });

  // ---- per-frame ---------------------------------------------------------------------------------------------------
  let lastOpen = -1, lastSconce = -1, lastLevel = -1, hallK = HALL_DIM;
  const hemi = engine.lights.hemi, HEMI_BASE = hemi.intensity || 2;
  engine.onUpdate((dt, time) => {
    const open = doorOpen();
    const level = Math.min(1.25, hemi.intensity / HEMI_BASE);
    const moved = Math.abs(open - lastOpen) > 0.0005;
    if (moved) {
      lastOpen = open;
      hallK = HALL_DIM + (HALL_LIT - HALL_DIM) * smooth(clamp01(open * 1.4));
      for (let i = 0; i < hallMats.length; i++) hallMats[i].m.color.copy(hallMats[i].lit).multiplyScalar(hallK);
      patchMat.opacity = 0.26 * (1 - smooth(clamp01(open * 2.2)));
      patch.visible = patchMat.opacity > 0.004;
    }
    if (moved || Math.abs(level - lastLevel) > 0.002) {
      lastLevel = level;
      for (let i = 0; i < lifted.length; i++) { const l = lifted[i]; l.m.emissiveIntensity = l.k * level * (l.hall ? hallK : 1); }
      // the frosted door glass is unlit: let it follow the room behind it, so a dark office reads dark from the hallway
      const gk = clamp01((level - 0.18) / 0.44), gb = 0.2 + 0.8 * smooth(gk);
      glassMat.color.setRGB(gb * (0.8 + 0.2 * gk), gb * (0.88 + 0.12 * gk), gb);
      glintMat.opacity = 0.2 + 0.35 * gk;
    }
    // lantern: gentle filament flicker
    const flick = sconceFx.v * (1 + 0.035 * Math.sin(time * 13.1) * Math.sin(time * 4.3));
    if (Math.abs(flick - lastSconce) > 0.002) {
      lastSconce = flick;
      halo.material.opacity = HALO_A * flick;
      poolMat.opacity = POOL_A * flick;
      bulbMat.color.copy(bulbMat.userData.glowBase).multiplyScalar(0.28 + 2.02 * flick);
    }
    const p = scroll.p, inHall = p <= 0.125 ? 1 : p >= 0.172 ? 0 : 1 - smooth((p - 0.125) / 0.047);
    sconceLight.intensity = SCONCE_I * lastSconce * inHall;
    if (matState.k !== matState.applied) applyPeel(matState.k);
    updateArm(time);
  });

  ctx.scene.add(g);

  const api = {
    group: g,
    cove: { y: SOF_Y, inset: COVE.inset, drop: COVE.drop, lip: COVE.lip, ceilY: R.h, x0: R.x0 + COVE.inset, x1: R.x1 - COVE.inset, z0: R.z0 + COVE.inset, z1: R.z1 - COVE.inset },
    door: { pivot, leaf, lever: levers[0], levers, get open() { return doorOpen(); } },
    setDoorOpen(t) { pivot.rotation.y = clamp01(t) * D.openAngle; },
    knock, tryHandle, peekMat,
    setLights, get lightsOn() { return lightsOn; },
    lightSwitch: sw, mat: matG,
    hall: { group: hallG, sconce, lantern, light: sconceLight, namePlate, runner, setSconce, toggleSconce, get sconceOn() { return sconceOn; } },
    arm: { root: armRoot, hand },
  };
  bake(g, { interact }); // draw-call diet (core/bake.js): fixed parts fold per material inside each rigid group
  return api;
}
