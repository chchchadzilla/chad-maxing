// Lighting the visitor can play with: addressable LED strips (ceiling cove, window head, TV bias, under-desk),
// six recessed downlights (the "main lights"), a floor lamp with a pull chain, and a wall controller + control card.
//
// API (ctx.room.lights):
//   setColor('#rrggbb')  setBrightness(0..1)  setMode('solid'|'breathe'|'rainbow'|'chase'|'party'|'fire')
//   setPower(bool)       LED strips on/off (sweeps on segment by segment)
//   setMain(bool)        ceiling downlights: bright room vs. moody room where the LED colour takes over
//   setLamp(bool) / toggleLamp()
//   openPanel()          the control card (ui.panel id "led")
//   state                { power, color, brightness, mode, lamp, main }  (LED part persists in localStorage "office.led")
// Bus: listens to "lights:main" (boolean, from the wall switch); emits "led" (state) on every change.
// Interactives: led-cove, led-window, led-tv, led-desk, led-controller, floor-lamp.

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sunSafe } from './shell.js';
import { bake } from '../core/bake.js';

const TAU = Math.PI * 2;
const LAYER_HIT = 2; // pick-only layer: the raycaster sees it, no camera renders it
const MODES = ['solid', 'breathe', 'rainbow', 'chase', 'party', 'fire'];
const MODE_LABEL = { solid: 'Solid', breathe: 'Breathe', rainbow: 'Rainbow', chase: 'Chase', party: 'Party', fire: 'Fire' };
const SWATCHES = [
  ['#ffb547', 'Fortuity gold'], ['#ffe1b0', 'Warm white'], ['#ff4d3d', 'Deadline red'], ['#ff4fb8', 'Flamingo'],
  ['#8b5cff', 'Purple'], ['#3c8cff', 'Blue'], ['#27e0c6', 'Teal'], ['#5fe36a', 'Green'],
];
const PARTY = [[1, 0.06, 0.45], [0, 0.8, 1], [1, 0.75, 0.04], [0.45, 0.08, 1], [0.08, 1, 0.22], [1, 0.26, 0.02]];
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export async function build(ctx) {
  const { THREE, T, L, engine, interact, scroll, audio, bus, ui, gsap } = ctx;
  const R = L.ROOM, PAL = T.PAL;
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: './styles/lights.css' }));

  const g = T.group('lights');
  const ceilY = R.h;

  // ------------------------------------------------------------------ state -------------------
  const state = { power: true, color: '#ffb547', brightness: 0.8, mode: 'solid', lamp: true, main: true };
  try {
    const s = JSON.parse(localStorage.getItem('office.led') || 'null');
    if (s && typeof s === 'object') {
      if (typeof s.power === 'boolean') state.power = s.power;
      if (/^#[0-9a-f]{6}$/i.test(s.color)) state.color = s.color;
      if (Number.isFinite(s.brightness)) state.brightness = clamp01(s.brightness);
      if (MODES.includes(s.mode)) state.mode = s.mode;
      if (typeof s.lamp === 'boolean') state.lamp = s.lamp;
    }
  } catch { /* private mode or junk: defaults */ }
  const save = () => {
    try { localStorage.setItem('office.led', JSON.stringify({ power: state.power, color: state.color, brightness: state.brightness, mode: state.mode, lamp: state.lamp })); } catch { /* ignore */ }
  };
  const base = new THREE.Color(state.color);
  const fx = { reveal: 0, level: 0, main: 1, lamp: state.lamp ? 1 : 0 };
  let present = scroll.p >= L.P.LED_ON; // LEDs stay dark while the visitor is still in the hallway
  let dirty = true;

  // ------------------------------------------------------------------ strips ------------------
  const OFF = [0.4, 0.38, 0.34]; // unlit diffuser
  const ledMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const haloMat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const channelM = sunSafe(T.toon('#f4eee0'));
  // soft glow around every LED: two crossed additive quads per segment (keeps the hue; bloom alone would clip it to white)
  const glowTex = T.puffTex('#ffffff', { size: 64 });
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const glowGeo = new THREE.BufferGeometry();
  {
    const q = 0.12;
    glowGeo.setAttribute('position', new THREE.Float32BufferAttribute([-q, 0, -q, q, 0, -q, q, 0, q, -q, 0, q, -q, -q, 0, q, -q, 0, q, q, 0, -q, q, 0], 3));
    glowGeo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    glowGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  }
  // smooth falloff for a textured halo: V runs across the ribbon (0 = inner edge, V_PEAK = on the LED line, 1 = outer edge)
  const V_PEAK = 0.2;
  const falloffTex = T.canvasTex(4, 256, (c2, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = 1 - (y + 0.5) / h;
      let f;
      if (v < V_PEAK) { const u = v / V_PEAK; f = u * u * (3 - 2 * u); }
      else { const d = (v - V_PEAK) / (1 - V_PEAK), e = clamp01((d - 0.7) / 0.3); f = Math.exp(-Math.pow(d * 3.4, 1.2)) * (1 - e * e * (3 - 2 * e)); }
      const q = Math.round(f * 255);
      c2.fillStyle = `rgb(${q},${q},${q})`; c2.fillRect(0, y, w, 1);
    }
  }, { srgb: false, aniso: 1 });
  const haloTexMat = new THREE.MeshBasicMaterial({ map: falloffTex, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const strips = [];
  const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

  /**
   * One addressable strip along a polyline.
   *  face: direction the LEDs point · reveal: [from, to] slice of the power-on sweep
   *  halo: { axis, value, half, side } additive wash painted on the surface the strip lights (ceiling / wall / floor)
   *        or { ring: true, value, inner, outer, gain } = a soft rounded frame of light on the wall behind a closed strip
   *  lamps: [{ pos, base, dist, from, to }] shadowless PointLights fed by the mean colour of segments from..to (0..1)
   *  glow: false = no per-LED glow quads (for strips you only ever see by their wash) · dim: LED brightness multiplier
   *  zone: { wide, thick, out, lift } click target per edge: `out` shifts it away from the loop's centre, `lift` along face
   *  outline: same shape for the slim boxes the gold hover outline is drawn around
   */
  function addStrip({ id, label, pts, closed = false, spacing = 0.1, face, reveal, halo, lamps = [], channel = true, glow: wantGlow = true, dim = 1, zone = {}, outline = {} }) {
    const P = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const faceV = new THREE.Vector3(face[0], face[1], face[2]);
    const edges = [];
    let total = 0;
    for (let e = 0; e < (closed ? P.length : P.length - 1); e++) {
      const a = P[e], b = P[(e + 1) % P.length], len = a.distanceTo(b);
      edges.push({ a, b, len, dir: b.clone().sub(a).normalize(), start: total, first: 0, count: 0 });
      total += len;
    }
    const segs = [];
    for (const ed of edges) {
      ed.first = segs.length; ed.count = Math.max(1, Math.round(ed.len / spacing));
      for (let k = 0; k < ed.count; k++) { const d = ((k + 0.5) * ed.len) / ed.count; segs.push({ pos: ed.a.clone().addScaledVector(ed.dir, d), ed, u: ed.start + d }); }
    }
    const N = segs.length;
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(spacing * 0.76, 0.014, 0.032), ledMat, N);
    const glow = wantGlow ? new THREE.InstancedMesh(glowGeo, glowMat, N) : null;
    const m4 = new THREE.Matrix4(), zAxis = new THREE.Vector3(), col = new THREE.Color();
    segs.forEach((s, i) => {
      zAxis.crossVectors(s.ed.dir, faceV).normalize();
      m4.makeBasis(s.ed.dir, faceV, zAxis).setPosition(s.pos.x, s.pos.y, s.pos.z);
      mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setRGB(OFF[0], OFF[1], OFF[2]));
      if (!glow) return;
      m4.setPosition(s.pos.x + faceV.x * 0.012, s.pos.y + faceV.y * 0.012, s.pos.z + faceV.z * 0.012);
      glow.setMatrixAt(i, m4); glow.setColorAt(i, col.setRGB(0, 0, 0));
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; mesh.name = `led-${id}`;
    T.noOutline(mesh); g.add(mesh);
    if (glow) { glow.instanceMatrix.needsUpdate = true; glow.frustumCulled = false; glow.renderOrder = 4; T.noOutline(glow); g.add(glow); }

    // mounting channel behind the LEDs, fat pick-only click targets, and slim boxes for the gold hover outline
    // (outlining the LEDs themselves lights up a hundred little boxes at once)
    const centre = new THREE.Vector3(); for (const p of P) centre.add(p); centre.multiplyScalar(1 / P.length);
    const hit = T.group(`led-${id}-hit`), marks = T.group(`led-${id}-outline`);
    const edgeBox = (ed, spec, wide, thick, grow = 0) => {
      const mid = ed.a.clone().add(ed.b).multiplyScalar(0.5);
      zAxis.crossVectors(ed.dir, faceV).normalize();
      m4.makeBasis(ed.dir, faceV, zAxis);
      const b = new THREE.Mesh(new THREE.BoxGeometry(ed.len + grow, spec.thick ?? thick, spec.wide ?? wide), proxyMat);
      b.quaternion.setFromRotationMatrix(m4);
      const away = zAxis.dot(mid.clone().sub(centre)) >= 0 ? 1 : -1;
      b.position.copy(mid).addScaledVector(zAxis, away * (spec.out ?? 0)).addScaledVector(faceV, spec.lift ?? 0);
      return b;
    };
    const chGeos = [];
    for (const ed of edges) {
      if (channel) {
        const mid = ed.a.clone().add(ed.b).multiplyScalar(0.5);
        zAxis.crossVectors(ed.dir, faceV).normalize();
        const cg = new THREE.BoxGeometry(ed.len + 0.04, 0.018, 0.05);
        cg.applyMatrix4(m4.makeBasis(ed.dir, faceV, zAxis).setPosition(mid.x - faceV.x * 0.015, mid.y - faceV.y * 0.015, mid.z - faceV.z * 0.015));
        chGeos.push(cg);
      }
      hit.add(edgeBox(ed, zone, 0.12, 0.09));
      marks.add(edgeBox(ed, outline, 0.04, 0.02, (outline.grow ?? 0)));
    }
    if (chGeos.length) {
      const ch = new THREE.Mesh(chGeos.length > 1 ? mergeGeometries(chGeos) : chGeos[0], channelM);
      if (chGeos.length > 1) chGeos.forEach((q) => q.dispose());
      ch.castShadow = false; ch.receiveShadow = true; ch.name = `led-${id}-channel`; g.add(ch);
    }
    hit.traverse((o) => o.layers.set(LAYER_HIT));
    T.noOutline(marks); marks.visible = false;
    g.add(hit, marks);

    // halo ribbon
    let haloMesh = null, stations = null, prof = null;
    if (halo && halo.ring) {
      // rounded frame of light: stations walk the loop, fanning the outward normal around each corner; the falloff
      // across the ribbon comes from a texture, so there are no facets to see
      const ax = halo.axis, FAN = 6, nrm = [];
      for (const ed of edges) {
        const n = new THREE.Vector3().crossVectors(AX[ax], ed.dir).normalize(), mid = ed.a.clone().add(ed.b).multiplyScalar(0.5);
        if (n.dot(mid.sub(centre)) < 0) n.negate();
        nrm.push(n);
      }
      stations = [];
      const put = (p, n, seg) => { const q = p.clone(); q[ax] = halo.value; stations.push({ p: q, a: n.clone(), seg, gain: 1 }); };
      edges.forEach((ed, ei) => {
        const prev = (ei - 1 + edges.length) % edges.length;
        for (let k = 0; k <= FAN; k++) { const u = k / FAN; put(ed.a, nrm[prev].clone().lerp(nrm[ei], u).normalize(), u < 0.5 ? edges[prev].first + edges[prev].count - 1 : ed.first); }
        for (let k = 0; k < ed.count; k++) put(segs[ed.first + k].pos, nrm[ei], ed.first + k);
      });
      stations.push({ ...stations[0] });
      prof = [[-halo.inner, 1, 0], [0, 1, V_PEAK], [halo.outer, 1, 1]];
      const K = 3, M = stations.length;
      const pos = new Float32Array(M * K * 3), colr = new Float32Array(M * K * 3), uv = new Float32Array(M * K * 2), idx = [];
      stations.forEach((s, j) => prof.forEach((pf, k) => {
        const o = (j * K + k) * 3;
        pos[o] = s.p.x + s.a.x * pf[0]; pos[o + 1] = s.p.y + s.a.y * pf[0]; pos[o + 2] = s.p.z + s.a.z * pf[0];
        uv[(j * K + k) * 2] = 0.5; uv[(j * K + k) * 2 + 1] = pf[2];
      }));
      for (let j = 0; j < M - 1; j++) for (let k = 0; k < K - 1; k++) { const a = j * K + k, b = a + K; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const hg = new THREE.BufferGeometry();
      hg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      hg.setAttribute('color', new THREE.BufferAttribute(colr, 3));
      hg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      hg.setIndex(idx);
      haloMesh = new THREE.Mesh(hg, haloTexMat); haloMesh.frustumCulled = false; haloMesh.renderOrder = 3;
      T.noOutline(haloMesh); g.add(haloMesh);
    } else if (halo) {
      const hn = AX[halo.axis], across = (ed) => new THREE.Vector3().crossVectors(hn, ed.dir).normalize();
      stations = [];
      const centre = new THREE.Vector3(); for (const p of P) centre.add(p); centre.multiplyScalar(1 / P.length);
      const push = (p, a, seg, gain, ed = null) => {
        const q = p.clone(); q[halo.axis] = halo.value;
        const st = { p: q, a, seg, gain, dir: null, da: 0, db: 0, inner: 0 };
        if (ed && closed) { st.dir = ed.dir; st.da = p.distanceTo(ed.a); st.db = p.distanceTo(ed.b); st.inner = Math.sign(a.dot(centre.clone().sub(p))) || 1; }
        stations.push(st);
      };
      edges.forEach((ed, ei) => {
        const a = across(ed), prev = edges[(ei - 1 + edges.length) % edges.length];
        if (closed || ei > 0) { const ap = across(prev), mit = ap.clone().add(a).multiplyScalar(1 / (1 + ap.dot(a))); push(ed.a, mit, ed.first, 1); }
        else push(ed.a.clone().addScaledVector(ed.dir, -0.25), a, ed.first, 0);
        for (let k = 0; k < ed.count; k++) push(segs[ed.first + k].pos, a, ed.first + k, 1, ed);
      });
      if (closed) stations.push({ ...stations[0] });
      else { const ed = edges[edges.length - 1]; push(ed.b.clone().addScaledVector(ed.dir, 0.25), across(ed), N - 1, 0); }
      prof = halo.side ? [[0, 1], [0.3 * halo.side, 0.55], [0.62 * halo.side, 0.18], [halo.side, 0]] : [[-1, 0], [-0.55, 0.2], [-0.22, 0.7], [0, 1], [0.22, 0.7], [0.55, 0.2], [1, 0]];
      const K = prof.length, M = stations.length;
      const pos = new Float32Array(M * K * 3), colr = new Float32Array(M * K * 3), idx = [];
      stations.forEach((s, j) => prof.forEach((pf, k) => {
        const o = (j * K + k) * 3, off = pf[0] * halo.half;
        let sh = 0;
        if (s.dir && off * s.inner > 0) { const d = Math.abs(off); if (d > s.da) sh = d - s.da; else if (d > s.db) sh = -(d - s.db); }
        pos[o] = s.p.x + s.a.x * off + (s.dir ? s.dir.x * sh : 0); pos[o + 1] = s.p.y + s.a.y * off + (s.dir ? s.dir.y * sh : 0); pos[o + 2] = s.p.z + s.a.z * off + (s.dir ? s.dir.z * sh : 0);
      }));
      for (let j = 0; j < M - 1; j++) for (let k = 0; k < K - 1; k++) { const a = j * K + k, b = a + K; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const hg = new THREE.BufferGeometry();
      hg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      hg.setAttribute('color', new THREE.BufferAttribute(colr, 3));
      hg.setIndex(idx);
      haloMesh = new THREE.Mesh(hg, haloMat); haloMesh.frustumCulled = false; haloMesh.renderOrder = 3;
      T.noOutline(haloMesh); g.add(haloMesh);
    }

    const lampObjs = lamps.map((l) => {
      const light = new THREE.PointLight('#ffffff', 0, l.dist ?? 8, 2);
      light.position.set(l.pos[0], l.pos[1], l.pos[2]); light.castShadow = false; light.layers.enable(T.LAYER_FX);
      g.add(light);
      return { light, base: l.base, from: Math.floor((l.from ?? 0) * N), to: Math.ceil((l.to ?? 1) * N) };
    });

    const strip = { id, label, mesh, glow, segs, N, reveal, halo: haloMesh, stations, prof, gain: halo?.gain ?? 1, dim, lamps: lampObjs, rgb: new Float32Array(N * 3), hit, marks };
    strips.push(strip);
    interact.add(hit, {
      id: `led-${id}`, label, hint: 'Click to change the colour', highlight: marks.children,
      onHover: (over) => { marks.visible = over; },
      onClick: () => { audio.sfx('led-tick'); api.openPanel(); },
    });
    return strip;
  }

  // 1. ceiling cove perimeter: starts above the door and runs clockwise (west, north, east) back to the door
  const coveSpec = ctx.room.shell?.cove;
  const coveY = Number.isFinite(coveSpec?.y) ? coveSpec.y : 2.86, inset = Number.isFinite(coveSpec?.inset) ? coveSpec.inset : 0.35;
  const cx0 = R.x0 + inset, cx1 = R.x1 - inset, cz0 = R.z0 + inset, cz1 = R.z1 - inset;
  addStrip({
    id: 'cove', label: 'Cove lights', closed: true, face: [0, -1, 0], reveal: [0, 0.86],
    pts: [[0, coveY, cz1], [cx0, coveY, cz1], [cx0, coveY, cz0], [cx1, coveY, cz0], [cx1, coveY, cz1]],
    halo: { axis: 'y', value: ceilY - 0.006, half: 0.62, gain: 0.5 },
    lamps: [{ pos: [-1.8, 1.95, 0.2], base: 1.5, dist: 9, from: 0, to: 0.5 }, { pos: [1.8, 1.95, 0.2], base: 1.5, dist: 9, from: 0.5, to: 1 }],
    channel: !coveSpec,
  });
  if (!coveSpec) { // no cove ledge from the shell: hang the channel off the ceiling on little standoffs
    const rodM = T.toon(PAL.steel);
    const rod = (x, z) => { const m = T.cyl(0.006, 0.006, ceilY - coveY - 0.016, rodM, 8); m.position.set(x, (ceilY + coveY + 0.016) / 2, z); m.castShadow = false; g.add(m); g.add(T.at(T.cyl(0.016, 0.012, 0.012, rodM, 10), x, ceilY - 0.006, z)); };
    for (let x = cx0; x <= cx1 + 0.01; x += (cx1 - cx0) / 5) { rod(x, cz0); rod(x, cz1); }
    for (let z = cz0 + (cz1 - cz0) / 5; z < cz1 - 0.01; z += (cz1 - cz0) / 5) { rod(cx0, z); rod(cx1, z); }
  }
  // 2. along the window head (on the header wall, washing the ceiling)
  const WN = L.WINDOWS;
  if (coveSpec) { // tucked under the soffit just in front of the shade cassettes, grazing light down the glass
    const wy = coveY - 0.009, wz = R.z0 + 0.2;
    addStrip({
      id: 'window', label: 'Window lights', face: [0, -1, 0], reveal: [0.3, 0.56],
      pts: [[R.x0 + 0.42, wy, wz], [R.x1 - 0.42, wy, wz]],
      halo: { axis: 'z', value: R.z0 + 0.15, half: 0.85, side: -1, gain: 0.34 },
      lamps: [{ pos: [0, 2.0, R.z0 + 1.2], base: 0.9, dist: 7 }],
    });
  } else {
    addStrip({
      id: 'window', label: 'Window lights', face: [0, 0, 1], reveal: [0.3, 0.56],
      pts: [[R.x0 + 0.12, WN.head + 0.135, R.z0 + 0.018], [R.x1 - 0.12, WN.head + 0.135, R.z0 + 0.018]],
      halo: { axis: 'y', value: ceilY - 0.008, half: 0.75, side: -1, gain: 0.45 },
      lamps: [{ pos: [0, 2.0, R.z0 + 1.2], base: 0.9, dist: 7 }],
    });
  }
  // 3. bias light: stuck to the back of the TV, 7 cm in from its edge, pointing at the wall. From the couch you never
  //    see an LED, only the soft frame of light it throws (a ring halo standing just proud of the wall mouldings).
  const TV = L.TV, TV_IN = 0.07, tw = TV.w / 2 - TV_IN, th = TV.h / 2 - TV_IN, tvx = R.x1 - 0.031;
  addStrip({
    id: 'tv', label: 'TV bias light', closed: true, spacing: 0.085, face: [1, 0, 0], reveal: [0.6, 0.78],
    pts: [[tvx, TV.y - th, TV.z - tw], [tvx, TV.y + th, TV.z - tw], [tvx, TV.y + th, TV.z + tw], [tvx, TV.y - th, TV.z + tw]],
    halo: { ring: true, axis: 'x', value: R.x1 - 0.022, inner: 0.1, outer: 0.62, gain: 0.8 },
    lamps: [{ pos: [TV.x - 1.15, TV.y, TV.z], base: 0.45, dist: 6 }],
    channel: false, glow: false, dim: 0.55,
    zone: { wide: 0.1, thick: 0.03, out: TV_IN + 0.055, lift: 0.014 },       // a band of bare wall just outside the panel
    outline: { wide: 0.012, thick: 0.01, out: TV_IN + 0.016, lift: 0.014, grow: 2 * TV_IN + 0.044 },
  });
  // 4. under the front edge of the desk
  const D = L.DESK, dy = D.topY - D.topT / 2 - 0.012, dz = D.z + D.d / 2 - 0.05;
  addStrip({
    id: 'desk', label: 'Desk underglow', face: [0, -1, 0], reveal: [0.5, 0.64],
    pts: [[D.x - D.w / 2 + 0.08, dy, dz], [D.x + D.w / 2 - 0.08, dy, dz]],
    halo: { axis: 'y', value: 0.009, half: 0.6, gain: 0.42 },
    lamps: [{ pos: [D.x, 0.5, dz + 0.5], base: 0.3, dist: 4 }],
  });

  // ------------------------------------------------------------------ pattern engine ----------
  let cr = 0, cg = 0, cb = 0;
  function hue(h) {
    const x = (h - Math.floor(h)) * 6, i = x | 0, f = x - i;
    let r, gg, b;
    if (i === 0) { r = 1; gg = f; b = 0; } else if (i === 1) { r = 1 - f; gg = 1; b = 0; } else if (i === 2) { r = 0; gg = 1; b = f; }
    else if (i === 3) { r = 0; gg = 1 - f; b = 1; } else if (i === 4) { r = f; gg = 0; b = 1; } else { r = 1; gg = 0; b = 1 - f; }
    cr = r * r; cg = gg * gg; cb = b * b;
  }
  function pattern(mode, u, t) {
    switch (mode) {
      case 'breathe': { const k = 0.22 + 0.78 * (0.5 - 0.5 * Math.cos(t * 1.5)); cr = base.r * k; cg = base.g * k; cb = base.b * k; break; }
      case 'rainbow': hue(u * 0.085 - t * 0.075); break;
      case 'chase': {
        const ph = u * 0.24 - t * 0.6, f = ph - Math.floor(ph), k = 0.05 + f * f * f * f, w = f > 0.92 ? (f - 0.92) * 9 : 0;
        cr = base.r * k + w; cg = base.g * k + w; cb = base.b * k + w; break;
      }
      case 'party': {
        const bt = t * 2.6, beat = Math.floor(bt), blk = Math.floor(u / 0.7);
        const c = PARTY[(((blk * 73856093) ^ (beat * 19349663)) >>> 0) % 6], dec = 1 - (bt - beat), k = 0.4 + 0.85 * dec * dec;
        cr = c[0] * k; cg = c[1] * k; cb = c[2] * k; break;
      }
      case 'fire': {
        const n = clamp01(0.5 + 0.3 * Math.sin(u * 2.3 + t * 1.9) + 0.24 * Math.sin(u * 7.3 - t * 5.3 + Math.sin(t * 3.1 + u * 1.3)) + 0.1 * Math.sin(u * 19 + t * 11));
        cr = 0.45 + 0.75 * n; cg = 0.03 + 0.5 * n * n; cb = 0.004 + 0.07 * n * n * n; break;
      }
      default: cr = base.r; cg = base.g; cb = base.b;
    }
  }

  function paintStrips(t) {
    const mode = state.mode, lvl = fx.level, br = state.brightness;
    const ledGain = 0.25 + 0.95 * br, moody = 1 - fx.main, glowGain = (0.1 + 0.3 * br) * (0.75 + 0.5 * moody);
    const haloGain = br * (0.13 + 0.5 * moody), lightGain = br * (0.45 + 2.1 * moody);
    for (let s = 0; s < strips.length; s++) {
      const st = strips[s], N = st.N, rgb = st.rgb, arr = st.mesh.instanceColor.array, ga = st.glow ? st.glow.instanceColor.array : null, r0 = st.reveal[0], rs = st.reveal[1] - r0;
      const lg = ledGain * st.dim;
      for (let i = 0; i < N; i++) {
        const w = clamp01((fx.reveal - (r0 + (i / N) * rs)) / 0.035);
        if (w > 0) pattern(mode, st.segs[i].u, t); else { cr = cg = cb = 0; }
        const a = w * lvl, o = i * 3, head = w > 0 && w < 1 ? (1 - w) * 1.6 * st.dim : 0;
        rgb[o] = cr * a; rgb[o + 1] = cg * a; rgb[o + 2] = cb * a;
        arr[o] = OFF[0] * (1 - a) + cr * a * lg + head; arr[o + 1] = OFF[1] * (1 - a) + cg * a * lg + head; arr[o + 2] = OFF[2] * (1 - a) + cb * a * lg + head;
        if (ga) { ga[o] = (rgb[o] + head * 0.4) * glowGain; ga[o + 1] = (rgb[o + 1] + head * 0.4) * glowGain; ga[o + 2] = (rgb[o + 2] + head * 0.4) * glowGain; }
      }
      st.mesh.instanceColor.needsUpdate = true; if (st.glow) st.glow.instanceColor.needsUpdate = true;
      if (st.halo) {
        const ca = st.halo.geometry.attributes.color, c = ca.array, K = st.prof.length, hg = haloGain * st.gain;
        for (let j = 0; j < st.stations.length; j++) {
          const sj = st.stations[j], o = sj.seg * 3, k0 = hg * sj.gain;
          for (let k = 0; k < K; k++) { const q = (j * K + k) * 3, kk = k0 * st.prof[k][1]; c[q] = rgb[o] * kk; c[q + 1] = rgb[o + 1] * kk; c[q + 2] = rgb[o + 2] * kk; }
        }
        ca.needsUpdate = true;
      }
      for (let l = 0; l < st.lamps.length; l++) {
        const lp = st.lamps[l]; let r = 0, gg = 0, b = 0;
        for (let i = lp.from; i < lp.to; i++) { r += rgb[i * 3]; gg += rgb[i * 3 + 1]; b += rgb[i * 3 + 2]; }
        const n = Math.max(1, lp.to - lp.from), mx = Math.max(r, gg, b, 1e-4) / n;
        lp.light.color.setRGB(r / n / mx, gg / n / mx, b / n / mx);
        lp.light.intensity = lp.base * mx * lightGain;
      }
    }
  }

  audio.define('led-tick', () => audio.tone({ freq: 1500, type: 'square', dur: 0.018, vol: 0.05 }));
  audio.define('led-sweep', () => { for (let i = 0; i < 14; i++) audio.tone({ freq: 420 + i * 95, dur: 0.11, vol: 0.03, at: i * 0.12 }); audio.noise({ dur: 1.8, vol: 0.022, filter: 'highpass', freq: 5000, q: 0.5 }); audio.tone({ freq: 1760, dur: 0.6, vol: 0.05, at: 1.75 }); });
  audio.define('led-off', () => audio.tone({ freq: 620, dur: 0.35, vol: 0.06, slide: -420 }));
  audio.define('led-mode', () => { audio.tone({ freq: 880, dur: 0.07, vol: 0.06 }); audio.tone({ freq: 1320, dur: 0.1, vol: 0.05, at: 0.06 }); });
  audio.define('lamp-chain', () => { audio.noise({ dur: 0.025, vol: 0.3, freq: 3200, q: 3 }); audio.noise({ dur: 0.03, vol: 0.35, freq: 1900, q: 2, at: 0.09 }); audio.tone({ freq: 210, dur: 0.05, vol: 0.1, at: 0.09, type: 'triangle' }); });

  function applyPower(sweep, silent) {
    const on = state.power && present;
    gsap.killTweensOf(fx, 'reveal,level');
    if (on) {
      if (sweep) {
        fx.level = 1;
        gsap.fromTo(fx, { reveal: 0 }, { reveal: 1.06, duration: 2.3, ease: 'power1.inOut' });
        if (!silent) audio.sfx('led-sweep');
      } else { fx.level = 1; fx.reveal = 1.06; }
    } else {
      gsap.to(fx, { level: 0, duration: 0.45, ease: 'power2.out', onComplete: () => { fx.reveal = 0; dirty = true; } });
      if (!silent) audio.sfx('led-off');
    }
    dirty = true;
  }

  // ------------------------------------------------------------------ downlights --------------
  const cans = [];
  {
    const ringM = T.toon(PAL.trim);
    const spillTex = T.puffTex('rgba(255,236,196,1)', { size: 128 });
    for (const z of [-1.25, 1.35]) for (const x of [-2.3, 0, 2.3]) {
      const c = T.group('downlight'); c.position.set(x, ceilY, z);
      const ring = T.lathe([[0.074, -0.012], [0.086, -0.019], [0.118, -0.017], [0.121, -0.009], [0.112, -0.003], [0.074, -0.003]], ringM, 28);
      ring.castShadow = false;
      const glowM = T.glow('#ffe9c4', 2.2);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.073, 24), glowM); disc.rotation.x = Math.PI / 2; disc.position.y = -0.008;
      const spillM = new THREE.MeshBasicMaterial({ map: spillTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.12, toneMapped: false });
      const spill = T.plane(1.15, 1.15, spillM); spill.rotation.x = Math.PI / 2; spill.position.y = -0.004; spill.renderOrder = 2;
      T.noOutline(disc); T.noOutline(spill);
      c.add(ring, disc, spill);
      g.add(c);
      cans.push({ glowM, spillM });
    }
  }
  const canOn = new THREE.Color('#ffe9c4'), canOff = new THREE.Color('#8f866f');
  const hemi = engine.lights.hemi, fill = engine.lights.fill;
  const baseHemi = hemi.intensity, baseFill = fill.intensity;
  let dayK = 1; // daylight 0..1 from the windows module (1 when it is not loaded)
  function applyMain() {
    const k = fx.main;
    const win = ctx.room.windows;
    if (win && 'mainLevel' in win) win.mainLevel = k; else hemi.intensity = baseHemi * (0.42 + 0.58 * k);
    const offFill = 0.1 + 0.3 * dayK; // with the ceiling off, the bounce light from the door side is whatever daylight is left
    fill.intensity = baseFill * (offFill + (1 - offFill) * k);
    for (let i = 0; i < cans.length; i++) {
      cans[i].glowM.color.copy(canOff).lerp(canOn, k).multiplyScalar(0.55 + 1.0 * k);
      cans[i].spillM.opacity = 0.12 * k;
    }
    dirty = true;
  }

  // ------------------------------------------------------------------ floor lamp --------------
  const lamp = T.group('floor-lamp');
  const LAMP = { x: -3.2, z: 1.85 };
  lamp.position.set(LAMP.x, 0, LAMP.z);
  lamp.rotation.z = 0.014; // a little wonk
  const brassM = T.toon(PAL.brass, { steps: 4 }), brassDark = T.toon('#a37f34');
  // weighted foot, turned stem with knuckles, socket
  lamp.add(T.lathe([[0, 0], [0.185, 0], [0.2, 0.01], [0.2, 0.026], [0.185, 0.036], [0.11, 0.046], [0.06, 0.06], [0.04, 0.085], [0.034, 0.12], [0, 0.12]], brassM, 36));
  lamp.add(T.lathe([[0.03, 0.12], [0.046, 0.15], [0.03, 0.185], [0.02, 0.2]], brassDark, 20));
  lamp.add(T.at(T.cyl(0.016, 0.019, 1.2, brassM, 14), 0, 0.8, 0));
  lamp.add(T.lathe([[0.017, 0.6], [0.036, 0.625], [0.04, 0.65], [0.036, 0.675], [0.017, 0.7]], brassDark, 20));
  lamp.add(T.lathe([[0.016, 1.06], [0.027, 1.075], [0.027, 1.09], [0.016, 1.105]], brassDark, 16));
  lamp.add(T.lathe([[0.016, 1.38], [0.03, 1.395], [0.034, 1.44], [0.026, 1.47], [0.02, 1.5]], brassDark, 20));
  const lampHead = T.group('lamp-head'); lampHead.position.y = 1.58;
  // pleated linen shade with a trim band; the same canvas drives the glow so the pleats stay readable when lit
  const shadeTex = T.canvasTex(512, 256, (c2, w, h) => {
    const r = T.rng(17);
    c2.fillStyle = '#e2c890'; c2.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) {
      const x = (i / 32) * w, pw = w / 32;
      const gr = c2.createLinearGradient(x, 0, x + pw, 0);
      gr.addColorStop(0, 'rgba(120,82,36,0.3)'); gr.addColorStop(0.22, 'rgba(255,246,214,0.22)'); gr.addColorStop(0.7, 'rgba(255,246,214,0)'); gr.addColorStop(1, 'rgba(120,82,36,0.22)');
      c2.fillStyle = gr; c2.fillRect(x, 0, pw + 1, h);
    }
    for (let i = 0; i < 60; i++) { c2.fillStyle = `rgba(110,76,36,${0.05 + r() * 0.08})`; c2.fillRect(r() * w, r() * h, 20 + r() * 50, 1.5); }
    for (const [y, hh] of [[0, 18], [h - 26, 26]]) { c2.fillStyle = '#b98d4c'; c2.fillRect(0, y, w, hh); c2.fillStyle = 'rgba(58,38,24,0.5)'; c2.fillRect(0, y === 0 ? hh - 2 : y, w, 2); }
    c2.fillStyle = 'rgba(255,236,190,0.6)';
    for (let x = 6; x < w; x += 16) c2.fillRect(x, h - 15, 6, 3); // stitches on the bottom band
  });
  shadeTex.wrapS = THREE.RepeatWrapping;
  const shadeM = T.toon('#ffffff', { map: shadeTex, side: THREE.DoubleSide, emissive: '#ffb25c', emissiveMap: shadeTex, emissiveIntensity: 0 });
  const SH = { rt: 0.14, rb: 0.25, h: 0.3 };
  const lampShade = T.lathe([[SH.rb, -SH.h / 2], [SH.rb - 0.03, -SH.h / 2 + 0.07], [SH.rt + 0.035, SH.h / 2 - 0.09], [SH.rt, SH.h / 2]], shadeM, 32);
  const rimM = T.toon('#c9a665');
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(SH.rt, 0.008, 8, 32), rimM); rimTop.rotation.x = Math.PI / 2; rimTop.position.y = SH.h / 2;
  const rimBot = new THREE.Mesh(new THREE.TorusGeometry(SH.rb, 0.011, 8, 36), rimM); rimBot.rotation.x = Math.PI / 2; rimBot.position.y = -SH.h / 2;
  for (let i = 0; i < 3; i++) { // spider that holds the shade
    const a = (i / 3) * TAU, arm = T.cyl(0.004, 0.004, SH.rt, brassDark, 6);
    arm.position.set(Math.cos(a) * SH.rt * 0.5, SH.h / 2 - 0.004, Math.sin(a) * SH.rt * 0.5); arm.rotation.set(0, -a, Math.PI / 2); lampHead.add(arm);
  }
  lampHead.add(T.at(T.lathe([[0, 0], [0.014, 0], [0.006, 0.008], [0.012, 0.014], [0.02, 0.03], [0.012, 0.046], [0, 0.05]], brassM, 16), 0, SH.h / 2 - 0.006, 0)); // finial
  const bulbM = T.glow('#ffe2ae', 0.5);
  const bulb = T.at(T.sphere(0.05, bulbM, 16, 12), 0, -0.05, 0);
  const puffWarm = T.puffTex('rgba(255,206,140,1)', { size: 128 });
  const addMat = (opacity) => new THREE.MeshBasicMaterial({ map: puffWarm, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity, toneMapped: false });
  const lampHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffWarm, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false }));
  lampHalo.scale.set(0.95, 0.95, 1); lampHalo.renderOrder = 2;
  T.noOutline(bulb); T.noOutline(lampHalo);
  lampHead.add(lampShade, rimTop, rimBot, bulb, lampHalo);
  const chain = T.group('lamp-chain'); chain.position.set(0.09, -0.07, 0.06);
  for (let i = 0; i < 9; i++) chain.add(T.at(T.sphere(0.0058, brassDark, 8, 6), 0, -0.012 - i * 0.021, 0)); // bead chain
  chain.add(T.at(T.lathe([[0, 0], [0.012, 0.004], [0.016, 0.02], [0.009, 0.04], [0, 0.044]], brassM, 14), 0, -0.24, 0));
  lampHead.add(chain);
  lamp.add(lampHead);
  { // cord wandering off to a wall outlet (local space: the west wall is at x = R.x0 - LAMP.x)
    const wx = R.x0 - LAMP.x, V = (x, y, z) => new THREE.Vector3(x, y, z);
    const path = new THREE.CatmullRomCurve3([V(-0.15, 0.02, 0.1), V(-0.24, 0.008, 0.26), V(-0.2, 0.008, 0.44), V(-0.31, 0.008, 0.56), V(wx + 0.05, 0.03, 0.6), V(wx + 0.035, 0.2, 0.6), V(wx + 0.03, 0.3, 0.6)]);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.006, 6), T.toon('#4a3626'));
    const outlet = T.group('outlet'); outlet.position.set(wx + 0.004, 0.31, 0.6); outlet.rotation.y = Math.PI / 2;
    outlet.add(T.at(T.box(0.075, 0.115, 0.01, T.toon('#fbf6ea'), 0.008), 0, 0, 0.005));
    outlet.add(T.at(T.box(0.03, 0.036, 0.022, T.toon('#3a2b20'), 0.006), 0, -0.012, 0.018)); // plug
    const slotM = T.toon('#5a4636');
    for (const sx of [-1, 1]) outlet.add(T.at(T.box(0.005, 0.014, 0.002, slotM), sx * 0.009, 0.03, 0.0105));
    lamp.add(cord, outlet);
  }
  T.shadows(lamp);
  lampShade.castShadow = false; // the lit shade should not throw a hard sun shadow blob
  g.add(lamp);
  // where the light lands: a pool on the floor and a wash up the wall (additive, so they cost nothing and never blow out)
  const lampPool = T.plane(1.7, 1.7, addMat(0)); lampPool.rotation.x = -Math.PI / 2; lampPool.position.set(LAMP.x + 0.12, 0.012, LAMP.z); lampPool.renderOrder = 2;
  const lampWash = T.plane(1.9, 2.1, addMat(0)); lampWash.rotation.y = Math.PI / 2; lampWash.position.set(R.x0 + 0.04, 1.62, LAMP.z); lampWash.renderOrder = 2;
  T.noOutline(lampPool); T.noOutline(lampWash);
  g.add(lampPool, lampWash);
  // the real light sits out in the room so it warms the couch corner without scorching the shade itself
  const lampLight = new THREE.PointLight('#ffc98a', 0, 6, 2);
  lampLight.position.set(LAMP.x + 0.85, 1.5, LAMP.z - 0.5); lampLight.castShadow = false; lampLight.layers.enable(T.LAYER_FX);
  g.add(lampLight);
  const lampOn = new THREE.Color('#ffe2ae');
  function applyLamp() {
    const k = fx.lamp;
    shadeM.emissiveIntensity = 0.52 * k;
    bulbM.color.copy(lampOn).multiplyScalar(0.35 + 1.1 * k);
    lampHalo.material.opacity = 0.12 * k;
    lampPool.material.opacity = 0.16 * k; lampWash.material.opacity = 0.13 * k;
    lampPool.visible = lampWash.visible = k > 0.004;
    lampLight.intensity = 0.6 * k;
  }
  interact.add(lamp, {
    id: 'floor-lamp', label: 'Floor lamp', hint: () => (state.lamp ? 'Pull the chain: off' : 'Pull the chain: on'),
    onClick: () => api.toggleLamp(),
  });

  // ------------------------------------------------------------------ wall controller ---------
  const LS = L.LIGHT_SWITCH;
  const ctl = T.group('led-controller');
  ctl.position.set(LS.x + 0.135, LS.y, R.z1 - 0.001); // the brief said +0.22, which lands on the panel moulding: this sits on clear wall beside the switch
  ctl.rotation.y = Math.PI; // faces into the room
  ctl.rotation.z = -0.012;
  ctl.add(T.at(T.box(0.094, 0.15, 0.014, T.toon('#fbf6ea'), 0.012), 0, 0, 0.007));
  ctl.add(T.at(T.box(0.08, 0.136, 0.004, T.toon('#ece3cf'), 0.009), 0, 0, 0.0145));
  const dial = T.group('dial'); dial.position.set(0, 0.022, 0.0165);
  const wheelTex = T.canvasTex(128, 128, (c2, w) => {
    c2.clearRect(0, 0, w, w);
    for (let i = 0; i < 72; i++) {
      c2.fillStyle = `hsl(${i * 5}, 92%, 58%)`;
      c2.beginPath(); c2.moveTo(w / 2, w / 2); c2.arc(w / 2, w / 2, w / 2 - 2, (i / 72) * TAU - 0.01, ((i + 1) / 72) * TAU + 0.01); c2.closePath(); c2.fill();
    }
    c2.fillStyle = '#fbf6ea'; c2.beginPath(); c2.arc(w / 2, w / 2, w * 0.27, 0, TAU); c2.fill();
    c2.strokeStyle = '#3a2618'; c2.lineWidth = 4; c2.beginPath(); c2.arc(w / 2, w / 2, w / 2 - 3, 0, TAU); c2.stroke(); c2.beginPath(); c2.arc(w / 2, w / 2, w * 0.27, 0, TAU); c2.stroke();
  });
  dial.add(T.at(T.cyl(0.034, 0.036, 0.012, T.toon('#f3ead6'), 28), 0, 0, 0.006, Math.PI / 2, 0, 0));
  const wheel = new THREE.Mesh(new THREE.CircleGeometry(0.033, 32), T.flat('#ffffff', { map: wheelTex, transparent: true }));
  wheel.position.z = 0.0125; T.noOutline(wheel); dial.add(wheel);
  const dotM = T.glow(state.color, 1.5);
  const dot = T.at(T.sphere(0.0105, dotM, 14, 10), 0, 0, 0.012); dot.scale.z = 0.55; T.noOutline(dot); dial.add(dot);
  ctl.add(dial);
  const tagTex = T.cardTex({ w: 192, h: 64, bg: null, size: 50, text: 'MOOD' });
  const tag = T.plane(0.054, 0.018, T.flat('#ffffff', { map: tagTex, transparent: true, depthWrite: false }));
  tag.position.set(0, -0.042, 0.0168); T.noOutline(tag); ctl.add(tag);
  for (const sx of [-1, 1]) ctl.add(T.at(T.cyl(0.0035, 0.0035, 0.003, T.toon(PAL.steel), 8), sx * 0.032, -0.062, 0.0165, Math.PI / 2, 0, 0)); // screws
  T.shadows(ctl, false, true);
  g.add(ctl);
  interact.add(ctl, {
    id: 'led-controller', label: 'Mood lighting', hint: 'Click for colours and modes', highlight: [dial],
    onClick: () => {
      audio.sfx('click');
      gsap.fromTo(dial.rotation, { z: 0 }, { z: -TAU, duration: 0.9, ease: 'back.out(1.6)' });
      gsap.fromTo(dial.scale, { x: 0.86, y: 0.86 }, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1.2, 0.4)' });
      api.openPanel();
    },
  });

  // ------------------------------------------------------------------ control card ------------
  let panel = null, refs = null;
  function buildPanel() {
    const h = ui.h;
    refs = { swatches: [], modes: [] };
    refs.power = h('button', { class: 'led-switch', type: 'button', onclick: () => { audio.sfx('switch'); api.setPower(!state.power); } }, h('i'), h('span', { text: 'LEDs' }));
    refs.main = h('button', { class: 'led-switch', type: 'button', onclick: () => { audio.sfx('switch'); api.setMain(!state.main); } }, h('i'), h('span', { text: 'Ceiling' }));
    refs.lamp = h('button', { class: 'led-switch', type: 'button', onclick: () => api.toggleLamp() }, h('i'), h('span', { text: 'Lamp' }));
    for (const [c, name] of SWATCHES) {
      const b = h('button', { class: 'led-swatch', type: 'button', title: name, 'aria-label': name, onclick: () => { audio.sfx('led-tick'); api.setColor(c, { solid: true }); } });
      b.style.setProperty('--c', c); b.dataset.c = c; refs.swatches.push(b);
    }
    refs.custom = h('input', { type: 'color', class: 'led-custom', 'aria-label': 'Custom colour', title: 'Pick any colour', oninput: (e) => api.setColor(e.target.value, { solid: true }) });
    refs.bright = h('input', { type: 'range', class: 'led-range', min: '5', max: '100', step: '1', 'aria-label': 'Brightness', oninput: (e) => api.setBrightness(Number(e.target.value) / 100) });
    refs.pct = h('em', { class: 'led-pct' });
    for (const m of MODES) {
      const b = h('button', { class: 'led-mode', type: 'button', text: MODE_LABEL[m], onclick: () => { audio.sfx('led-mode'); api.setMode(m); } });
      b.dataset.m = m; refs.modes.push(b);
    }
    return h('div', { class: 'led-panel' },
      h('div', { class: 'led-row led-switches' }, refs.power, refs.main, refs.lamp),
      h('div', { class: 'led-label', text: 'Colour' }),
      h('div', { class: 'led-swatches' }, refs.swatches, h('label', { class: 'led-pick', title: 'Pick any colour' }, refs.custom)),
      h('div', { class: 'led-label' }, 'Brightness', refs.pct),
      refs.bright,
      h('div', { class: 'led-label', text: 'Mode' }),
      h('div', { class: 'led-modes' }, refs.modes),
      h('p', { class: 'led-note', text: 'Best with the ceiling lights off. Obviously.' }));
  }
  function refresh() {
    T.setGlow(dotM, state.color, state.power ? 1.6 : 0.5);
    if (!panel || !refs) return;
    const setOn = (el, on) => { el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); };
    setOn(refs.power, state.power); setOn(refs.main, state.main); setOn(refs.lamp, state.lamp);
    for (const b of refs.swatches) setOn(b, b.dataset.c.toLowerCase() === state.color.toLowerCase());
    for (const b of refs.modes) setOn(b, b.dataset.m === state.mode);
    if (refs.custom.value !== state.color) refs.custom.value = state.color;
    const pct = String(Math.round(state.brightness * 100));
    if (document.activeElement !== refs.bright) refs.bright.value = pct;
    refs.pct.textContent = `${pct}%`;
    panel.el.style.setProperty('--led', state.color);
    panel.el.classList.toggle('led-off', !state.power);
  }
  const changed = () => { dirty = true; save(); refresh(); bus.emit('led', state); };

  // ------------------------------------------------------------------ API ---------------------
  const api = {
    group: g, state, modes: MODES, strips,
    setColor(c, { solid = false } = {}) {
      if (!/^#[0-9a-f]{6}$/i.test(c)) return;
      state.color = c.toLowerCase(); base.set(state.color);
      if (solid && (state.mode === 'rainbow' || state.mode === 'party' || state.mode === 'fire')) state.mode = 'solid';
      changed();
    },
    setBrightness(v) { state.brightness = clamp01(Number(v) || 0); changed(); },
    setMode(m) { if (!MODES.includes(m)) return; state.mode = m; changed(); },
    setPower(on, { sweep = true, silent = false } = {}) {
      on = !!on;
      if (on === state.power) return;
      state.power = on; applyPower(sweep, silent); changed();
    },
    setMain(on, { silent = true } = {}) {
      on = !!on;
      if (on === state.main) return;
      state.main = on;
      if (!silent) audio.sfx('switch');
      gsap.to(fx, { main: on ? 1 : 0, duration: on ? 0.45 : 0.9, ease: 'power2.inOut', overwrite: 'auto', onUpdate: applyMain });
      refresh(); bus.emit('led', state);
      // keep the wall switch in step when the card flips it (the shell re-emits "lights:main"; re-entry is ignored above)
      const shell = ctx.room.shell;
      if (shell?.setLights) shell.setLights(on, true); else bus.emit('lights:main', on);
    },
    setLamp(on, { silent = false } = {}) {
      on = !!on;
      if (!silent) {
        audio.sfx('lamp-chain');
        gsap.fromTo(chain.position, { y: -0.125 }, { y: -0.07, duration: 0.9, ease: 'elastic.out(1.3, 0.3)' });
        gsap.fromTo(chain.rotation, { z: 0.28 }, { z: 0, duration: 1.6, ease: 'elastic.out(1, 0.2)' });
        gsap.fromTo(lampHead.scale, { x: 1.06, y: 0.9, z: 1.06 }, { x: 1, y: 1, z: 1, duration: 0.8, ease: 'elastic.out(1.1, 0.35)' });
        gsap.fromTo(lampHead.rotation, { z: -0.07 }, { z: 0, duration: 1.3, ease: 'elastic.out(1, 0.25)' });
      }
      if (on === state.lamp) return;
      state.lamp = on;
      gsap.to(fx, { lamp: on ? 1 : 0, duration: on ? 0.16 : 0.3, ease: 'power2.out', overwrite: 'auto', onUpdate: applyLamp });
      save(); refresh(); bus.emit('led', state);
    },
    toggleLamp() { api.setLamp(!state.lamp); },
    openPanel() {
      if (panel) { gsap.fromTo(panel.el, { rotate: -1.5 }, { rotate: 0, duration: 0.5, ease: 'elastic.out(1.2, 0.4)', clearProps: 'rotate' }); return panel; }
      panel = ui.panel({ id: 'led', title: 'Mood lighting', className: 'led-card', content: buildPanel(), onClose: () => { panel = null; refs = null; } });
      refresh();
      return panel;
    },
    closePanel() { panel?.close(); },
  };

  bus.on('lights:main', (on) => api.setMain(!!on));

  // story: dark in the hallway; the strips sweep on around the room as the door opens
  scroll.cross(L.P.LED_ON, (dir) => {
    present = dir > 0;
    if (state.power) applyPower(true, dir < 0);
  });
  if (present) applyPower(false, true);

  applyMain(); applyLamp(); refresh();
  engine.onUpdate((dt, t) => {
    const dl = ctx.room.windows?.daylight;
    if (dl !== undefined && Math.abs(dl - dayK) > 0.004) { dayK = dl; applyMain(); }
    const anim = state.mode !== 'solid' && fx.level > 0;
    if (!dirty && !anim && !gsap.isTweening(fx)) return;
    dirty = false;
    paintStrips(t);
  });

  bake(g, { interact }); // draw-call diet (core/bake.js)
  ctx.scene.add(g);
  return api;
}
