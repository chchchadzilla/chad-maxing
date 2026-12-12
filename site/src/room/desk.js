// The desk station (storyboard panels 5 + 6): wooden desk with a scooped front edge, a chunky beige PC running
// Chadows 95, sticky notes, speaker, a waving gnome, a stapler with doodled paperwork, a leather chair, a lamp,
// and a cardboard box labelled PROD that catches fire the first time the machine boots.
//
// Contract: api.crtScreen is an unrotated PlaneGeometry(L.CRT.screenW, L.CRT.screenH) at exactly
// (L.CRT.screenCx, screenCy, screenZ). core/domscreen.js pins the real DOM OS onto it, ABOVE the canvas, so
// nothing in this file may sit between the seated / final rail poses and that quad.
import * as THREE from 'three';
import { bake } from '../core/bake.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const clamp = THREE.MathUtils.clamp;
const HAND = '"Patrick Hand", "Comic Sans MS", cursive';

// ---------------------------------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------------------------------
function rrPath(p, w, h, r, cx = 0, cy = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.absarc(x1 - r, y0 + r, r, -HALF, 0, false);
  p.lineTo(x1, y1 - r); p.absarc(x1 - r, y1 - r, r, 0, HALF, false);
  p.lineTo(x0 + r, y1); p.absarc(x0 + r, y1 - r, r, HALF, Math.PI, false);
  p.lineTo(x0, y0 + r); p.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return p;
}

/** Loft of superellipse cross-sections along z. secs: [{ z, w, h, n = 5, x = 0, y = 0 }]. Repeat a section for a crease. */
function loft(secs, N = 36) {
  const pos = [], idx = [];
  const ring = (s) => {
    const e = 2 / (s.n ?? 5), start = pos.length / 3;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * TAU, c = Math.cos(a), si = Math.sin(a);
      pos.push((s.x || 0) + Math.sign(c) * Math.pow(Math.abs(c), e) * s.w / 2, (s.y || 0) + Math.sign(si) * Math.pow(Math.abs(si), e) * s.h / 2, s.z);
    }
    return start;
  };
  const flip = secs[secs.length - 1].z < secs[0].z;
  const tri = (a, b, c) => { if (flip) idx.push(a, c, b); else idx.push(a, b, c); };
  const starts = secs.map(ring);
  for (let i = 0; i < secs.length - 1; i++) {
    for (let k = 0; k < N; k++) {
      const a = starts[i] + k, b = starts[i] + (k + 1) % N, c = starts[i + 1] + (k + 1) % N, d = starts[i + 1] + k;
      tri(a, b, d); tri(b, c, d);
    }
  }
  const cap = (s, end) => {
    const st = ring(s), c = pos.length / 3;
    pos.push(s.x || 0, s.y || 0, s.z);
    for (let k = 0; k < N; k++) { const a = st + k, b = st + (k + 1) % N; if (end) tri(c, a, b); else tri(c, b, a); }
  };
  cap(secs[0], false); cap(secs[secs.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Tube along a curve with a radius that may vary: rFn(t) or a number. Capped. */
function tube(curve, segs = 40, radial = 8, rFn = 0.004) {
  const fr = curve.computeFrenetFrames(segs, false);
  const R = typeof rFn === 'function' ? rFn : () => rFn;
  const pos = [], idx = [], p = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, p);
    const r = R(i / segs), n = fr.normals[i], b = fr.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r;
      pos.push(p.x + c * n.x + s * b.x, p.y + c * n.y + s * b.y, p.z + c * n.z + s * b.z);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + (j + 1) % radial, c = (i + 1) * radial + (j + 1) % radial, d = (i + 1) * radial + j;
    idx.push(a, b, d, b, c, d);
  }
  for (const end of [0, 1]) {
    curve.getPointAt(end, p);
    const c = pos.length / 3, st = end ? segs * radial : 0;
    pos.push(p.x, p.y, p.z);
    for (let j = 0; j < radial; j++) { const a = st + j, b = st + (j + 1) % radial; if (end) idx.push(c, a, b); else idx.push(c, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData = { segs, radial };
  return g;
}
const spline = (pts) => new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])), false, 'centripetal');

// ---------------------------------------------------------------------------------------------------------
export async function build(ctx) {
  const { T, L, engine, interact, scroll, audio, bus, state, ui, gsap } = ctx;
  const P = T.PAL, DY = L.DESK_TOP_Y;
  const g = T.group('desk');
  const rnd = T.rng(1995);
  const PROJECTS = ctx.PROJECTS || [], byId = ctx.byId || {};

  const C = {
    beige: '#cbc2ab', beigeD: '#b0a68c', beigeL: '#d5cdba', keyA: '#d4ccb9', keyB: '#aea48b', slot: '#3b3632', dark: '#2c2826',
    deskTop: '#c8854a', deskEdge: '#96592b', deskSide: '#b06f39', deskDark: '#7d4c24',
    leather: '#8a563b', leatherD: '#623a27', chrome: '#c9cdd2', card: '#cfa36b', cardIn: '#a67d4d', char: '#2f2623',
    gnBlue: '#3f6fb0', boot: '#6b4326', beard: '#d8d4ca', lampGreen: '#2a6a50',
    white: '#d2cdc1', lit: '#cacaca', skin: '#e0b38a',   // "white" sits well under 1.0: the room's light rig adds up to ~1.5x on top faces and anything brighter blooms
  };
  const m = {
    beige: T.toon(C.beige), beigeD: T.toon(C.beigeD), beigeL: T.toon(C.beigeL), dark: T.toon(C.dark), slot: T.toon(C.slot),
    steel: T.toon(P.steel, { steps: 4 }), steelD: T.toon(P.steelDark), chrome: T.toon(C.chrome, { steps: 4 }),
    woodSide: T.toon(C.deskSide), woodEdge: T.toon(C.deskEdge), woodDark: T.toon(C.deskDark),
    leather: T.toon(C.leather), leatherD: T.toon(C.leatherD), brass: T.toon(P.brass, { steps: 4 }),
    red: T.toon(P.red), paper: T.toon(C.white), black: T.toon('#26211f'),
  };
  const mk = (geo, mat) => new THREE.Mesh(geo, mat);
  // rounded boxes cost 588 triangles each at the toolkit default; small radii cannot show that many facets
  const box = (w, h, d, mat, r = 0) => T.box(w, h, d, mat, r, r >= 0.012 ? 3 : r >= 0.005 ? 2 : 1);
  const noCast = (o) => { o.traverse((c) => { c.userData.noCast = true; }); return o; };
  const fx = (o) => { T.noOutline(o); return noCast(o); };
  const hand = (c, size) => { c.font = `${size}px ${HAND}`; };
  const osActive = () => document.body.classList.contains('os-active');
  const tmpV = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  // --- custom one-shots ------------------------------------------------------------------------------------
  audio.define('desk-squeak', () => {
    for (let i = 0; i < 5; i++) audio.tone({ freq: 620 + Math.random() * 260 + i * 40, type: 'sawtooth', dur: 0.07, vol: 0.035, at: i * 0.06, slide: 120 });
    audio.noise({ dur: 0.5, vol: 0.05, freq: 500, q: 0.8, slide: 300 });
  });
  audio.define('desk-tray', () => {
    audio.tone({ freq: 95, type: 'sawtooth', dur: 0.75, vol: 0.05, slide: 40 });
    audio.noise({ dur: 0.7, vol: 0.05, freq: 1400, q: 3 });
    audio.tone({ freq: 900, type: 'square', dur: 0.02, vol: 0.05, at: 0.74 });
  });
  audio.define('desk-hello', () => {
    audio.tone({ freq: 392, type: 'triangle', dur: 0.12, vol: 0.14, slide: 130 });
    audio.tone({ freq: 587, type: 'triangle', dur: 0.2, vol: 0.14, at: 0.13, slide: 90 });
  });
  audio.define('desk-rattle', () => { for (let i = 0; i < 6; i++) audio.noise({ dur: 0.03, vol: 0.12, freq: 2400 + Math.random() * 2600, q: 4, at: i * 0.045 + Math.random() * 0.02 }); });
  audio.define('desk-sizzle', () => audio.noise({ dur: 1.3, vol: 0.14, filter: 'highpass', freq: 5200, q: 0.4 }));
  audio.define('desk-sip', () => { audio.noise({ dur: 0.28, vol: 0.06, freq: 1500, q: 2.5, slide: 900 }); audio.tone({ freq: 210, dur: 0.07, vol: 0.14, at: 0.55, type: 'triangle' }); });
  audio.define('desk-blip', (v = 0.5) => audio.tone({ freq: 330 + 520 * v, type: 'triangle', dur: 0.09, vol: 0.16 }));

  // =========================================================================================================
  // THE DESK
  // =========================================================================================================
  const D = L.DESK, DX0 = D.x - D.w / 2, DX1 = D.x + D.w / 2, DZB = D.z - D.d / 2, DZF = D.z + D.d / 2;
  const frontZ = (x) => DZF + 0.125 * ((x - L.CRT.x) / 1.3) ** 2; // scooped: nominal depth at the monitor, flaring toward the ends
  {
    const s = new THREE.Shape(), rb = 0.03, rf = 0.075;
    s.moveTo(DX0 + rb, -DZB); s.lineTo(DX1 - rb, -DZB);
    s.quadraticCurveTo(DX1, -DZB, DX1, -DZB - rb);
    s.lineTo(DX1, -frontZ(DX1) + rf);
    s.quadraticCurveTo(DX1, -frontZ(DX1), DX1 - rf, -frontZ(DX1 - rf));
    for (let i = 1; i <= 40; i++) { const x = DX1 - rf + (DX0 + rf - (DX1 - rf)) * (i / 40); s.lineTo(x, -frontZ(x)); }
    s.quadraticCurveTo(DX0, -frontZ(DX0), DX0, -frontZ(DX0) + rf);
    s.lineTo(DX0, -DZB - rb);
    s.quadraticCurveTo(DX0, -DZB, DX0 + rb, -DZB);
    const bt = 0.013;
    const geo = new THREE.ExtrudeGeometry(s, { depth: D.topT - bt * 2, bevelEnabled: true, bevelThickness: bt, bevelSize: bt, bevelOffset: -bt, bevelSegments: 3, curveSegments: 8 });
    const topTex = T.woodTex({ base: C.deskTop, planks: 5, seed: 23, seams: false, key: 'desk-top-wood', repeat: [0.42, 1.05] });
    const top = mk(geo, [T.toon('#ffffff', { map: topTex }), m.woodEdge]);
    top.rotation.x = -HALF; top.position.y = D.topY - D.topT / 2 + bt; top.name = 'desk-top';
    g.add(top);

    // side supports with feet, modesty panel, back stretcher
    for (const sx of [DX0 + 0.075, DX1 - 0.075]) {
      g.add(T.at(box(0.05, 0.70, 0.66, m.woodSide, 0.014), sx, 0.365, -2.80));
      g.add(T.at(box(0.085, 0.045, 0.76, m.woodDark, 0.016), sx, 0.0225, -2.79));
      g.add(T.at(box(0.052, 0.012, 0.56, m.woodEdge), sx, 0.56, -2.80)); // routed trim line
    }
    const span = D.w - 0.2;
    g.add(T.at(box(span, 0.40, 0.024, m.woodSide, 0.008), D.x, 0.485, -3.105));
    g.add(T.at(box(span, 0.014, 0.03, m.woodEdge), D.x, 0.62, -3.10));
    g.add(T.at(box(span, 0.014, 0.03, m.woodEdge), D.x, 0.35, -3.10));
    g.add(T.at(box(span, 0.06, 0.03, m.woodDark, 0.01), D.x, 0.685, -3.12));
  }

  // --- drawer pedestal (west side, knee space stays clear) -------------------------------------------------
  const drawers = [];
  {
    const px = DX0 + 0.33, pw = 0.40, pd = 0.56, pzF = -2.50, pzC = pzF - pd / 2;
    const ped = T.group('pedestal');
    ped.add(T.at(box(pw, 0.62, pd, m.woodSide, 0.012), px, 0.385, pzC));
    ped.add(T.at(box(pw + 0.02, 0.05, pd - 0.04, m.woodDark, 0.01), px, 0.05, pzC));
    g.add(ped);
    const mkDrawer = (id, label, y, h, depth) => {
      const dr = T.group(id);
      dr.position.set(px, y, pzF);
      dr.add(T.at(box(pw - 0.03, h, 0.024, T.toon(C.deskTop), 0.008), 0, 0, 0.01));
      dr.add(T.at(box(pw - 0.1, h - 0.07, 0.006, m.woodEdge, 0.002), 0, 0, 0.0225));         // inset panel line
      dr.add(T.at(box(0.12, 0.016, 0.02, m.brass, 0.006), 0, h * 0.22, 0.036));              // pull
      dr.add(T.at(box(0.016, 0.016, 0.014, m.brass), -0.05, h * 0.22, 0.026));
      dr.add(T.at(box(0.016, 0.016, 0.014, m.brass), 0.05, h * 0.22, 0.026));
      // drawer tub
      const tubM = T.toon('#d9b27c');
      dr.add(T.at(box(pw - 0.06, 0.008, depth, tubM), 0, -h / 2 + 0.02, -depth / 2));
      dr.add(T.at(box(0.008, h - 0.05, depth, tubM), -(pw - 0.06) / 2, -0.005, -depth / 2));
      dr.add(T.at(box(0.008, h - 0.05, depth, tubM), (pw - 0.06) / 2, -0.005, -depth / 2));
      g.add(dr);
      const d = { id, group: dr, open: false, out: depth - 0.06 };
      drawers.push(d);
      interact.add(dr, {
        id, label, hint: () => (d.open ? 'Click to shut it' : 'Click to open it'),
        onClick: () => api.toggleDrawer(id),
      });
      return d;
    };
    const dTop = mkDrawer('drawer-top', 'Junk drawer', 0.60, 0.15, 0.30);
    const dFile = mkDrawer('drawer-files', 'File drawer', 0.30, 0.40, 0.34);
    // junk: a few floppies and a roll of tape
    for (let i = 0; i < 3; i++) dTop.group.add(T.at(box(0.09, 0.004, 0.092, T.toon(['#3b4a66', '#7a3b3b', '#3f6b4f'][i]), 0.001), -0.08 + i * 0.012, -0.045 + i * 0.0045, -0.12 - i * 0.01, 0, i * 0.2 - 0.2, 0));
    dTop.group.add(T.at(T.cyl(0.03, 0.03, 0.02, T.toon('#e9d9a6'), 20), 0.09, -0.04, -0.14));
    // hanging folders: one per category, tabs in the category colour. Clicking them opens the full index.
    const folders = T.group('file-folders');
    const cats = ctx.CATEGORIES || [];
    cats.forEach((c, i) => {
      const z = -0.045 - i * 0.027;
      folders.add(T.at(box(0.30, 0.25, 0.006, T.toon('#e8cf8f'), 0.002), 0, -0.035, z, -0.06, 0, 0));
      folders.add(T.at(box(0.07, 0.03, 0.007, T.toon(c.color), 0.002), -0.11 + (i % 4) * 0.073, 0.098, z - 0.008, -0.06, 0, 0));
    });
    dFile.group.add(folders);
    interact.add(folders, {
      id: 'file-folders', label: 'Filing system', hint: `${cats.length || 'All the'} folders, ${PROJECTS.length} works · click to browse`,
      enabled: () => dFile.open,
      onClick: () => { audio.sfx('paper'); gsap.fromTo(folders.position, { y: 0.03 }, { y: 0, duration: 0.5, ease: 'bounce.out' }); ui.showIndex(); },
    });
  }

  // =========================================================================================================
  // THE MONITOR + SCREEN QUAD
  // =========================================================================================================
  const S = L.CRT, SX = S.screenCx, SY = S.screenCy, SZ = S.screenZ;
  const mon = T.group('monitor');
  const ZF = SZ + 0.012;            // bezel front plane: the screen quad sits 12 mm behind it
  const leds = {};                  // glow materials that follow power state
  let crtScreen, frame, housing;
  const SW = 800, SH = 600;
  const scrCanvas = document.createElement('canvas'); scrCanvas.width = SW; scrCanvas.height = SH;
  const sc = scrCanvas.getContext('2d');
  const screenTex = new THREE.CanvasTexture(scrCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 8;
  {
    const bev = 0.014;
    const outer = rrPath(new THREE.Shape(), 0.502, 0.412, 0.034, 0, -0.015);
    outer.holes.push(rrPath(new THREE.Path(), S.screenW + (0.004 + bev) * 2, S.screenH + (0.004 + bev) * 2, 0.021));
    frame = mk(new THREE.ExtrudeGeometry(outer, { depth: 0.046, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 4, curveSegments: 10 }), m.beige);
    frame.position.set(SX, SY, ZF - 0.046 - bev);
    mon.add(frame);

    // tapered CRT housing behind the bezel
    housing = mk(loft([
      { z: 0.0, w: 0.512, h: 0.424, n: 9, y: -0.015 },
      { z: -0.075, w: 0.512, h: 0.424, n: 9, y: -0.015 },
      { z: -0.075, w: 0.512, h: 0.424, n: 9, y: -0.015 },
      { z: -0.095, w: 0.478, h: 0.392, n: 8, y: -0.013 },
      { z: -0.095, w: 0.478, h: 0.392, n: 8, y: -0.013 },
      { z: -0.22, w: 0.405, h: 0.335, n: 6, y: -0.006 },
      { z: -0.33, w: 0.33, h: 0.275, n: 5, y: 0.0 },
      { z: -0.33, w: 0.33, h: 0.275, n: 5, y: 0.0 },
      { z: -0.355, w: 0.29, h: 0.235, n: 4, y: 0.0 },
    ], 44), m.beigeD);
    housing.position.set(SX, SY, ZF - 0.05);
    mon.add(housing);

    // top vents
    const vents = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.004, 0.007), m.slot, 10);
    let vi = 0;
    for (let r = 0; r < 5; r++) for (const sx of [-1, 1]) {
      const z = -0.108 - r * 0.021, t = (-z - 0.095) / 0.125;
      dummy.position.set(sx * 0.075, 0.183 - t * 0.0215 + 0.001, z);
      dummy.rotation.set(-0.17, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      vents.setMatrixAt(vi++, dummy.matrix);
    }
    vents.position.copy(housing.position);
    mon.add(noCast(vents));

    // dark surround just behind the picture, then the picture itself
    const mask = T.at(T.plane(S.screenW + 0.05, S.screenH + 0.05, T.flat('#0b0d0c')), SX, SY, SZ - 0.0015);
    mon.add(noCast(mask));
    crtScreen = mk(new THREE.PlaneGeometry(S.screenW, S.screenH), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false }));
    crtScreen.position.set(SX, SY, SZ);
    crtScreen.name = 'crt-screen';
    mon.add(fx(crtScreen));

    // chin: badge, buttons, power LED
    const badgeTex = T.canvasTex(256, 48, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.fillStyle = '#8a8271'; c.font = '700 30px "Archivo", sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left';
      c.fillText('ChadVision', 4, h / 2 + 1);
      c.font = '500 19px "Archivo", sans-serif'; c.fillStyle = '#a39a86'; c.fillText('15sx', 176, h / 2 + 4);
    }, { key: 'desk-badge' });
    mon.add(noCast(T.at(T.plane(0.085, 0.016, T.toon('#ffffff', { map: badgeTex, transparent: true })), SX - 0.165, SY - 0.193, ZF + 0.0006)));
    for (const [bx, r] of [[0.075, 0.0055], [0.097, 0.0055], [0.119, 0.0055]]) {
      mon.add(noCast(T.at(T.cyl(r, r, 0.006, m.beigeD, 14), SX + bx, SY - 0.193, ZF + 0.002, HALF, 0, 0)));
    }
    const pBtn = T.at(box(0.034, 0.013, 0.008, m.beigeL, 0.004), SX + 0.158, SY - 0.193, ZF + 0.002);
    mon.add(noCast(pBtn));
    leds.monitor = T.glow('#3a4a35', 1);
    mon.add(fx(T.at(box(0.008, 0.005, 0.004, leds.monitor), SX + 0.196, SY - 0.193, ZF + 0.0015)));

    // tilt-swivel base
    const bx = SX, bz = S.z + 0.01;
    mon.add(T.at(T.lathe([[0, 0], [0.15, 0], [0.158, 0.007], [0.156, 0.018], [0.125, 0.03], [0.1, 0.045], [0.094, 0.052], [0, 0.052]], m.beige, 40), bx, DY, bz));
    mon.add(T.at(T.cyl(0.097, 0.097, 0.006, m.beigeD, 36), bx, DY + 0.05, bz));
    const dome = T.sphere(0.088, m.beigeD, 28, 16); dome.scale.set(1, 0.62, 1); dome.position.set(bx, DY + 0.052, bz);
    mon.add(dome);
    mon.add(T.at(T.cyl(0.06, 0.07, 0.06, m.beigeD, 24), bx, DY + 0.10, bz));
    g.add(mon);
    interact.add(mon, {
      id: 'monitor', label: 'ChadVision 15sx', hint: 'Click to sit down at the computer', highlight: [frame, housing],
      enabled: () => !osActive(),
      onClick: () => { audio.sfx('click'); scroll.goTo('computer'); },
    });
  }

  // --- what the glass shows (matches the DOM OS so nothing pops when it is pinned on top) ---------------------
  let osState = 'off', osT = 0, scrAcc = 0, booting = false;
  const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  function pawn(c, cx, cy, s, fill) {
    c.fillStyle = fill;
    c.beginPath(); c.arc(cx, cy - 0.60 * s, 0.25 * s, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(cx, cy - 0.31 * s, 0.30 * s, 0.075 * s, 0, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(cx - 0.15 * s, cy - 0.31 * s);
    c.bezierCurveTo(cx - 0.13 * s, cy, cx - 0.33 * s, cy + 0.16 * s, cx - 0.40 * s, cy + 0.36 * s);
    c.lineTo(cx + 0.40 * s, cy + 0.36 * s);
    c.bezierCurveTo(cx + 0.33 * s, cy + 0.16 * s, cx + 0.13 * s, cy, cx + 0.15 * s, cy - 0.31 * s);
    c.closePath(); c.fill();
    rr(c, cx - 0.48 * s, cy + 0.33 * s, 0.96 * s, 0.17 * s, 0.07 * s); c.fill();
  }
  const POST = [
    'ChadBIOS 4.20   (C) 1995 Chad Keith',
    'Nobody else to blame.',
    '',
    'CPU ............ fast enough',
    'Memory test .... 16384K OK',
    'Drive C: ....... CHAD_95  (105 works found)',
    'Keyboard ....... present, slightly sticky',
    'Gnome .......... watching',
    '',
    'Starting Chadows 95 ...',
  ];
  // ---- the real thing --------------------------------------------------------------------------------------
  // From L.P.OS_VISIBLE on, core/domscreen.js pins the OS's DOM over this quad; before that (and whenever the DOM
  // is hidden) this canvas is what the visitor sees. If the two disagree the picture pops as the DOM takes over, so
  // with an OS mounted the canvas is painted FROM the OS's own DOM tree: boxes, bevels, images and text at their
  // real positions, then the same glass overlay win95.css puts on top. It only runs while the DOM is hidden and
  // something changed (state change, DOM mutation), never per frame.
  let domShown = false, domDirty = true, domT = -9, domWatch = null, domBudget = 0, domOX = 0, domOY = 0, domW = SW, domH = SH;
  const domImgs = new Map(), domRange = document.createRange();
  const SAME_ORIGIN = /^(data:|blob:)/;
  function domImage(url) {
    let im = domImgs.get(url);
    if (!im) {
      if (!SAME_ORIGIN.test(url)) { try { if (new URL(url, location.href).origin !== location.origin) return null; } catch { return null; } }   // a foreign image would taint the canvas
      if (domImgs.size > 48) domImgs.clear();
      im = new Image(); im.onload = () => { domDirty = true; }; im.src = url; domImgs.set(url, im);
    }
    return im.complete && im.naturalWidth ? im : null;
  }
  const cssLen = (v, box, own) => (v.endsWith('%') ? (box - own) * parseFloat(v) / 100 : parseFloat(v) || 0);
  function domBackground(c, cs, x, y, w, h) {
    const layers = cs.backgroundImage.match(/url\(("[^"]*"|'[^']*'|[^)]*)\)/g);
    if (!layers) return;
    const sizes = cs.backgroundSize.split(','), poss = cs.backgroundPosition.split(','), reps = cs.backgroundRepeat.split(',');
    for (let i = layers.length - 1; i >= 0; i--) {
      const im = domImage(layers[i].slice(4, -1).replace(/^["']|["']$/g, ''));
      if (!im) continue;
      const size = (sizes[i] || sizes[0]).trim(), pos = (poss[i] || poss[0]).trim().split(/\s+/), rpt = (reps[i] || reps[0]).trim();
      let iw = im.naturalWidth, ih = im.naturalHeight;
      if (size === 'cover' || size === 'contain') { const k = (size === 'cover' ? Math.max : Math.min)(w / iw, h / ih); iw *= k; ih *= k; }
      else if (size !== 'auto') {
        const [sw, sh = 'auto'] = size.split(/\s+/), r = iw / ih;
        const nw = sw === 'auto' ? null : sw.endsWith('%') ? w * parseFloat(sw) / 100 : parseFloat(sw), nh = sh === 'auto' ? null : sh.endsWith('%') ? h * parseFloat(sh) / 100 : parseFloat(sh);
        iw = nw ?? nh * r; ih = nh ?? nw / r;
      }
      if (!(iw > 0.5 && ih > 0.5)) continue;
      const px = x + cssLen(pos[0] || '0%', w, iw), py = y + cssLen(pos[1] || '50%', h, ih);
      c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
      if (rpt === 'no-repeat') c.drawImage(im, px, py, iw, ih);
      else for (let ty = py - Math.ceil((py - y) / ih) * ih; ty < y + h; ty += ih) for (let tx = px - Math.ceil((px - x) / iw) * iw; tx < x + w; tx += iw) c.drawImage(im, tx, ty, iw, ih);
      c.restore();
    }
  }
  function domBevel(c, shadow, x, y, w, h) {   // Win95 bevels are stacks of 1px inset box-shadows
    const parts = shadow.split(/,(?![^(]*\))/);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (!p.includes('inset')) continue;
      const col = p.match(/rgba?\([^)]*\)/), n = p.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g);
      if (!col || !n || n.length < 2 || parseFloat(n[2] || '0') > 0) continue;
      const dx = parseFloat(n[0]), dy = parseFloat(n[1]), sp = parseFloat(n[3] || '0');
      c.fillStyle = col[0];
      if (sp > 0) { c.fillRect(x, y, w, sp); c.fillRect(x, y + h - sp, w, sp); c.fillRect(x, y, sp, h); c.fillRect(x + w - sp, y, sp, h); }
      if (dx > 0) c.fillRect(x, y, dx, h); else if (dx < 0) c.fillRect(x + w + dx, y, -dx, h);
      if (dy > 0) c.fillRect(x, y, w, dy); else if (dy < 0) c.fillRect(x, y + h + dy, w, -dy);
    }
  }
  const zOf = (el) => { const z = parseInt(getComputedStyle(el).zIndex, 10); return Number.isFinite(z) ? z : 0; };
  function domWalk(c, el, alpha) {
    if (--domBudget < 0 || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const op = alpha * (parseFloat(cs.opacity) || 0);
    if (op < 0.02) return;
    const r = el.getBoundingClientRect(), x = r.left - domOX, y = r.top - domOY, w = r.width, h = r.height;
    const on = w > 0 && h > 0 && x < domW && y < domH && x + w > 0 && y + h > 0;
    c.globalAlpha = op;
    if (on) {
      const bg = cs.backgroundColor;
      if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') { c.fillStyle = bg; c.fillRect(x, y, w, h); }
      if (cs.backgroundImage !== 'none') domBackground(c, cs, x, y, w, h);
      const tag = el.tagName;
      if (tag === 'IMG' || tag === 'CANVAS' || tag === 'VIDEO') {
        const ok = tag === 'IMG' ? el.complete && el.naturalWidth > 0 && (SAME_ORIGIN.test(el.currentSrc) || el.currentSrc.startsWith(location.origin)) : tag === 'CANVAS' ? el.width > 0 && el.height > 0 : el.readyState >= 2 && el.currentSrc.startsWith(location.origin);
        if (ok) { try { c.drawImage(el, x, y, w, h); } catch { /* not drawable right now */ } }
      }
      if (cs.boxShadow !== 'none') domBevel(c, cs.boxShadow, x, y, w, h);
      const bt = parseFloat(cs.borderTopWidth), bb = parseFloat(cs.borderBottomWidth), bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth);
      if (bt > 0 && cs.borderTopStyle !== 'none') { c.fillStyle = cs.borderTopColor; c.fillRect(x, y, w, bt); }
      if (bb > 0 && cs.borderBottomStyle !== 'none') { c.fillStyle = cs.borderBottomColor; c.fillRect(x, y + h - bb, w, bb); }
      if (bl > 0 && cs.borderLeftStyle !== 'none') { c.fillStyle = cs.borderLeftColor; c.fillRect(x, y, bl, h); }
      if (br > 0 && cs.borderRightStyle !== 'none') { c.fillStyle = cs.borderRightColor; c.fillRect(x + w - br, y, br, h); }
      if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'range') {
        const v = tag === 'SELECT' ? (el.selectedOptions[0]?.textContent || '') : String(el.value || '').split('\n')[0];
        if (v) { c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; c.fillStyle = cs.color; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(v, x + parseFloat(cs.paddingLeft) + bl, tag === 'TEXTAREA' ? y + parseFloat(cs.paddingTop) + parseFloat(cs.fontSize) * 0.6 : y + h / 2, Math.max(4, w - 6)); }
        return;
      }
    }
    const clip = on && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible');
    if (clip) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); }
    else if (!on && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) return;   // clipped away or off the glass: nothing inside can show
    let kids = null, fontSet = false;
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 1) (kids ||= []).push(n);
      else if (n.nodeType === 3 && /\S/.test(n.nodeValue)) {
        if (!fontSet) { fontSet = true; c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; c.textAlign = 'left'; c.textBaseline = 'middle'; if ('letterSpacing' in c) c.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; }
        c.fillStyle = cs.color; c.globalAlpha = op;
        const pre = cs.whiteSpace.startsWith('pre'), up = cs.textTransform === 'uppercase';
        domRange.selectNodeContents(n);
        const rects = domRange.getClientRects();
        if (rects.length === 1) {
          const q = rects[0], str = pre ? n.nodeValue.replace(/\n/g, '') : n.nodeValue.replace(/\s+/g, ' ').trim();
          c.fillText(up ? str.toUpperCase() : str, q.left - domOX, q.top - domOY + q.height / 2);
        } else if (rects.length > 1) {   // wrapped: place it word by word
          const re = /\S+/g; let m;
          while ((m = re.exec(n.nodeValue)) && --domBudget > 0) {
            domRange.setStart(n, m.index); domRange.setEnd(n, m.index + m[0].length);
            const q = domRange.getBoundingClientRect();
            if (q.width > 0) c.fillText(up ? m[0].toUpperCase() : m[0], q.left - domOX, q.top - domOY + q.height / 2);
          }
        }
      }
    }
    if (kids) {
      if (kids.length > 1 && cs.position !== 'static') { let any = false; for (const k of kids) if (k.style.zIndex) { any = true; break; } if (any) kids = kids.map((k, i) => [zOf(k), i, k]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((q) => q[2]); }
      for (const k of kids) domWalk(c, k, op);
    }
    if (clip) c.restore();
  }
  function paintDom() {
    const os = ctx.os, root = os?.root, scr = root?.querySelector('.os-screen');
    if (!scr || getComputedStyle(root).backgroundColor !== 'rgb(0, 0, 0)') return false;   // win95.css has not landed yet
    const c = sc, W = os.width || 800, H = os.height || 600, st = root.style, tr0 = st.transform, vis0 = st.visibility;
    st.transform = 'none'; st.visibility = 'visible';   // measure in the OS's own logical pixels; restored before the browser paints
    try {
      const R = root.getBoundingClientRect(); domOX = R.left; domOY = R.top; domW = W; domH = H; domBudget = 2600;
      c.setTransform(SW / W, 0, 0, SH / H, 0, 0); c.globalAlpha = 1; c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      domWalk(c, scr, 1);
      c.restore(); c.globalAlpha = 1;
      // the glass (.os-crt in win95.css): glare from the top-left, then either scanlines or, when off, a near-black tube
      const off = root.classList.contains('os-is-off');
      if (off) {
        c.save(); c.translate(W / 2, H / 2); c.scale(W * 1.2, H * 1.15);
        const rg = c.createRadialGradient(0, 0, 0, 0, 0, 1); rg.addColorStop(0, 'rgba(28,34,30,0.9)'); rg.addColorStop(1, 'rgb(8,10,9)');
        c.fillStyle = rg; c.fillRect(-0.5 / 1.2, -0.5 / 1.15, 1 / 1.2, 1 / 1.15); c.restore();
      } else { c.fillStyle = 'rgba(0,0,0,0.075)'; for (let y = 1; y < H; y += 2) c.fillRect(0, y, W, 1); }
      const a = 118 * Math.PI / 180, gx = Math.sin(a), gy = -Math.cos(a), len = Math.abs(W * gx) + Math.abs(H * gy);
      const lg = c.createLinearGradient(W / 2 - gx * len / 2, H / 2 - gy * len / 2, W / 2 + gx * len / 2, H / 2 + gy * len / 2);
      if (off) { lg.addColorStop(0, 'rgba(255,255,255,0.07)'); lg.addColorStop(0.24, 'rgba(255,255,255,0.02)'); lg.addColorStop(0.4, 'rgba(255,255,255,0)'); }
      else { lg.addColorStop(0, 'rgba(255,255,255,0.085)'); lg.addColorStop(0.22, 'rgba(255,255,255,0.03)'); lg.addColorStop(0.38, 'rgba(255,255,255,0)'); }
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
    } finally { st.transform = tr0; st.visibility = vis0; c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; if ('letterSpacing' in c) c.letterSpacing = '0px'; }
    screenTex.needsUpdate = true;
    return true;
  }
  function watchDom() {
    const root = ctx.os?.root; if (!root) return;
    domWatch ||= new MutationObserver((recs) => { for (const r of recs) if (r.target !== root || r.attributeName !== 'style') { domDirty = true; return; } });
    domWatch.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'src', 'hidden', 'data-state'] });
  }
  bus.on('os:visible', (v) => {
    domShown = !!v;
    if (!ctx.os) return;
    if (v) domWatch?.disconnect(); else { watchDom(); drawScreen(); }
  });
  document.fonts?.addEventListener?.('loadingdone', () => { domDirty = true; });

  // ---- stand-in pictures for a build with no OS (?noos) ---------------------------------------------------------
  function drawScreen() {
    if (ctx.os) { domT = engine.time; if (paintDom()) { domDirty = false; return; } domDirty = true; }
    const c = sc, w = SW, h = SH;
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.textBaseline = 'middle'; c.textAlign = 'left';
    if (osState === 'post') {
      c.fillStyle = '#060807'; c.fillRect(0, 0, w, h);
      pawn(c, w - 78, 74, 78, '#c9a24b');
      c.fillStyle = '#c9cfc6'; c.font = '30px "VT323", monospace';
      const n = Math.min(POST.length, 1 + Math.floor(osT / 0.24));
      for (let i = 0; i < n; i++) c.fillText(POST[i], 28, 44 + i * 33);
      if (Math.floor(osT * 3) % 2 === 0) c.fillRect(28 + (n === POST.length ? c.measureText(POST[n - 1]).width + 8 : 0), 44 + (n === POST.length ? n - 1 : n) * 33 - 13, 15, 26);
    } else if (osState === 'splash') {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#152a4e'); gr.addColorStop(1, '#1d6f78');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,0.05)'; for (let i = 0; i < 7; i++) c.fillRect(0, 60 + i * 78, w, 2);
      pawn(c, w / 2, 205, 150, '#e0bb62');
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.textAlign = 'center'; c.font = '700 84px "Archivo", sans-serif'; c.fillText('Chadows 95', w / 2 + 4, 372);
      c.fillStyle = '#fbf4e2'; c.fillText('Chadows 95', w / 2, 368);
      c.font = '500 24px "Archivo", sans-serif'; c.fillStyle = '#bfe3e0'; c.fillText('Loading 105 works. Please do not unplug the gnome.', w / 2, 436);
      const k = Math.floor(osT / 0.12);
      for (let i = 0; i < 16; i++) { c.fillStyle = (i - k % 22 + 22) % 22 < 6 ? '#e0bb62' : 'rgba(255,255,255,0.12)'; c.fillRect(w / 2 - 190 + i * 24, 492, 18, 16); }
    } else if (osState === 'desktop') {
      c.fillStyle = '#008080'; c.fillRect(0, 0, w, h);
      const icon = (x, y, kind, label) => {
        if (kind === 'pc') { c.fillStyle = '#e8dfc8'; c.fillRect(x + 6, y, 36, 28); c.fillStyle = '#1c4e80'; c.fillRect(x + 10, y + 4, 28, 19); c.fillStyle = '#cfc4a8'; c.fillRect(x + 2, y + 31, 44, 8); }
        else if (kind === 'folder') { c.fillStyle = '#d7a93a'; c.fillRect(x + 4, y + 4, 18, 8); c.fillStyle = '#f2c94c'; c.fillRect(x + 4, y + 9, 40, 28); }
        else if (kind === 'doc') { c.fillStyle = '#ffffff'; c.fillRect(x + 10, y, 28, 38); c.fillStyle = '#7a7a7a'; for (let i = 0; i < 5; i++) c.fillRect(x + 14, y + 7 + i * 6, 20, 2); }
        else { pawn(c, x + 24, y + 19, 38, '#e0bb62'); }
        c.fillStyle = '#ffffff'; c.font = '500 15px "Archivo", sans-serif'; c.textAlign = 'center'; c.fillText(label, x + 24, y + 54);
      };
      icon(22, 20, 'pc', 'My Desk'); icon(22, 104, 'folder', 'Works'); icon(22, 188, 'folder', 'Games'); icon(22, 272, 'doc', 'README'); icon(22, 356, 'pawn', 'Tuity');
      c.fillStyle = '#c3c3c3'; c.fillRect(0, h - 38, w, 38);
      c.fillStyle = '#ffffff'; c.fillRect(0, h - 38, w, 2);
      c.fillStyle = '#dcdcdc'; c.fillRect(4, h - 33, 92, 28); c.strokeStyle = '#555'; c.lineWidth = 2; c.strokeRect(4, h - 33, 92, 28);
      pawn(c, 22, h - 20, 20, '#8a6a1e');
      c.fillStyle = '#111'; c.font = '700 18px "Archivo", sans-serif'; c.textAlign = 'left'; c.fillText('Start', 38, h - 18);
      c.strokeStyle = '#8a8a8a'; c.strokeRect(w - 96, h - 32, 90, 26);
      const now = new Date();
      c.font = '500 16px "Archivo", sans-serif'; c.textAlign = 'center';
      c.fillText(`${((now.getHours() + 11) % 12) + 1}:${String(now.getMinutes()).padStart(2, '0')} ${now.getHours() < 12 ? 'AM' : 'PM'}`, w - 51, h - 18);
    } else if (osState === 'shuttingdown') {
      c.fillStyle = '#0c2f33'; c.fillRect(0, 0, w, h);
      pawn(c, w / 2, 215, 120, '#6f8c86');
      c.fillStyle = '#d7e6e2'; c.textAlign = 'center'; c.font = '600 38px "Archivo", sans-serif'; c.fillText('Chadows 95 is shutting down…', w / 2, 370);
    } else if (osState === 'safe') {
      c.fillStyle = '#000000'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ff8c1a'; c.textAlign = 'center'; c.font = '700 44px "Archivo", sans-serif';
      c.fillText('It is now safe to turn off', w / 2, h / 2 - 28); c.fillText('your computer.', w / 2, h / 2 + 28);
    } else { // off: dark glass with a soft highlight
      c.fillStyle = '#161c1b'; c.fillRect(0, 0, w, h);
      const hi = c.createRadialGradient(w * 0.24, h * 0.2, 10, w * 0.24, h * 0.2, w * 0.7);
      hi.addColorStop(0, 'rgba(170,190,186,0.30)'); hi.addColorStop(0.5, 'rgba(120,140,136,0.08)'); hi.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = hi; c.fillRect(0, 0, w, h);
      c.save(); c.translate(w * 0.34, h * 0.36); c.rotate(-0.62);
      c.fillStyle = 'rgba(220,235,232,0.055)'; rr(c, -360, -46, 720, 60, 30); c.fill(); rr(c, -300, 36, 600, 22, 11); c.fill();
      c.restore();
    }
    if (osState !== 'off') { // faint scanlines + tube vignette, so it reads as a CRT rather than a flat panel
      c.fillStyle = 'rgba(0,0,0,0.07)'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    }
    const vg = c.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, h * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.38)');
    c.fillStyle = vg; c.fillRect(0, 0, w, h);
    screenTex.needsUpdate = true;
  }
  drawScreen();

  // light the screen throws on the keyboard
  const scrLight = new THREE.PointLight('#7fd6cf', 0, 1.5, 2);
  scrLight.position.set(SX, SY - 0.04, SZ + 0.24);
  g.add(scrLight);
  const SCR_GLOW = { off: ['#000000', 0], post: ['#c8d0c8', 0.05], splash: ['#8ab4cc', 0.09], desktop: ['#9ad6d0', 0.09], shuttingdown: ['#6a9aa0', 0.05], safe: ['#ff8c1a', 0.05] };

  // --- sticky notes (hand-lettered as in the storyboard; they hang off the bezel, never over the glass) -----
  const notes = {};
  function makeNote(id, label, date, lines, big, x, yTop, rot, size) {
    const tex = T.canvasTex(256, 256, (c, w, h) => {
      c.fillStyle = P.sticky; c.fillRect(0, 0, w, h);
      const gr = c.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(150,100,10,0.22)'); gr.addColorStop(0.15, 'rgba(150,100,10,0)'); gr.addColorStop(0.72, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.32)');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.strokeStyle = P.ink; c.lineWidth = 6; c.lineJoin = 'round'; c.strokeRect(3, 3, w - 6, h - 6);
      c.fillStyle = P.ink; c.textBaseline = 'middle'; c.textAlign = 'left'; hand(c, 36); c.fillText(date, 18, 36);
      c.textAlign = 'center'; hand(c, big);
      const lh = big * 0.98, y0 = 62 + (h - 62 - 12 - lines.length * lh) / 2 + lh / 2;
      lines.forEach((ln, i) => c.fillText(ln, w / 2, y0 + i * lh, w - 24));
    }, { key: `desk-note-${id}` });
    const geo = new THREE.PlaneGeometry(size, size, 1, 8);
    const pa = geo.attributes.position;
    for (let i = 0; i < pa.count; i++) { const t = 0.5 - pa.getY(i) / size; pa.setZ(i, 0.011 * t * t); pa.setY(i, pa.getY(i) - size / 2); }
    geo.computeVertexNormals();
    const mesh = mk(geo, T.toon('#e6e6e6', { map: tex, side: THREE.DoubleSide }));
    const pivot = T.group(id, mesh);
    pivot.position.set(x, yTop, ZF + 0.0012); pivot.rotation.z = rot;
    pivot.userData.rot = rot;
    g.add(noCast(pivot));
    notes[id] = pivot;
    interact.add(pivot, { id, label, hint: 'Click to flick it', onClick: () => api.flutterNote(id) });
  }
  makeNote('note-timmy', 'Sticky note', '10/11/09', ['Find', 'Timmy'], 62, SX - 0.252, SY + 0.212, 0.09, 0.086);
  makeNote('note-shannon', 'Sticky note', '10/10/09', ['Tell Shannon', 'she took', 'your kid'], 47, SX + 0.256, SY + 0.21, -0.075, 0.094);
  makeNote('note-couldnt', 'Sticky note', '10/13/09', ['Couldn’t', 'find him'], 52, SX - 0.254, SY - 0.066, -0.06, 0.082);

  // =========================================================================================================
  // KEYBOARD
  // =========================================================================================================
  const kb = T.group('keyboard');
  let keyMesh, keyBase, keyCount = 0;
  const typeable = [];
  const presses = []; for (let i = 0; i < 16; i++) presses.push({ i: -1, t: 0 });
  {
    const KW = 0.452, KD = 0.158;
    kb.position.set(L.KEYBOARD.x, DY, L.KEYBOARD.z + KD / 2);
    kb.rotation.set(0.075, 0.02, 0);
    kb.add(T.at(box(KW, 0.022, KD, m.beige, 0.009), 0, 0.011, -KD / 2));
    kb.add(T.at(box(KW - 0.02, 0.006, KD - 0.022, T.toon('#8f866f'), 0.002), 0, 0.0215, -KD / 2 - 0.002));      // key well
    kb.add(T.at(box(KW, 0.012, 0.02, m.beige, 0.006), 0, 0.02, -KD + 0.008));                           // rear ridge
    for (const sx of [-1, 1]) kb.add(T.at(box(0.03, 0.012, 0.012, m.beigeD, 0.004), sx * 0.19, -0.004, -KD + 0.012)); // flip feet
    const u = 0.0185, X0 = -0.2105, rowZ = [-0.134, -0.108, -0.0895, -0.071, -0.0525, -0.034];
    const keys = [];
    const run = (row, widths, mods = [], x0 = X0) => { let x = x0; widths.forEach((w, i) => { if (w > 0) keys.push({ x: x + w * u / 2, z: rowZ[row], w, d: 1, mod: mods.includes(i), main: x0 === X0 && row > 0 }); x += Math.abs(w) * u; }); };
    const ones = (n) => Array(n).fill(1);
    run(0, [1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1], [0]);
    run(1, [...ones(13), 2], [13]);
    run(2, [1.5, ...ones(12), 1.5], [0]);
    run(3, [1.75, ...ones(11), 2.25], [0, 12]);
    run(4, [2.25, ...ones(10), 2.75], [0, 11]);
    run(5, [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25], [0, 1, 2, 4, 5, 6, 7]);
    const X1 = X0 + 15 * u + 0.007, X2 = X1 + 3 * u + 0.007;
    run(0, ones(3), [0, 1, 2], X1); run(1, ones(3), [0, 1, 2], X1); run(2, ones(3), [0, 1, 2], X1);
    run(4, [-1, 1, -1], [1], X1); run(5, ones(3), [0, 1, 2], X1);
    run(1, ones(4), [0, 1, 2, 3], X2); run(2, ones(3), [], X2); run(3, ones(3), [], X2); run(4, ones(3), [], X2); run(5, [2, 1], [], X2);
    keys.push({ x: X2 + 3.5 * u, z: (rowZ[2] + rowZ[3]) / 2, w: 1, d: 2, mod: true });
    keys.push({ x: X2 + 3.5 * u, z: (rowZ[4] + rowZ[5]) / 2, w: 1, d: 2, mod: true });
    keyCount = keys.length;
    const kg = new THREE.BoxGeometry(1, 1, 1);
    const kp = kg.attributes.position;
    for (let i = 0; i < kp.count; i++) if (kp.getY(i) > 0) { kp.setX(i, kp.getX(i) * 0.78); kp.setZ(i, kp.getZ(i) * 0.74); }
    kg.computeVertexNormals();
    keyMesh = new THREE.InstancedMesh(kg, T.toon('#ffffff'), keyCount);
    keyBase = new Float32Array(keyCount * 6);
    const colA = new THREE.Color(C.keyA), colB = new THREE.Color(C.keyB);
    keys.forEach((k, i) => {
      keyBase.set([k.x, 0.0285, k.z, k.w * u - 0.0024, 0.0095, k.d * u - 0.0024], i * 6);
      dummy.position.set(k.x, 0.0285, k.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(k.w * u - 0.0024, 0.0095, k.d * u - 0.0024); dummy.updateMatrix();
      keyMesh.setMatrixAt(i, dummy.matrix); keyMesh.setColorAt(i, k.mod ? colB : colA);
      if (k.main && !k.mod) typeable.push(i);
    });
    keyMesh.instanceColor.needsUpdate = true;
    kb.add(keyMesh);
    // lock LEDs
    leds.kb = T.glow('#3a4a35', 1);
    for (let i = 0; i < 3; i++) kb.add(fx(T.at(box(0.006, 0.002, 0.003, i === 0 ? leds.kb : T.flat('#4a5145')), X2 + 0.012 + i * 0.02, 0.0235, -KD + 0.014)));
    g.add(kb);
    // cable: out the back, around the monitor foot, over the rear edge
    g.add(noCast(mk(tube(spline([[1.80, DY + 0.012, -2.60], [1.74, DY + 0.006, -2.66], [1.66, DY + 0.005, -2.80], [1.68, DY + 0.005, -3.0], [1.76, DY + 0.006, -3.17], [1.78, DY - 0.03, -3.215], [1.80, 0.45, -3.21]]), 50, 6, 0.0042), T.toon('#b8b09c'))));
    interact.add(kb, { id: 'keyboard', label: 'Keyboard', hint: 'Click to mash a few keys', onClick: () => api.pressKeys() });
  }

  // =========================================================================================================
  // MOUSE + CURLY CABLE
  // =========================================================================================================
  const mouse = T.group('mouse');
  const mouseBtns = [];
  let cable, cableBase, cableWig = 0, cableT = 0, mouseSide = 0;
  {
    mouse.position.set(L.MOUSE.x, DY, L.MOUSE.z);
    mouse.rotation.y = -0.12;
    const body = mk(loft([
      { z: -0.054, w: 0.03, h: 0.008, n: 3, y: 0.006 },
      { z: -0.05, w: 0.046, h: 0.016, n: 3, y: 0.009 },
      { z: -0.03, w: 0.058, h: 0.026, n: 3.4, y: 0.0135 },
      { z: 0.004, w: 0.064, h: 0.034, n: 3.2, y: 0.0175 },
      { z: 0.034, w: 0.06, h: 0.034, n: 3, y: 0.0175 },
      { z: 0.05, w: 0.046, h: 0.026, n: 2.6, y: 0.014 },
      { z: 0.056, w: 0.026, h: 0.012, n: 2.4, y: 0.009 },
    ], 28), m.beige);
    mouse.add(body);
    for (const sx of [-1, 1]) {
      const b = T.at(box(0.0255, 0.007, 0.044, m.beigeL, 0.003), sx * 0.0142, 0.0262, -0.028, -0.2, 0, sx * -0.16);
      b.userData.y0 = b.position.y; b.userData.keep = true; // pressed on click: never baked
      mouse.add(b); mouseBtns.push(b);
    }
    mouse.add(T.at(box(0.064, 0.003, 0.004, m.beigeD), 0, 0.031, -0.004)); // seam behind the buttons
    g.add(mouse);
    const pts = [[2.327, DY + 0.008, -2.522], [2.33, DY + 0.005, -2.575], [2.258, DY + 0.005, -2.625], [2.305, DY + 0.005, -2.69],
      [2.215, DY + 0.005, -2.755], [2.232, DY + 0.005, -2.88], [2.31, DY + 0.005, -3.03], [2.56, DY + 0.005, -3.135],
      [2.77, DY + 0.007, -3.185], [2.79, DY - 0.035, -3.222], [2.81, 0.42, -3.215], [2.90, 0.16, -3.12]];
    cable = mk(tube(spline(pts), 110, 6, 0.0046), T.toon('#bdb5a0'));
    cableBase = new Float32Array(cable.geometry.attributes.position.array);
    cable.userData.keep = true; // its vertices wiggle when the mouse moves: never baked
    g.add(noCast(cable));
    interact.add(mouse, { id: 'mouse', label: 'Mouse', hint: 'Click to click', onClick: () => api.clickMouse() });
  }

  // =========================================================================================================
  // TOWER (floor, under the east end)
  // =========================================================================================================
  const tw = T.group('tower');
  let tray, trayOpen = false, trayTimer = null, disk, diskIn = false, pwrBtn;
  {
    tw.position.set(L.TOWER.x, 0, L.TOWER.z);
    const zf = 0.23;
    tw.add(T.at(box(0.2, 0.42, 0.42, m.beige, 0.012), 0, 0.225, -0.005));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tw.add(noCast(T.at(T.cyl(0.015, 0.017, 0.016, m.dark, 12), sx * 0.075, 0.008, -0.005 + sz * 0.17)));
    tw.add(T.at(box(0.204, 0.405, 0.008, m.beigeD), 0, 0.225, 0.186));
    tw.add(T.at(box(0.208, 0.432, 0.036, m.beigeL, 0.014), 0, 0.226, 0.212));
    // side vents (west face is the one the visitor sees)
    const sv = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.005, 0.022), m.slot, 40);
    for (let r = 0; r < 10; r++) for (let c = 0; c < 4; c++) { dummy.position.set(-0.1005, 0.09 + r * 0.013, -0.15 + c * 0.032); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); sv.setMatrixAt(r * 4 + c, dummy.matrix); }
    tw.add(noCast(sv));

    // CD-ROM bay
    const cd = T.group('cd');
    cd.position.set(0, 0.387, zf);
    cd.add(T.at(box(0.158, 0.048, 0.007, m.beige, 0.003), 0, 0, 0.002));
    const ejectBtn = T.at(box(0.02, 0.008, 0.006, m.beigeD, 0.002), 0.054, -0.014, 0.006);
    cd.add(ejectBtn);
    cd.add(noCast(T.at(T.cyl(0.003, 0.003, 0.004, m.slot, 8), -0.06, -0.014, 0.005, HALF, 0, 0)));
    leds.cd = T.glow('#4a4a2a', 1);
    cd.add(fx(T.at(box(0.006, 0.003, 0.003, leds.cd), 0.03, -0.014, 0.006)));
    tray = T.group('tray');
    tray.position.set(0, 0.007, 0);
    tray.add(T.at(box(0.134, 0.018, 0.007, m.beigeL, 0.003), 0, 0, 0.0055));
    tray.add(T.at(box(0.128, 0.004, 0.134, T.toon('#5b554d')), 0, -0.006, -0.066));
    tray.add(T.at(T.cyl(0.0585, 0.0585, 0.0018, T.toon('#cfd4d8', { steps: 4 }), 36), 0, -0.003, -0.068));
    const discTex = T.canvasTex(256, 256, (c, w) => {
      const r = w / 2;
      const gr = c.createConicGradient ? c.createConicGradient(0.6, r, r) : null;
      if (gr) { ['#e9edf0', '#c9d6e6', '#f0e4d0', '#d9e9dc', '#e9edf0', '#e6d6e6', '#e9edf0'].forEach((col, i, a) => gr.addColorStop(i / (a.length - 1), col)); c.fillStyle = gr; } else c.fillStyle = '#e3e7ea';
      c.beginPath(); c.arc(r, r, r - 2, 0, TAU); c.fill();
      c.fillStyle = '#fbf4e2'; c.beginPath(); c.arc(r, r, r - 14, Math.PI * 1.02, Math.PI * 1.98); c.arc(r, r, 44, Math.PI * 1.98, Math.PI * 1.02, true); c.closePath(); c.fill();
      c.strokeStyle = P.ink; c.lineWidth = 3; c.beginPath(); c.arc(r, r, r - 3, 0, TAU); c.stroke(); c.beginPath(); c.arc(r, r, 20, 0, TAU); c.stroke();
      c.fillStyle = '#5b554d'; c.beginPath(); c.arc(r, r, 18, 0, TAU); c.fill();
      c.fillStyle = P.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; hand(c, 40); c.fillText('CHAD_95', r, 62);
      hand(c, 19); c.fillText('disc 1 of 1 · do not microwave', r, 192, 170);
    }, { key: 'desk-disc' });
    tray.add(noCast(T.at(mk(new THREE.CircleGeometry(0.057, 40), T.toon(C.lit, { map: discTex })), 0, -0.0019, -0.068, -HALF, 0, 0)));
    cd.add(tray);
    tw.add(cd);
    tw.add(T.at(box(0.158, 0.048, 0.006, m.beige, 0.003), 0, 0.334, zf + 0.002));        // blank bay
    tw.add(noCast(T.at(box(0.15, 0.002, 0.004, m.beigeD), 0, 0.334, zf + 0.005)));

    // floppy drive
    const fl = T.group('floppy');
    fl.position.set(0, 0.283, zf);
    fl.add(T.at(box(0.116, 0.034, 0.007, m.beige, 0.003), 0, 0, 0.002));
    fl.add(noCast(T.at(box(0.096, 0.006, 0.004, m.slot), 0, 0.004, 0.0045)));
    fl.add(T.at(box(0.013, 0.007, 0.006, m.beigeD, 0.002), 0.042, -0.01, 0.006));
    leds.floppy = T.glow('#3a4a35', 1);
    fl.add(fx(T.at(box(0.007, 0.003, 0.003, leds.floppy), -0.045, -0.01, 0.006)));
    disk = T.group('disk');
    disk.add(T.at(box(0.09, 0.0036, 0.092, T.toon('#3b4a66'), 0.0012), 0, 0, -0.046));
    disk.add(noCast(T.at(box(0.062, 0.0006, 0.034, m.paper), 0, 0.0021, -0.024)));
    disk.add(noCast(T.at(box(0.03, 0.0006, 0.022, m.steel), 0.008, 0.0021, -0.079)));
    disk.position.set(0, 0.004, 0.036);
    fl.add(disk);
    tw.add(fl);

    // power cluster: on the west half of the face, the half the chair does not hide from the desk view
    tw.add(noCast(T.at(T.cyl(0.023, 0.023, 0.004, m.beigeD, 24), -0.048, 0.2, zf + 0.001, HALF, 0, 0)));
    pwrBtn = T.at(T.cyl(0.0175, 0.0175, 0.012, m.beigeL, 24), -0.048, 0.2, zf + 0.004, HALF, 0, 0);
    const pIcon = mk(new THREE.TorusGeometry(0.0075, 0.0013, 6, 20, Math.PI * 1.6), m.steelD);
    pIcon.position.y = 0.0062; pIcon.rotation.set(HALF, 0, -Math.PI * 0.3);
    pwrBtn.add(noCast(pIcon));
    pwrBtn.add(noCast(T.at(box(0.0022, 0.001, 0.008, m.steelD), 0, 0.0064, -0.006)));
    tw.add(pwrBtn);
    const rstBtn = T.at(T.cyl(0.006, 0.006, 0.008, m.beigeD, 12), -0.048, 0.164, zf + 0.003, HALF, 0, 0);
    tw.add(noCast(rstBtn));
    leds.tower = T.glow('#3a4a35', 1); leds.hdd = T.glow('#4a3a2a', 1);
    tw.add(fx(T.at(box(0.01, 0.005, 0.003, leds.tower), -0.012, 0.208, zf + 0.002)));
    tw.add(fx(T.at(box(0.01, 0.005, 0.003, leds.hdd), -0.012, 0.193, zf + 0.002)));
    // turbo readout: forever 95
    tw.add(noCast(T.at(box(0.052, 0.032, 0.005, m.slot, 0.002), 0.048, 0.2, zf + 0.001)));
    const segTex = T.canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#1a0f08'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ff9a2a'; c.font = '60px "VT323", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('95', w / 2, h / 2 + 3);
    }, { key: 'desk-turbo' });
    leds.turbo = new THREE.MeshBasicMaterial({ map: segTex, toneMapped: false, color: '#555555' });
    tw.add(fx(T.at(T.plane(0.042, 0.022, leds.turbo), 0.048, 0.2, zf + 0.0038)));
    tw.add(noCast(T.at(box(0.016, 0.01, 0.006, m.beigeD, 0.002), 0.048, 0.166, zf + 0.002)));
    // sticker + front grille
    const stickerTex = T.canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#1b2a4a'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#d8b25a'; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12);
      pawn(c, w / 2, 50, 62, '#d8b25a');
      c.fillStyle = '#fbf4e2'; c.font = '700 17px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('CHADOWS 95', w / 2, 96); c.font = '500 13px "Archivo", sans-serif'; c.fillText('probably ready', w / 2, 112);
    }, { key: 'desk-sticker' });
    tw.add(noCast(T.at(T.plane(0.034, 0.034, T.toon('#ffffff', { map: stickerTex })), -0.058, 0.118, zf + 0.0006, 0, 0, 0.06)));
    for (let i = 0; i < 5; i++) tw.add(noCast(T.at(box(0.1, 0.006, 0.004, m.slot), 0.03, 0.045 + i * 0.016, zf + 0.0005)));
    g.add(tw);

    interact.add(tw, { id: 'tower', label: 'The tower', hint: 'Click for percussive maintenance', onClick: () => api.thumpTower() });
    interact.add(pwrBtn, { id: 'pc-power', label: 'Power button', hint: () => (state.pcOn ? 'Click to shut down' : 'Click to boot Chadows 95'), onClick: () => api.pressPower() });
    interact.add(cd, { id: 'cd-tray', label: 'CD-ROM drive', hint: () => (trayOpen ? 'Click to close the tray' : 'Click to eject'), onClick: () => api.toggleTray() });
    interact.add(fl, { id: 'floppy', label: 'Floppy drive', hint: () => (diskIn ? 'Click to eject the disk' : 'Click to push the disk in'), onClick: () => api.toggleFloppy() });
  }

  // =========================================================================================================
  // SPEAKER
  // =========================================================================================================
  const sp = T.group('speaker');
  let knob, cone, lastThump = 0;
  {
    sp.position.set(L.SPEAKER.x, DY, L.SPEAKER.z);
    sp.rotation.y = 0.24;
    sp.add(T.at(box(0.118, 0.215, 0.125, m.beige, 0.017), 0, 0.1115, 0));
    for (const sx of [-1, 1]) sp.add(noCast(T.at(T.cyl(0.012, 0.012, 0.008, m.dark, 10), sx * 0.04, 0.004, 0.035)));
    const fz = 0.0625;
    sp.add(T.at(box(0.098, 0.118, 0.008, T.toon('#4f4a44'), 0.012), 0, 0.142, fz));
    cone = T.group('cone');
    cone.position.set(0, 0.142, fz + 0.004);
    cone.add(T.at(T.cyl(0.042, 0.042, 0.006, m.beigeD, 28), 0, 0, 0, HALF, 0, 0));
    const dish = T.lathe([[0.011, -0.007], [0.034, 0.003], [0.038, 0.0035]], T.toon('#2f2b28', { side: THREE.DoubleSide }), 28);
    dish.rotation.x = HALF; cone.add(noCast(dish));
    const capS = T.sphere(0.0125, T.toon('#5a544c'), 16, 10); capS.scale.set(1, 1, 0.5); capS.position.z = -0.005; cone.add(noCast(capS));
    sp.add(cone);
    // knob with dial markings
    const dialTex = T.canvasTex(128, 128, (c, w) => {
      c.clearRect(0, 0, w, w); c.strokeStyle = '#7d7566'; c.lineWidth = 3; c.lineCap = 'round';
      for (let i = 0; i <= 10; i++) { const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5; c.beginPath(); c.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); c.lineTo(64 + Math.cos(a) * (i % 5 ? 51 : 57), 64 + Math.sin(a) * (i % 5 ? 51 : 57)); c.stroke(); }
      c.fillStyle = '#7d7566'; c.font = '700 17px "Archivo", sans-serif'; c.textAlign = 'center'; c.fillText('VOL', 64, 122);
    }, { key: 'desk-dial' });
    sp.add(noCast(T.at(T.plane(0.06, 0.06, T.toon('#ffffff', { map: dialTex, transparent: true })), -0.014, 0.046, fz + 0.0006)));
    knob = T.group('knob');
    knob.position.set(-0.014, 0.046, fz);
    knob.add(T.at(T.cyl(0.017, 0.019, 0.016, m.dark, 20), 0, 0, 0.008, HALF, 0, 0));
    knob.add(noCast(T.at(box(0.0035, 0.013, 0.003, T.toon(P.orange)), 0, 0.009, 0.0165)));
    sp.add(knob);
    leds.speaker = T.glow('#3fa66a', 1.8);
    sp.add(fx(T.at(box(0.007, 0.007, 0.003, leds.speaker), 0.036, 0.046, fz + 0.001)));
    sp.add(noCast(T.at(T.cyl(0.007, 0.007, 0.004, m.slot, 12), 0.036, 0.026, fz, HALF, 0, 0)));
    g.add(sp);
    g.add(noCast(mk(tube(spline([[1.37, DY + 0.03, -3.02], [1.42, DY + 0.006, -3.09], [1.52, DY + 0.005, -3.16], [1.56, DY - 0.04, -3.218], [1.58, 0.5, -3.21]]), 30, 6, 0.0038), T.toon('#55504a'))));
    const knobAngle = (v) => THREE.MathUtils.degToRad(135 - 270 * v);
    knob.rotation.z = knobAngle(audio.volume);
    const paintSpk = () => T.setGlow(leds.speaker, audio.muted || audio.volume <= 0.001 ? '#4a3a2a' : '#3fa66a', audio.muted || audio.volume <= 0.001 ? 1 : 1.8);
    paintSpk();
    bus.on('volume', (v) => {
      gsap.to(knob.rotation, { z: knobAngle(v), duration: 0.25, ease: 'back.out(2.2)', overwrite: true });
      paintSpk();
      const now = performance.now();
      if (now - lastThump > 90) {
        lastThump = now;
        gsap.fromTo(cone.scale, { x: 1.14, y: 1.14, z: 2.4 }, { x: 1, y: 1, z: 1, duration: 0.42, ease: 'elastic.out(1.1, 0.35)', overwrite: true });
        gsap.fromTo(sp.scale, { y: 1.035, x: 0.985 }, { y: 1, x: 1, duration: 0.3, ease: 'back.out(3)', overwrite: true });
      }
    });
    let dragged = 0;
    interact.add(sp, {
      id: 'speaker', label: 'Speaker', cursor: 'ns-resize',
      hint: () => `Volume ${Math.round(audio.volume * 10)}${audio.muted ? ' (muted)' : ''} · drag up/down, or click to step`,
      onDown: () => { dragged = 0; },
      onDrag: (e) => {
        if (!e.dy) return;
        dragged += Math.abs(e.dy);
        if (audio.muted) audio.setMuted(false);
        const before = Math.round(audio.volume * 10);
        audio.setVolume(audio.volume - e.dy * 0.006);
        if (Math.round(audio.volume * 10) !== before) audio.sfx('tick');
      },
      onUp: () => { if (dragged > 6) audio.sfx('desk-blip', audio.volume); },
      onClick: () => api.stepVolume(),
    });
  }

  // =========================================================================================================
  // THE GNOME
  // =========================================================================================================
  const gn = T.group('gnome');
  let gnBody, gnArm, gnWaving = false, gnClicks = 0, gnLine = 0;
  const GN_REST = -1.0;
  {
    gn.position.set(L.GNOME.x, DY, L.GNOME.z);
    gn.rotation.y = -0.42;
    gn.scale.setScalar(1.12);
    gnBody = T.group('gnome-body');
    const red = m.red, redD = T.toon('#b8392f'), skin = T.toon(C.skin), white = T.toon(C.beard), bootM = T.toon(C.boot);
    for (const sx of [-1, 1]) { const b = T.sphere(0.022, bootM, 16, 12); b.scale.set(1, 0.72, 1.6); b.position.set(sx * 0.022, 0.015, 0.014); b.rotation.y = sx * 0.3; gnBody.add(b); }
    gnBody.add(T.lathe([[0, 0.016], [0.036, 0.018], [0.045, 0.036], [0.044, 0.06], [0, 0.06]], T.toon(C.gnBlue), 28));
    gnBody.add(T.lathe([[0, 0.05], [0.049, 0.052], [0.056, 0.062], [0.058, 0.076], [0.055, 0.092], [0.046, 0.114], [0.031, 0.13], [0, 0.133]], red, 36));
    gnBody.add(T.at(T.cyl(0.0585, 0.0592, 0.013, m.black, 32), 0, 0.074, 0));
    gnBody.add(noCast(T.at(box(0.021, 0.019, 0.007, T.toon(P.gold), 0.002), 0, 0.074, 0.0575)));
    // head: everything sits on a face that is actually visible between the hat brim and the beard
    const HY = 0.15;
    gnBody.add(T.at(T.sphere(0.037, skin, 28, 20), 0, HY, 0.003));
    for (const sx of [-1, 1]) {
      const ear = T.sphere(0.0095, skin, 12, 10); ear.scale.set(0.6, 1, 0.8); ear.position.set(sx * 0.0365, HY + 0.002, 0.0); gnBody.add(noCast(ear));
      gnBody.add(noCast(T.at(T.sphere(0.0052, m.black, 12, 10), sx * 0.0138, HY + 0.0095, 0.0345)));                                     // eyes
      gnBody.add(fx(T.at(T.sphere(0.0015, T.flat('#fdf6e6'), 6, 5), sx * 0.0138 + 0.0018, HY + 0.0118, 0.0392)));                         // glint
      const br = T.sphere(0.0072, white, 10, 8); br.scale.set(1.55, 0.5, 0.6); br.position.set(sx * 0.0146, HY + 0.0188, 0.0325); br.rotation.z = sx * -0.06; gnBody.add(noCast(br));
      const ck = T.sphere(0.0095, T.toon('#e89a84'), 10, 8); ck.scale.set(1, 0.8, 0.45); ck.position.set(sx * 0.0245, HY - 0.004, 0.0285); gnBody.add(noCast(ck));
      const mo = T.sphere(0.0125, white, 14, 10); mo.scale.set(1.75, 0.62, 0.8); mo.position.set(sx * 0.0148, HY - 0.0135, 0.041); mo.rotation.z = sx * -0.42; gnBody.add(noCast(mo));
    }
    gnBody.add(noCast(T.at(T.sphere(0.0138, T.toon('#e39378'), 16, 12), 0, HY - 0.003, 0.0415)));                                          // nose
    // beard: a bib that hangs from under the nose down over the belt
    const beard = T.lathe([[0, 0], [0.009, 0.003], [0.023, 0.02], [0.033, 0.041], [0.038, 0.059], [0.035, 0.072], [0.022, 0.081], [0, 0.083]], white, 36);
    beard.scale.set(1.12, 0.74, 0.6); beard.position.set(0, 0.0855, 0.0575); beard.rotation.x = -0.37;
    gnBody.add(beard);
    // hat: bent cone + brim, tipped back so the eyes show
    const hat = T.group('hat');
    hat.position.set(0, HY, 0.003); hat.rotation.x = -0.2;
    const hatCurve = spline([[0, 0.014, 0], [0, 0.065, -0.002], [0.004, 0.112, -0.006], [0.016, 0.15, -0.012], [0.036, 0.176, -0.016]]);
    hat.add(mk(tube(hatCurve, 22, 24, (t) => 0.0425 * Math.pow(1 - t, 0.9) + 0.0022), red));
    const brim = mk(new THREE.TorusGeometry(0.0405, 0.0075, 10, 32), redD); brim.rotation.x = HALF; brim.position.y = 0.019; hat.add(brim);
    gnBody.add(hat);
    // arms: left hangs with a tiny mug, right waves
    const armGeo = new THREE.CapsuleGeometry(0.011, 0.036, 5, 12);
    const mkArm = (sx, rot) => {
      const piv = T.group('arm');
      piv.position.set(sx * 0.049, 0.112, 0.004);
      piv.add(T.at(mk(armGeo, red), 0, 0.026, 0));
      piv.add(T.at(T.sphere(0.013, skin, 14, 10), 0, 0.058, 0));
      piv.add(noCast(T.at(T.cyl(0.013, 0.013, 0.007, white, 14), 0, 0.045, 0)));
      piv.rotation.z = rot;
      gnBody.add(piv);
      return piv;
    };
    const armL = mkArm(-1, 2.55);
    const tinyMug = T.group('tiny-mug', T.cyl(0.009, 0.008, 0.016, m.paper, 12), T.at(T.cyl(0.0075, 0.0075, 0.001, T.toon('#4a2c17'), 12), 0, 0.0082, 0));
    tinyMug.position.set(0, 0.064, 0.012); tinyMug.rotation.z = -2.55; armL.add(noCast(tinyMug));
    gnArm = mkArm(1, GN_REST);
    gn.add(gnBody);
    g.add(gn);
    interact.add(gn, { id: 'gnome', label: 'The gnome', hint: 'Click to say hi', onClick: () => api.gnomeClick() });
    scroll.cross(L.P.GNOME_WAVE, (dir) => { if (dir > 0) api.gnomeWave(); });
  }
  // dry one-liners built on real receipts from the works list; each names the work it brags about
  const GNOME_LINES = [
    ['CK-056', 'The LoRA pipeline cut an estimated electricity cost from about $22 million to about $1.50. I kept the math.'],
    ['CK-050', '5,200+ attackers banned by the fleet watchdogs. I waved at each one on the way out.'],
    ['CK-051', 'We replaced a $9,000-a-month MSP with scripts. I supervise the scripts.'],
    ['CK-055', 'Chad made a numerical kernel about 50x faster. I felt a breeze.'],
    ['CK-068', 'The billing audit engine recovered $23,887.50 of unbilled work. I found a paperclip.'],
    ['CK-060', 'Tuity was built in one day and passes 122 tests. I have been standing here since 2009.'],
    ['CK-001', 'ConversaTrait is 152,487 lines of code that can read your personality. I had a hunch already.'],
    ['CK-058', 'Fifteen private AI boxes at about $20 a month each. I cost nothing and I know everything.'],
    ['CK-059', 'Atlas is guarded by 464 automated tests. I am guarded by a stapler.'],
    ['CK-003', 'SharkSale has run 300+ sales training sessions. I am still not buying.'],
    ['CK-038', 'About 2,000 songs downloaded in about 15 minutes. None of them were about gnomes.'],
    ['CK-032', 'StaffLens was built and open-sourced in 24 hours. I do not get breaks either.'],
    ['CK-062', 'The Engine drafted a $170,000 engagement agreement. I drafted nothing. We are both proud.'],
    ['CK-064', 'The intake portal has 192 test files. Somebody around here is thorough and it is not me.'],
  ].filter(([id]) => byId[id]);

  // =========================================================================================================
  // STAPLER + PAPERWORK
  // =========================================================================================================
  const stapler = T.group('stapler');
  const papers = T.group('papers'), donePile = T.group('stapled-pile');
  const loose = [], done = [];
  let stArm, stapled = 0, refilling = false, sheetI = 0;
  const SHW = 0.168, SHH = 0.218;
  const LS = { x: 0.905, z: -2.80 }, DP = { x: 0.912, z: -2.452 };
  const ST = { x: L.STAPLER.x, z: L.STAPLER.z, rot: 1.22 };
  const MOUTH = { x: ST.x - Math.sin(ST.rot) * 0.062, z: ST.z - Math.cos(ST.rot) * 0.062 };
  const sheetGeo = new THREE.PlaneGeometry(SHW, SHH);
  {
    stapler.position.set(ST.x, DY, ST.z);
    stapler.rotation.y = ST.rot;
    stapler.add(T.at(box(0.04, 0.009, 0.172, m.black, 0.004), 0, 0.0045, 0.004));
    stapler.add(noCast(T.at(box(0.022, 0.003, 0.03, m.steel), 0, 0.0095, -0.058)));     // anvil
    stapler.add(T.at(box(0.034, 0.03, 0.026, m.black, 0.006), 0, 0.018, 0.075));        // hinge block
    stArm = T.group('stapler-arm');
    stArm.position.set(0, 0.024, 0.078);
    stArm.add(mk(loft([
      { z: 0.012, w: 0.03, h: 0.02, n: 3, y: 0.006 },
      { z: 0.0, w: 0.037, h: 0.03, n: 3.5, y: 0.008 },
      { z: -0.06, w: 0.038, h: 0.031, n: 3.5, y: 0.01 },
      { z: -0.125, w: 0.036, h: 0.028, n: 3.5, y: 0.009 },
      { z: -0.152, w: 0.03, h: 0.02, n: 3, y: 0.006 },
      { z: -0.16, w: 0.018, h: 0.01, n: 2.5, y: 0.003 },
    ], 24), m.red));
    stArm.add(T.at(box(0.022, 0.012, 0.14, m.steel, 0.003), 0, -0.008, -0.078));         // magazine
    stArm.add(noCast(T.at(box(0.03, 0.004, 0.05, T.toon('#b8392f'), 0.002), 0, 0.0245, -0.07))); // thumb pad
    stArm.rotation.x = 0.17;
    stapler.add(stArm);
    g.add(stapler);
    // a ream under the loose sheets so the stack has a body
    papers.add(T.at(box(SHW + 0.004, 0.014, SHH + 0.004, m.paper, 0.002), LS.x, DY + 0.007, LS.z, 0, 0.05, 0));
    papers.add(noCast(T.at(box(SHW + 0.006, 0.0015, SHH + 0.006, T.toon('#d9cfb8')), LS.x, DY + 0.005, LS.z, 0, 0.05, 0)));
    papers.add(noCast(T.at(box(SHW + 0.006, 0.0015, SHH + 0.006, T.toon('#d9cfb8')), LS.x, DY + 0.0095, LS.z, 0, 0.05, 0)));
    g.add(papers, donePile);
    interact.add(stapler, { id: 'stapler', label: 'Stapler', hint: 'Click to staple two works together', onClick: () => api.staple() });
    interact.add(papers, { id: 'papers', label: 'Loose paperwork', hint: 'One doodle per work · click to riffle', onClick: () => api.rifflePapers() });
    interact.add(donePile, {
      id: 'stapled-pile', label: 'Stapled packets', hint: 'Click a packet to read the work',
      enabled: () => done.length > 0,
      onClick: (e) => {
        let p = null;
        for (let o = e.hit?.object; o && !p; o = o.parent) p = o.userData.project || null;
        if (!p && done.length) p = done[done.length - 1].project;
        if (p) { audio.sfx('paper'); ui.showProject(p.id); }
      },
    });
  }
  // deterministic shuffle, receipts first
  const sheetOrder = (() => {
    const first = ['CK-056', 'CK-050', 'CK-001', 'CK-060', 'CK-058', 'CK-068', 'CK-051', 'CK-003'].map((id) => byId[id]).filter(Boolean);
    const rest = PROJECTS.filter((p) => !first.includes(p));
    const r = T.rng(7);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    return [...first, ...rest];
  })();
  const nextProject = () => (sheetOrder.length ? sheetOrder[sheetI++ % sheetOrder.length] : null);

  function doodle(c, p, cx, cy, s, r) {
    const j = () => (r() - 0.5) * s * 0.03;
    const line = (...pts) => { c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(cx + q[0] * s + j(), cy + q[1] * s + j()) : c.moveTo(cx + q[0] * s + j(), cy + q[1] * s + j()))); c.stroke(); };
    const rect = (x, y, w, h, fill) => { if (fill) { c.fillStyle = fill; c.fillRect(cx + x * s, cy + y * s, w * s, h * s); } line([x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y - 0.01]); };
    const circ = (x, y, rad, fill) => { c.beginPath(); c.ellipse(cx + x * s + j(), cy + y * s + j(), rad * s, rad * s * (0.94 + r() * 0.1), r(), 0, TAU); if (fill) { c.fillStyle = fill; c.fill(); } c.stroke(); };
    const acc = p.color || P.orange, soft = `${acc}55`;
    const k = `${p.type} ${p.category}`;
    c.strokeStyle = P.ink; c.lineWidth = 3.2; c.lineCap = 'round'; c.lineJoin = 'round';
    if (/bot|agent|assistant/i.test(k)) { // robot head
      rect(-0.3, -0.22, 0.6, 0.5, soft); circ(-0.13, -0.02, 0.07, '#fff'); circ(0.13, -0.02, 0.07, '#fff'); line([-0.15, 0.17], [0.15, 0.17]);
      line([0, -0.22], [0, -0.38]); circ(0, -0.42, 0.045, acc); line([-0.3, 0], [-0.4, 0.02]); line([0.3, 0], [0.4, 0.02]);
    } else if (/site|web|portal|board|dashboard|storefront|newsletter|mockup/i.test(k)) { // browser window
      rect(-0.42, -0.32, 0.84, 0.62, '#fff'); rect(-0.42, -0.32, 0.84, 0.12, soft); circ(-0.34, -0.26, 0.022, acc); circ(-0.27, -0.26, 0.022); circ(-0.2, -0.26, 0.022);
      rect(-0.34, -0.12, 0.3, 0.3, soft); line([0.04, -0.1], [0.34, -0.1]); line([0.04, 0], [0.3, 0]); line([0.04, 0.1], [0.34, 0.1]);
    } else if (/skill|prompt/i.test(k)) { // spark + scroll
      line([-0.3, 0.3], [0.2, -0.2]); line([0.2, -0.2], [0.3, -0.3]);
      for (const [x, y, q] of [[0.3, -0.3, 0.14], [-0.18, -0.2, 0.08], [0.32, 0.12, 0.07]]) { line([x - q, y], [x + q, y]); line([x, y - q], [x, y + q]); line([x - q * 0.6, y - q * 0.6], [x + q * 0.6, y + q * 0.6]); }
      circ(-0.3, 0.3, 0.05, acc);
    } else if (/security|shield|watchdog|forensic|incident|audit|governance/i.test(k)) { // shield + check
      c.fillStyle = soft; c.beginPath(); c.moveTo(cx, cy - 0.38 * s); c.lineTo(cx + 0.3 * s, cy - 0.26 * s); c.quadraticCurveTo(cx + 0.3 * s, cy + 0.2 * s, cx, cy + 0.38 * s); c.quadraticCurveTo(cx - 0.3 * s, cy + 0.2 * s, cx - 0.3 * s, cy - 0.26 * s); c.closePath(); c.fill(); c.stroke();
      c.lineWidth = 5; line([-0.13, 0], [-0.03, 0.12], [0.16, -0.12]);
    } else if (/cli|script|kernel|powershell|toolkit|executable|utility/i.test(k)) { // terminal
      rect(-0.42, -0.3, 0.84, 0.6, '#3a2618'); c.strokeStyle = '#fbf4e2'; line([-0.3, -0.12], [-0.18, 0], [-0.3, 0.12]); line([-0.1, 0.14], [0.12, 0.14]); c.strokeStyle = acc; line([-0.3, -0.22], [0.1, -0.22]);
    } else if (/pipeline|engine|automation|generator|routing|import/i.test(k)) { // boxes + arrows
      rect(-0.44, -0.12, 0.22, 0.24, soft); rect(-0.11, -0.12, 0.22, 0.24, '#fff'); rect(0.22, -0.12, 0.22, 0.24, soft);
      line([-0.21, 0], [-0.12, 0]); line([-0.15, -0.04], [-0.11, 0], [-0.15, 0.04]); line([0.12, 0], [0.21, 0]); line([0.18, -0.04], [0.22, 0], [0.18, 0.04]);
      line([-0.33, 0.24], [0.33, 0.24]); circ(0.33, 0.24, 0.035, acc);
    } else if (/extension|plugin|node pack/i.test(k)) { // puzzle piece
      rect(-0.26, -0.2, 0.52, 0.46, soft); circ(0, -0.24, 0.085, acc); circ(0.3, 0.03, 0.085, '#fff');
    } else if (/rag|ledger|data|ocr|email|backup|filings/i.test(k)) { // stacked discs
      for (let i = 2; i >= 0; i--) { c.fillStyle = i === 0 ? soft : '#fff'; c.beginPath(); c.ellipse(cx, cy + (-0.2 + i * 0.2) * s, 0.3 * s, 0.1 * s, 0, 0, TAU); c.fill(); c.stroke(); }
      line([-0.3, -0.2], [-0.3, 0.2]); line([0.3, -0.2], [0.3, 0.2]);
    } else if (/app|platform|game|launcher|wearable|prototype|spec/i.test(k)) { // phone with bars
      rect(-0.2, -0.36, 0.4, 0.72, '#fff'); rect(-0.13, 0.06, 0.07, 0.16, soft); rect(-0.035, -0.06, 0.07, 0.28, acc); rect(0.06, -0.16, 0.07, 0.38, soft); circ(0, 0.3, 0.025);
    } else { // lightbulb
      circ(0, -0.1, 0.24, soft); rect(-0.09, 0.14, 0.18, 0.14, '#fff'); line([-0.07, 0.2], [0.07, 0.2]);
      for (const a of [-2.4, -1.57, -0.74]) line([Math.cos(a) * 0.32, -0.1 + Math.sin(a) * 0.32], [Math.cos(a) * 0.42, -0.1 + Math.sin(a) * 0.42]);
    }
  }
  function makeSheet(p) {
    const r = T.rng(sheetI * 31 + 5);
    const tex = T.cardTex({
      w: 256, h: 332, bg: P.paper, lines: [],
      draw: (c, w, h) => {
        c.strokeStyle = P.ink; c.lineWidth = 5; c.lineJoin = 'round'; c.strokeRect(3, 3, w - 6, h - 6);
        if (!p) return;
        c.fillStyle = p.color; c.fillRect(8, 8, w - 16, 9);
        c.fillStyle = '#8c7a66'; c.textBaseline = 'middle'; c.textAlign = 'left'; hand(c, 21); c.fillText(p.id, 16, 34);
        c.textAlign = 'right'; c.fillText(String(p.status).split(' / ')[0], w - 16, 34, 120);
        // name, wrapped, hand-lettered
        c.fillStyle = P.ink; c.textAlign = 'center'; hand(c, 33);
        const words = String(p.name).replace(/\s*\(.*\)$/, '').split(' '), lines = [''];
        for (const wd of words) { const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${wd}` : wd; if (c.measureText(t).width > w - 34 && lines[lines.length - 1]) lines.push(wd); else lines[lines.length - 1] = t; }
        lines.slice(0, 3).forEach((ln, i) => c.fillText(ln, w / 2, 70 + i * 33, w - 24));
        const top = 70 + Math.min(3, lines.length) * 33;
        doodle(c, p, w / 2, top + (h - top - 44) / 2, Math.min(170, h - top - 60), r);
        c.fillStyle = '#8c7a66'; hand(c, 19); c.fillText(String(p.type), w / 2, h - 24, w - 30);
      },
    });
    const sh = mk(sheetGeo, T.toon(C.lit, { map: tex }));
    sh.rotation.x = -HALF;
    sh.userData.project = p; sh.userData.noCast = true;
    sh.castShadow = false; sh.receiveShadow = true;
    return sh;
  }
  const looseY = (i) => DY + 0.0155 + i * 0.0017;
  function refill(animated) {
    refilling = animated;
    for (let i = 0; i < 8; i++) {
      const sh = makeSheet(nextProject());
      const x = LS.x + (rnd() - 0.5) * 0.016, z = LS.z + (rnd() - 0.5) * 0.016;
      sh.position.set(x, looseY(i), z); sh.rotation.z = 0.05 + (rnd() - 0.5) * 0.3;
      papers.add(sh); loose.push(sh);
      if (animated) {
        gsap.from(sh.position, { y: looseY(i) + 0.3 + i * 0.03, x: x - 0.12, duration: 0.42, delay: i * 0.055, ease: 'power2.in', onComplete: i === 7 ? () => { refilling = false; } : undefined });
        gsap.from(sh.rotation, { z: sh.rotation.z + 0.9, duration: 0.42, delay: i * 0.055 });
        gsap.delayedCall(0.42 + i * 0.055, () => audio.sfx('paper'));
      }
    }
  }
  refill(false);
  const disposeSheet = (sh) => { sh.material.map?.dispose(); sh.material.dispose(); };
  const MILESTONES = {
    1: 'Stapled. Paperwork is 90% of the job.',
    3: 'Three packets. Click one to read the work inside.',
    5: 'Five. The Service Agreement Autopilot does this without the wrist pain.',
    10: 'Ten packets. You have automated nothing, but it feels productive.',
    20: 'Twenty. The stapler would like to discuss overtime.',
    35: 'Thirty-five. This is now the most thorough audit of this desk ever conducted.',
    52: 'Every work on file, stapled. Go outside.',
  };

  // =========================================================================================================
  // CHAIR
  // =========================================================================================================
  const chair = T.group('chair');
  let chairSpin, chairW = 0, chairSettled = true;
  {
    chair.position.set(L.CHAIR.x, 0, L.CHAIR.z);
    chair.rotation.y = L.CHAIR.rotY;
    const dk = m.dark;
    chair.add(T.at(T.cyl(0.038, 0.052, 0.075, m.chrome, 20), 0, 0.118, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.35, leg = T.group('leg');
      leg.rotation.y = a;
      leg.add(T.at(box(0.038, 0.024, 0.29, m.chrome, 0.009), 0, 0.088, 0.17, 0.1, 0, 0));
      leg.add(T.at(box(0.03, 0.035, 0.03, dk, 0.006), 0, 0.058, 0.305));
      leg.add(T.at(T.cyl(0.028, 0.028, 0.026, dk, 14), 0, 0.028, 0.305, 0, 0.5 + i, HALF));
      chair.add(leg);
    }
    chair.add(T.at(T.cyl(0.034, 0.038, 0.14, dk, 16), 0, 0.215, 0));
    chair.add(T.at(T.cyl(0.02, 0.02, 0.16, m.chrome, 14), 0, 0.33, 0));
    chairSpin = T.group('chair-top');
    const sp2 = chairSpin;
    sp2.add(T.at(box(0.17, 0.035, 0.22, dk, 0.012), 0, 0.412, -0.01));
    sp2.add(noCast(T.at(T.cyl(0.006, 0.006, 0.1, m.chrome, 8), 0.13, 0.405, 0.03, 0, 0, HALF)));
    sp2.add(noCast(T.at(T.sphere(0.014, dk, 10, 8), 0.185, 0.405, 0.03)));
    sp2.add(T.at(box(0.52, 0.105, 0.5, m.leather, 0.048), 0, 0.478, 0.02));                         // seat
    sp2.add(T.at(box(0.5, 0.06, 0.1, m.leather, 0.03), 0, 0.492, 0.235));                           // waterfall front roll
    for (const z of [-0.07, 0.1]) sp2.add(noCast(T.at(box(0.4, 0.005, 0.007, m.leatherD), 0, 0.5305, z)));
    const back = T.group('chair-back');
    back.position.set(0, 0.56, -0.245); back.rotation.x = -0.12;
    back.add(T.at(box(0.47, 0.6, 0.095, m.leather, 0.046), 0, 0.3, 0));
    back.add(T.at(box(0.4, 0.13, 0.1, m.leather, 0.045), 0, 0.565, 0.022));                         // headrest roll
    back.add(T.at(box(0.44, 0.57, 0.02, m.leatherD, 0.01), 0, 0.3, -0.045));                        // back shell
    for (const y of [0.16, 0.33]) back.add(noCast(T.at(box(0.37, 0.006, 0.007, m.leatherD), 0, y, 0.0475)));
    for (const y of [0.08, 0.245, 0.41]) for (const x of [-0.1, 0.1]) back.add(noCast(T.at(T.sphere(0.011, m.leatherD, 10, 8), x, y, 0.047)));
    sp2.add(back);
    sp2.add(T.at(box(0.075, 0.24, 0.024, dk, 0.008), 0, 0.5, -0.275, -0.12, 0, 0));               // spine
    for (const sx of [-1, 1]) {
      sp2.add(T.at(box(0.066, 0.036, 0.27, m.leatherD, 0.017), sx * 0.292, 0.705, 0.005));
      sp2.add(mk(tube(spline([[sx * 0.2, 0.425, 0.05], [sx * 0.275, 0.43, 0.065], [sx * 0.296, 0.5, 0.085], [sx * 0.292, 0.69, 0.075]]), 20, 8, 0.0115), m.chrome));
      sp2.add(mk(tube(spline([[sx * 0.292, 0.69, -0.09], [sx * 0.292, 0.63, -0.16], [sx * 0.25, 0.6, -0.225]]), 12, 8, 0.0105), m.chrome));
    }
    chair.add(chairSpin);
    g.add(chair);
    interact.add(chair, { id: 'chair', label: 'Chair', hint: 'Click to spin it', onClick: (e) => api.spinChair(e?.point ? (e.point.x < L.CHAIR.x ? 1 : -1) : 0) });
  }

  // =========================================================================================================
  // LAMP, MUG, PEN CUP
  // =========================================================================================================
  const lamp = T.group('desk-lamp');
  let lampOn = true, lampLight, bulbMat, shadeIn;
  const LAMP_I = 0.14;
  {
    lamp.position.set(0.865, DY, -3.05);
    lamp.add(T.lathe([[0, 0], [0.07, 0], [0.075, 0.006], [0.07, 0.015], [0.03, 0.024], [0.016, 0.034], [0, 0.034]], m.brass, 28));
    lamp.add(noCast(T.at(T.cyl(0.008, 0.008, 0.012, m.dark, 10), 0.04, 0.024, 0.03)));       // rocker switch
    const armC = spline([[0, 0.03, 0], [0, 0.2, 0], [0.004, 0.33, 0.006], [0.04, 0.415, 0.045], [0.105, 0.44, 0.11], [0.15, 0.425, 0.155]]);
    lamp.add(mk(tube(armC, 36, 8, 0.0075), m.brass));
    lamp.add(T.at(T.sphere(0.014, m.brass, 12, 8), 0, 0.2, 0));
    const head = T.group('lamp-head');
    head.position.set(0.152, 0.424, 0.157); head.rotation.set(0.5, 0, -0.5);
    head.add(T.lathe([[0.016, 0.062], [0.022, 0.058], [0.034, 0.04], [0.082, -0.012], [0.086, -0.018]], T.toon(C.lampGreen, { side: THREE.DoubleSide }), 28));
    head.add(T.at(T.cyl(0.016, 0.018, 0.02, m.brass, 12), 0, 0.068, 0));
    shadeIn = T.glow('#ffe6b0', 1.25, { side: THREE.DoubleSide });
    head.add(fx(T.lathe([[0.02, 0.056], [0.032, 0.038], [0.079, -0.012]], shadeIn, 24)));
    bulbMat = T.glow('#fff1c9', 2.4);
    head.add(fx(T.at(T.sphere(0.021, bulbMat, 14, 10), 0, 0.012, 0)));
    lamp.add(head);
    g.add(lamp);
    lampLight = new THREE.SpotLight('#ffd49a', LAMP_I, 1.6, 0.8, 0.7, 2);
    lampLight.position.set(1.02, DY + 0.40, -2.89);
    lampLight.target.position.set(1.12, DY, -2.78);
    g.add(lampLight, lampLight.target);
    interact.add(lamp, { id: 'desk-lamp', label: 'Desk lamp', hint: () => (lampOn ? 'Click to switch it off' : 'Click to switch it on'), onClick: () => api.setLamp(!lampOn) });
  }

  const mug = T.group('mug');
  let sips = 0;
  {
    mug.position.set(2.69, DY, -2.5);
    mug.rotation.y = -0.5;
    const white = T.toon(C.white);
    mug.add(T.lathe([[0, 0], [0.036, 0], [0.04, 0.005], [0.041, 0.088], [0.0385, 0.09], [0.036, 0.086], [0.035, 0.012], [0, 0.01]], white, 28));
    mug.add(noCast(T.at(T.cyl(0.0355, 0.0355, 0.002, T.toon('#4a2c17'), 24), 0, 0.074, 0)));
    const hd = mk(new THREE.TorusGeometry(0.024, 0.0065, 8, 18, Math.PI * 1.15), white); hd.position.set(0.04, 0.047, 0); hd.rotation.z = -Math.PI * 0.575; mug.add(hd);
    const mugTex = T.canvasTex(512, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h); c.fillStyle = P.navy; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '700 30px "Archivo", sans-serif'; c.fillText('WORLD’S OKAYEST', w * 0.25, 40);
      c.font = '700 58px "Archivo", sans-serif'; c.fillStyle = P.red; c.fillText('CITO', w * 0.25, 90);
    }, { key: 'desk-mug' });
    const pr = T.cyl(0.0415, 0.0415, 0.06, T.toon('#ffffff', { map: mugTex, transparent: true }), 28, true);
    pr.position.y = 0.047; pr.rotation.y = Math.PI * 0.5; mug.add(noCast(pr));
    g.add(mug);
    interact.add(mug, { id: 'mug', label: 'Coffee', hint: 'Click to take a sip', onClick: () => api.sip() });
  }
  const SIP_LINES = ['Coffee: the original retry loop.', 'Still warm. Suspicious.', 'That was the last of it. There is always more.', 'Caffeine acquired. 105 works do not ship themselves.'];

  const penCup = T.group('pen-cup');
  const pens = [];
  {
    penCup.position.set(1.515, DY, -2.97);
    penCup.add(T.lathe([[0, 0], [0.032, 0], [0.034, 0.004], [0.036, 0.085], [0.0335, 0.085], [0.0315, 0.008], [0, 0.006]], T.toon(P.navy, { side: THREE.DoubleSide }), 20));
    penCup.add(noCast(T.at(T.cyl(0.0365, 0.0365, 0.006, T.toon(P.gold), 20, true), 0, 0.07, 0)));
    const cols = [P.yellow, P.red, P.blue, P.green, '#2c2826'];
    cols.forEach((col, i) => {
      const a = (i / cols.length) * TAU + 0.4, pen = T.group('pen');
      pen.add(T.at(T.cyl(0.0045, 0.0045, 0.13, T.toon(col), 8), 0, 0.065, 0));
      pen.add(T.at(i === 0 ? T.cyl(0.0048, 0.0048, 0.014, T.toon('#e79aa0'), 8) : T.cyl(0.005, 0.005, 0.03, T.toon(T.shade(col, -0.25)), 8), 0, i === 0 ? 0.137 : 0.118, 0));
      pen.position.set(Math.cos(a) * 0.012, 0.008, Math.sin(a) * 0.012);
      pen.rotation.set(Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24);
      pen.userData.rx = pen.rotation.x; pen.userData.rz = pen.rotation.z;
      penCup.add(noCast(pen)); pens.push(pen);
    });
    g.add(penCup);
    interact.add(penCup, { id: 'pen-cup', label: 'Pen cup', hint: 'Click to rattle it', onClick: () => api.rattlePens() });
  }

  // =========================================================================================================
  // THE FIRE (panel 6): cardboard box labelled PROD, flames, embers, smoke, extinguisher
  // =========================================================================================================
  // The box sits behind the gnome's left shoulder, 27 cm west and 22 cm north of L.FIREBOX: at the layout position it is
  // half hidden by the chair from the desk station and 40 cm outside the frame from the seated pose, so the fire of
  // storyboard panel 6 (right of the monitor, behind the gnome) never made it on screen.
  const FB = { x: L.FIREBOX.x - 0.27, z: L.FIREBOX.z - 0.22 }, BW = 0.23, BH = 0.15, BD = 0.2;
  const fire = T.group('firebox');
  const boxG = T.group('box');
  const flameRig = T.group('flames');
  const cardM = T.toon(C.card), cardInM = T.toon(C.cardIn), junkM = T.toon(C.white);
  let labelM;
  const fireU = { i: { value: 0 } };
  // Cartoon flames: each tongue is a fat teardrop (widest a quarter of the way up, pointed tip that licks sideways) with
  // three hotter cores nested inside it. x = root offset, h = height, w = half width at the belly, lean = how far the tip
  // drifts (negative = toward the monitor), z = depth layer, ph/sp = phase and speed. "drop" tongues are the little flames
  // that break off and float away.
  const FROWS = 14;
  const TONGUES = [
    { x: 0.0, h: 0.84, w: 0.15, lean: -0.1, z: -0.05, ph: 0.0, sp: 1.0, bands: 4 },
    { x: -0.085, h: 0.66, w: 0.12, lean: -0.3, z: -0.035, ph: 1.7, sp: 1.17, bands: 4, gust: 0.22 },   // licks west, behind the gnome
    { x: 0.085, h: 0.58, w: 0.11, lean: 0.15, z: -0.04, ph: 3.1, sp: 1.1, bands: 4 },
    { x: -0.03, h: 0.45, w: 0.1, lean: -0.05, z: 0.03, ph: 4.4, sp: 1.32, bands: 4 },
    { x: 0.07, h: 0.33, w: 0.082, lean: 0.08, z: 0.05, ph: 5.6, sp: 1.5, bands: 4 },
    { x: -0.105, h: 0.37, w: 0.082, lean: -0.17, z: 0.045, ph: 2.3, sp: 1.42, bands: 4, gust: 0.25 },
    { x: -0.17, h: 0.15, w: 0.034, lean: -0.03, z: -0.01, ph: 0.2, sp: 0.5, bands: 2, drop: true, y0: 0.6, rise: 0.4, drift: -0.14 },
    { x: 0.03, h: 0.13, w: 0.03, lean: 0.02, z: 0.0, ph: 0.55, sp: 0.62, bands: 2, drop: true, y0: 0.82, rise: 0.34, drift: -0.06 },
    { x: 0.16, h: 0.12, w: 0.028, lean: 0.03, z: -0.02, ph: 0.85, sp: 0.74, bands: 2, drop: true, y0: 0.52, rise: 0.38, drift: 0.05 },
  ];
  const BANDK = [1, 0.78, 0.56, 0.33];
  let flameMesh, flamePos, halo;
  function shapeFlames(time, I) {
    let o = 0;
    const thin = Math.min(1, I * 1.6);
    for (let n = 0; n < TONGUES.length; n++) {
      const tg = TONGUES[n];
      let bx = tg.x, by = 0, hh = tg.h, ww = tg.w, lean = tg.lean, root = 0.5;
      if (tg.gust) lean *= 1 + tg.gust * Math.sin(time * 0.9 + tg.ph);   // the side tongues breathe in and out
      if (tg.drop) {
        const u = (time * tg.sp + tg.ph) % 1, sz = (1 - u) * Math.min(1, u * 6);
        by = (tg.y0 + u * tg.rise) * I; bx = tg.x + tg.drift * u + Math.sin(u * 7 + tg.ph * 9) * 0.02; hh *= sz; ww *= sz; root = 0.12;
      }
      const H = hh * I * (0.88 + 0.12 * Math.sin(time * 4.1 * tg.sp + tg.ph * 2) + 0.05 * Math.sin(time * 7.3 * tg.sp + tg.ph));
      const wob = time * 2.5 * tg.sp - tg.ph, flick = Math.sin(time * 1.7 * tg.sp + tg.ph * 1.3);
      const bow = (tg.lean < 0 ? 0.3 : -0.3) * (0.7 + 0.3 * Math.sin(time * 1.1 * tg.sp + tg.ph));   // belly swings one way, tip hooks back: a comma, not a blade
      for (let b = 0; b < tg.bands; b++) {
        const k = tg.drop ? (b ? 0.5 : 1) : BANDK[b], z = tg.z + b * 0.003;
        for (let r = 0; r <= FROWS; r++) {
          const t = r / FROWS, tt = t * k;   // tt: where this row sits on the outer tongue, so every core follows the same spine
          const cx = (lean * Math.pow(tt, 1.5) + ww * (bow * Math.sin(Math.PI * Math.pow(tt, 0.85)) + 0.46 * Math.pow(tt, 1.3) * Math.sin(tt * 2.7 - wob) + 0.8 * tt * tt * tt * flick)) * I;
          const px = bx + cx, py = by + tt * H;
          if (r < FROWS) {
            const e = Math.min(1, t / 0.24), W = ww * k * (1 - t) * (1 - t) * (1 + 3 * t) * (root + (1 - root) * e * e * (3 - 2 * e)) * (1 + 0.07 * Math.sin(t * 7 - time * 5.2 * tg.sp + tg.ph)) * thin;
            flamePos[o] = px - W; flamePos[o + 1] = py; flamePos[o + 2] = z;
            flamePos[o + 3] = px + W; flamePos[o + 4] = py; flamePos[o + 5] = z; o += 6;
          } else { flamePos[o] = px; flamePos[o + 1] = py; flamePos[o + 2] = z; o += 3; }
        }
      }
    }
    flameMesh.geometry.attributes.position.needsUpdate = true;
  }
  const foam = [];
  let fireState = 'idle', fireLight, embers, emberPos, emberVel, emberLife, ignitedOnce = false, smokeT = 0, burnT = 0, hinted = false;
  const EMBERS = 30;
  {
    fire.position.set(FB.x, DY, FB.z);
    boxG.rotation.y = -0.2;
    const labelTex = T.canvasTex(256, 168, (c, w, h) => {
      c.fillStyle = C.card; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(120,80,30,0.25)'; c.lineWidth = 2; for (let y = 14; y < h; y += 13) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + 2); c.stroke(); }
      c.fillStyle = 'rgba(245,235,205,0.75)'; c.fillRect(w / 2 - 22, 0, 44, h);                    // packing tape
      c.fillStyle = P.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; hand(c, 86); c.fillText('PROD', w / 2, 70);
      hand(c, 30); c.fillText('(do not touch)', w / 2, 132);
      c.strokeStyle = P.ink; c.lineWidth = 5; c.lineCap = 'round';
      for (const x of [26, 230]) { c.beginPath(); c.moveTo(x, 150); c.lineTo(x, 112); c.moveTo(x - 10, 124); c.lineTo(x, 110); c.lineTo(x + 10, 124); c.stroke(); }
    }, { key: 'desk-prod' });
    labelM = T.toon('#ffffff', { map: labelTex });
    const t = 0.007;
    boxG.add(T.at(box(BW, t, BD, cardInM), 0, t / 2, 0));
    const wallMats = (front) => [cardM, cardM, cardM, cardM, front ? labelM : cardInM, front ? cardInM : labelM];
    boxG.add(T.at(mk(new THREE.BoxGeometry(BW, BH, t), wallMats(true)), 0, BH / 2, BD / 2 - t / 2));
    boxG.add(T.at(mk(new THREE.BoxGeometry(BW, BH, t), [cardM, cardM, cardM, cardM, cardInM, cardM]), 0, BH / 2, -BD / 2 + t / 2));
    boxG.add(T.at(mk(new THREE.BoxGeometry(t, BH, BD - t * 2), [cardInM, labelM, cardM, cardM, cardM, cardM]), -BW / 2 + t / 2, BH / 2, 0));
    boxG.add(T.at(mk(new THREE.BoxGeometry(t, BH, BD - t * 2), [cardM, cardInM, cardM, cardM, cardM, cardM]), BW / 2 - t / 2, BH / 2, 0));
    // flaps, splayed open with a little wonk
    const flap = (len, d, axis, sign, ang) => {
      const piv = T.group('flap');
      const f = axis === 'x' ? box(len, 0.005, d, cardM) : box(d, 0.005, len, cardM);
      if (axis === 'x') { piv.position.set(0, BH, sign * BD / 2); f.position.z = sign * d / 2; piv.rotation.x = ang; }
      else { piv.position.set(sign * BW / 2, BH, 0); f.position.x = sign * d / 2; piv.rotation.z = ang; }
      piv.add(f); boxG.add(piv);
    };
    flap(BW - 0.012, 0.085, 'x', 1, -0.5);    // front: lifts clear of the label
    flap(BW - 0.012, 0.085, 'x', -1, 0.95);   // back: stands up
    flap(BD - 0.02, 0.08, 'z', -1, -0.4);     // west: lifts
    flap(BD - 0.02, 0.08, 'z', 1, -0.85);     // east: droops
    // what is in PROD: binders, a tangle of cable, crumpled change requests
    boxG.add(T.at(box(0.03, 0.15, 0.13, T.toon(P.blue), 0.004), -0.06, 0.085, 0.0, 0, 0.1, 0.12));
    boxG.add(T.at(box(0.03, 0.16, 0.13, T.toon(P.green), 0.004), -0.022, 0.088, -0.005, 0, -0.05, -0.06));
    boxG.add(T.at(box(0.11, 0.012, 0.15, junkM, 0.003), 0.04, 0.12, 0.0, 0.1, 0.3, -0.25));
    for (const [x, y, z, r] of [[0.05, 0.145, 0.04, 0.026], [0.07, 0.14, -0.04, 0.022], [0.02, 0.15, -0.02, 0.02]]) {
      const ball = mk(new THREE.IcosahedronGeometry(r, 0), junkM); ball.position.set(x, y, z); ball.rotation.set(x * 30, y * 20, z * 40); boxG.add(ball);
    }
    fire.add(boxG);

    // flames: real flame-shaped geometry (nested hot cores), re-shaped every frame. They sit on the ink layer on
    // purpose: a silhouette this clean wants an outline, and it stops the wall's ink lines showing through the fire.
    {
      const BANDS = [['#ea4a1c', 1.0], ['#ff8421', 1.0], ['#ffc02e', 1.0], ['#ffdc5c', 1.0]];   // all under the bloom threshold: the heart must not burn out to white
      let nv = 0, ni = 0;
      for (const tg of TONGUES) { nv += tg.bands * (FROWS * 2 + 1); ni += tg.bands * ((FROWS - 1) * 6 + 3); }
      flamePos = new Float32Array(nv * 3);
      const colArr = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new Uint16Array(ni);
      const cc = new THREE.Color();
      let v = 0, ii = 0;
      for (const tg of TONGUES) for (let b = 0; b < tg.bands; b++) {
        const band = BANDS[tg.drop ? b * 2 : b];
        cc.set(band[0]).multiplyScalar(band[1]);
        const v0 = v;
        for (let r = 0; r <= FROWS; r++) for (let q = 0; q < (r < FROWS ? 2 : 1); q++) { colArr[v * 3] = cc.r; colArr[v * 3 + 1] = cc.g; colArr[v * 3 + 2] = cc.b; nrm[v * 3 + 2] = 1; v++; }
        for (let r = 0; r < FROWS - 1; r++) { const a = v0 + r * 2; idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = a + 2; idx[ii++] = a + 1; idx[ii++] = a + 3; idx[ii++] = a + 2; }
        const a = v0 + (FROWS - 1) * 2; idx[ii++] = a; idx[ii++] = a + 1; idx[ii++] = a + 2;
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.BufferAttribute(flamePos, 3).setUsage(THREE.DynamicDrawUsage));
      fg.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      fg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      fg.setIndex(new THREE.BufferAttribute(idx, 1));
      fg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.6);
      flameMesh = mk(fg, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }));
      flameMesh.position.y = BH - 0.045;
      flameMesh.userData.noCast = true; flameMesh.userData.noReceive = true;
      flameRig.add(flameMesh);
    }
    // a soft orange wash behind the flames, like the watercolour bleed around the fire in the storyboard
    halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puffTex('#ffffff', { hard: 0 }), color: '#ff8a2a', transparent: true, opacity: 0, depthWrite: false }));
    halo.position.set(-0.04, BH + 0.36, -0.14); halo.scale.set(1.25, 1.35, 1); halo.renderOrder = 2;
    flameRig.add(T.noOutline(halo));
    flameRig.visible = false;
    fire.add(flameRig);
    g.add(fire);

    fireLight = new THREE.PointLight('#ff5a12', 0, 4.5, 1);   // deep orange: tints the room without lifting luminance into bloom
    fireLight.position.set(FB.x - 0.05, DY + 0.55, FB.z + 0.12);
    g.add(fireLight);

    emberPos = new Float32Array(EMBERS * 3).fill(-50); emberVel = new Float32Array(EMBERS * 3); emberLife = new Float32Array(EMBERS);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
    eg.boundingSphere = new THREE.Sphere(new THREE.Vector3(FB.x, 1.6, FB.z), 3);
    embers = new THREE.Points(eg, new THREE.PointsMaterial({ map: T.puffTex('#ffffff', { hard: 0.5 }), color: new THREE.Color('#ffb347').multiplyScalar(2.2), size: 0.022, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    embers.visible = false; embers.frustumCulled = false;
    g.add(T.noOutline(embers));

    interact.add(fire, {
      id: 'firebox', label: 'A box labelled PROD', highlight: [boxG],
      hint: () => (fireState === 'burning' ? 'Click to assess the situation' : fireState === 'out' ? 'Click to file the post-mortem' : 'Click to poke it'),
      onClick: () => api.pokeBox(),
    });
  }
  // the tooltip label is a plain string, so repaint it whenever the fire changes state
  const fireSpec = interact.get('firebox');
  const paintFireLabel = () => { if (fireSpec) fireSpec.label = fireState === 'burning' ? 'PROD (on fire)' : fireState === 'out' ? 'PROD (extinguished)' : 'A box labelled PROD'; };
  paintFireLabel();

  // puff pool: smoke, steam, extinguisher spray
  const PUFFS = 34, puffs = [];
  {
    const tex = T.puffTex('#ffffff', { hard: 0.25 });
    for (let i = 0; i < PUFFS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; s.renderOrder = 8;
      g.add(T.noOutline(s));
      puffs.push({ s, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 0.1, s1: 0.3, op: 0.5, grav: 0, drag: 0 });
    }
  }
  let puffI = 0;
  function puff(x, y, z, vx, vy, vz, life, s0, s1, hex, op, grav = 0, drag = 0.6) {
    const p = puffs[puffI]; puffI = (puffI + 1) % PUFFS;
    p.s.position.set(x, y, z); p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.op = op; p.grav = grav; p.drag = drag;
    p.s.material.color.setHex(hex); p.s.material.opacity = 0; p.s.material.rotation = Math.random() * TAU; p.s.scale.setScalar(s0); p.s.visible = true;
  }

  // extinguisher
  const ex = T.group('extinguisher');
  let nozzle, exBusy = false;
  const EX = { x: 3.4, z: -2.12, rot: 0.5 };
  {
    ex.position.set(EX.x, 0, EX.z);
    ex.rotation.order = 'YXZ'; ex.rotation.y = EX.rot;
    ex.add(T.at(T.cyl(0.06, 0.062, 0.016, m.black, 24), 0, 0.008, 0));
    ex.add(T.lathe([[0, 0.012], [0.054, 0.012], [0.057, 0.02], [0.057, 0.3], [0.052, 0.335], [0.034, 0.362], [0.021, 0.372], [0.021, 0.39], [0, 0.39]], m.red, 28));
    const lblTex = T.canvasTex(512, 160, (c, w, h) => {
      c.fillStyle = '#fbf4e2'; c.fillRect(0, 0, w, h);
      c.strokeStyle = P.ink; c.lineWidth = 5; c.strokeRect(3, 3, w - 6, h - 6);
      for (const ox of [0, w / 2]) {
        c.fillStyle = P.red; c.beginPath(); c.moveTo(ox + 44, 122); c.bezierCurveTo(ox + 10, 90, ox + 40, 62, ox + 36, 30); c.bezierCurveTo(ox + 64, 52, ox + 58, 76, ox + 70, 84); c.bezierCurveTo(ox + 74, 70, ox + 70, 60, ox + 78, 50); c.bezierCurveTo(ox + 100, 86, ox + 86, 112, ox + 66, 124); c.closePath(); c.fill();
        c.fillStyle = P.ink; c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = '700 44px "Archivo", sans-serif'; c.fillText('FIRE', ox + 104, 56);
        hand(c, 27); c.fillText('in case of PROD', ox + 104, 104, 142);
      }
    }, { key: 'desk-ext-label' });
    ex.add(noCast(T.at(T.cyl(0.0578, 0.0578, 0.105, T.toon('#d6d6d6', { map: lblTex }), 28, true), 0, 0.185, 0)));
    ex.add(T.at(box(0.034, 0.03, 0.034, m.black, 0.006), 0, 0.402, 0));
    ex.add(T.at(box(0.016, 0.008, 0.11, m.black, 0.003), 0, 0.422, -0.035, -0.22, 0, 0));          // squeeze lever
    ex.add(T.at(box(0.016, 0.008, 0.095, m.steelD, 0.003), 0, 0.398, -0.04, 0.05, 0, 0));          // carry handle
    ex.add(noCast(T.at(mk(new THREE.TorusGeometry(0.011, 0.0022, 6, 14), T.toon(P.yellow)), 0.022, 0.416, 0.0, 0, HALF, 0)));
    ex.add(T.at(T.cyl(0.015, 0.015, 0.008, m.paper, 14), 0, 0.4, 0.021, HALF, 0, 0));        // gauge
    ex.add(noCast(T.at(box(0.002, 0.011, 0.002, m.red), 0.002, 0.402, 0.0258, 0, 0, -0.5)));
    ex.add(mk(tube(spline([[-0.018, 0.4, 0], [-0.06, 0.39, -0.01], [-0.084, 0.31, -0.02], [-0.076, 0.2, -0.03], [-0.07, 0.15, -0.045]]), 26, 8, 0.008), m.black));
    nozzle = T.group('nozzle');
    nozzle.position.set(-0.07, 0.15, -0.045); nozzle.rotation.x = -HALF - 0.4;
    nozzle.add(T.lathe([[0.008, 0], [0.011, 0.01], [0.022, 0.06], [0.024, 0.062], [0.0, 0.01]], m.black, 16));
    ex.add(nozzle);
    ex.add(noCast(T.at(box(0.02, 0.012, 0.03, m.steelD, 0.003), -0.058, 0.2, -0.018)));            // hose clip
    g.add(ex);
    interact.add(ex, { id: 'extinguisher', label: 'Fire extinguisher', hint: () => (fireState === 'burning' ? 'Click. Quickly, ideally.' : 'Click to test it'), onClick: () => api.useExtinguisher() });
  }

  // =========================================================================================================
  // finish the scene graph
  // =========================================================================================================
  T.shadows(g);
  g.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.noCast) o.castShadow = false;
    if (o.userData.noReceive) o.receiveShadow = false;
    if (o.layers.mask === (1 << T.LAYER_FX)) { o.castShadow = false; o.receiveShadow = false; }
  });
  ctx.scene.add(g);

  // =========================================================================================================
  // behaviour
  // =========================================================================================================
  let lastOn = null, fakeTok = 0, hddT = 0, ledT = 0, hddLit = false;
  function paintPower(on) {
    T.setGlow(leds.monitor, on ? '#48e06a' : '#3a4a35', on ? 2.2 : 1);
    T.setGlow(leds.tower, on ? '#48e06a' : '#3a4a35', on ? 2.2 : 1);
    T.setGlow(leds.kb, on ? '#48e06a' : '#3a4a35', on ? 1.8 : 1);
    leds.turbo.color.set(on ? '#ffffff' : '#4a4a4a');
  }
  paintPower(false);
  function setOsState(s) {
    if (!SCR_GLOW[s]) s = state.pcOn ? 'desktop' : 'off';
    if (s === osState) return;
    const prev = osState; osState = s; osT = 0; scrAcc = 0;
    if (s === 'post' && (prev === 'off' || prev === 'safe')) audio.sfx('powerup');
    if (s === 'off' && prev !== 'off') audio.sfx('powerdown');
    booting = s === 'post' || s === 'splash';
    hddT = 0.25;
    if (ctx.os) { domDirty = true; domT = -9; } else drawScreen();   // the kernel emits os:state before it swaps its DOM: repaint next frame
    const [col, inten] = SCR_GLOW[s] || SCR_GLOW.desktop;
    scrLight.color.set(col);
    gsap.to(scrLight, { intensity: inten, duration: 0.4, overwrite: true });
    if (s === 'splash' && !ignitedOnce) { ignitedOnce = true; gsap.delayedCall(0.7, () => api.ignite()); }
  }
  bus.on('os:state', (s) => setOsState(typeof s === 'string' ? s : 'off'));
  // Dev fallback: with no OS mounted (?noos) the power button runs a stand-in boot so the desk still demos.
  function fakePower() {
    const tok = ++fakeTok;
    const step = (ms, fn) => setTimeout(() => { if (tok === fakeTok) fn(); }, ms);
    if (osState === 'off' || osState === 'safe') {
      if (osState === 'safe') { bus.emit('os:state', 'off'); return; }
      state.pcOn = true; bus.emit('os:state', 'post');
      step(2600, () => bus.emit('os:state', 'splash'));
      step(5400, () => bus.emit('os:state', 'desktop'));
    } else {
      bus.emit('os:state', 'shuttingdown');
      step(1500, () => { state.pcOn = false; bus.emit('os:state', 'safe'); });
    }
  }

  function startCrackle() {
    if (fireState !== 'burning' || audio.hasLoop('desk-fire')) return;
    audio.loop('desk-fire', (ac, out) => {
      const len = Math.floor(ac.sampleRate * 3.1), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let env = 0;
      for (let i = 0; i < len; i++) {
        if (Math.random() < 0.00016) env = 0.45 + Math.random() * 0.55;
        env *= 0.9968;
        d[i] = (Math.random() * 2 - 1) * (env * env + 0.03);
      }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.5;
      src.connect(bp); bp.connect(out); src.start();
      return () => { try { src.stop(); } catch { /* already stopped */ } };
    }, 0.22);
  }
  bus.on('audio:unlocked', startCrackle);

  const api = {
    group: g, crtScreen,

    // --- fire ---------------------------------------------------------------------------------------------
    ignite() {
      if (fireState === 'burning') return;
      fireState = 'burning'; burnT = 0; hinted = false; paintFireLabel();
      flameRig.visible = true; embers.visible = true;
      for (const f of foam.splice(0)) { boxG.remove(f); }
      gsap.killTweensOf(fireU.i);
      gsap.fromTo(fireU.i, { value: 0.02 }, { value: 1, duration: 0.9, ease: 'back.out(2.6)' });
      gsap.fromTo(boxG.scale, { x: 1.18, y: 0.8, z: 1.18 }, { x: 1, y: 1, z: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.35)' });
      gsap.fromTo(boxG.position, { y: 0.05 }, { y: 0, duration: 0.5, ease: 'bounce.out' });
      audio.sfx('fwoosh'); startCrackle();
      for (let i = 0; i < 6; i++) puff(FB.x + (Math.random() - 0.5) * 0.2, DY + 0.25 + Math.random() * 0.2, FB.z + (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3, 1.4, 0.12, 0.42, 0x5a4f47, 0.5);
      ui.toast('This is fine.');
      bus.emit('desk:fire', true);
    },
    extinguish() {
      if (fireState !== 'burning') return;
      fireState = 'out'; paintFireLabel();
      gsap.killTweensOf(fireU.i);
      gsap.to(fireU.i, { value: 0, duration: 1.1, ease: 'power2.in', onComplete: () => { flameRig.visible = false; embers.visible = false; emberPos.fill(-50); embers.geometry.attributes.position.needsUpdate = true; } });
      audio.stopLoop('desk-fire', 0.8); audio.sfx('desk-sizzle');
      for (const mat of [cardM, cardInM]) gsap.to(mat.color, { r: 0.05, g: 0.04, b: 0.035, duration: 1.4, delay: 0.2 });
      gsap.to(labelM.color, { r: 0.13, g: 0.1, b: 0.085, duration: 1.4, delay: 0.2 });
      gsap.to(junkM.color, { r: 0.12, g: 0.1, b: 0.09, duration: 1.4, delay: 0.2 });
      for (let i = 0; i < 9; i++) puff(FB.x + (Math.random() - 0.5) * 0.24, DY + 0.2 + Math.random() * 0.25, FB.z + (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, 1.6 + Math.random(), 0.14, 0.5, 0xe9e4da, 0.6);
      // foam blobs settle on the box
      const fm = T.toon('#c6c2b8');
      for (const [x, y, z, r] of [[-0.07, BH + 0.01, 0.06, 0.036], [0.05, BH + 0.02, 0.03, 0.044], [0.0, BH + 0.035, -0.04, 0.04], [0.11, BH * 0.6, 0.1, 0.028], [-0.1, BH * 0.45, 0.1, 0.03], [0.09, BH + 0.0, -0.07, 0.03]]) {
        const b = T.sphere(r, fm, 12, 8); b.position.set(x, y, z); b.scale.setScalar(0.001); b.castShadow = false;
        boxG.add(b); foam.push(b);
        gsap.to(b.scale, { x: 1.15, y: 0.8, z: 1.15, duration: 0.5, delay: 0.25 + Math.random() * 0.5, ease: 'back.out(2.5)' });
      }
      gsap.delayedCall(1.3, () => ui.toast('Fire out. Root cause: someone turned the computer on.'));
      bus.emit('desk:fire', false);
    },
    pokeBox() {
      gsap.fromTo(boxG.rotation, { z: 0.12 }, { z: 0, duration: 0.8, ease: 'elastic.out(1.2, 0.3)' });
      if (fireState === 'burning') {
        audio.sfx('fwoosh');
        gsap.fromTo(fireU.i, { value: 1.16 }, { value: 1, duration: 0.6, ease: 'power2.out', overwrite: true });
        ui.toast('It is a feature.');
      } else if (fireState === 'out') { audio.sfx('thunk'); ui.toast('Ticket closed: could not reproduce.'); } else { audio.sfx('thunk'); ui.toast('PROD. Nobody has opened this box since 2009.'); }
    },
    useExtinguisher() {
      if (exBusy) return;
      exBusy = true;
      const burning = fireState === 'burning';
      const dx = FB.x - EX.x, dz = FB.z - EX.z, yaw = Math.atan2(-dx, -dz);
      audio.sfx('pop');
      const tl = gsap.timeline({ onComplete: () => { exBusy = false; } });
      tl.to(ex.scale, { y: 0.8, x: 1.12, z: 1.12, duration: 0.1 }, 0)
        .to(ex.scale, { y: 1.1, x: 0.94, z: 0.94, duration: 0.14 }, 0.1)
        .to(ex.scale, { y: 1, x: 1, z: 1, duration: 0.3, ease: 'elastic.out(1.2, 0.4)' }, 0.24)
        .to(ex.position, { y: 0.74, x: EX.x - 0.1, z: EX.z - 0.1, duration: 0.34, ease: 'power2.out' }, 0.1)
        .to(ex.rotation, { y: yaw, x: -0.55, duration: 0.34, ease: 'back.out(1.6)' }, 0.1)
        .add(() => { audio.sfx('spray'); api._spray = 0.95; }, 0.44)
        .add(() => { if (burning) api.extinguish(); else ui.toast(fireState === 'out' ? 'It is already out. This one is for morale.' : 'Nothing is on fire. Yet.'); }, 0.8)
        .to(ex.rotation, { x: -0.62, duration: 0.08, yoyo: true, repeat: 9 }, 0.46)
        .to(ex.rotation, { y: EX.rot, x: 0, duration: 0.4, ease: 'power2.inOut' }, 1.5)
        .to(ex.position, { y: 0, x: EX.x, z: EX.z, duration: 0.36, ease: 'power2.in' }, 1.54)
        .add(() => audio.sfx('thunk'), 1.9)
        .to(ex.scale, { y: 0.82, x: 1.1, z: 1.1, duration: 0.07 }, 1.9)
        .to(ex.scale, { y: 1, x: 1, z: 1, duration: 0.45, ease: 'elastic.out(1.3, 0.35)' }, 1.97);
    },
    _spray: 0,
    get burning() { return fireState === 'burning'; },
    get fireState() { return fireState; },

    // --- PC ---------------------------------------------------------------------------------------------------
    pressPower() {
      audio.sfx('switch');
      gsap.fromTo(pwrBtn.position, { z: 0.226 }, { z: 0.234, duration: 0.35, ease: 'elastic.out(1.4, 0.4)', overwrite: true });
      bus.emit('pc:power-button');
      if (!ctx.os) fakePower();
    },
    thumpTower() {
      audio.sfx('thunk'); audio.sfx('hdd');
      gsap.fromTo(tw.rotation, { z: 0.045 }, { z: 0, duration: 0.7, ease: 'elastic.out(1.3, 0.28)', overwrite: true });
      gsap.fromTo(tw.position, { y: 0.012 }, { y: 0, duration: 0.3, ease: 'bounce.out', overwrite: true });
      hddLit = true; ledT = 0.5; T.setGlow(leds.hdd, '#ff9a2a', 2.4);
      if (!api._thumped) { api._thumped = true; ui.toast('Percussive maintenance. It helped.'); }
    },
    toggleTray(open = !trayOpen) {
      if (open === trayOpen) return;
      trayOpen = open;
      if (trayTimer) { trayTimer.kill(); trayTimer = null; }
      audio.sfx('desk-tray');
      T.setGlow(leds.cd, '#d8d23a', 2.2);
      gsap.to(tray.position, { z: open ? 0.128 : 0, duration: 0.8, ease: open ? 'power2.out' : 'power2.inOut', overwrite: true, onComplete: () => { T.setGlow(leds.cd, '#4a4a2a', 1); if (!open) audio.sfx('latch'); } });
      if (open) trayTimer = gsap.delayedCall(4.5, () => { trayTimer = null; api.toggleTray(false); });
    },
    toggleFloppy(inn = !diskIn) {
      diskIn = inn;
      audio.sfx(inn ? 'latch' : 'pop');
      gsap.to(disk.position, { z: inn ? 0.004 : 0.036, duration: inn ? 0.16 : 0.4, ease: inn ? 'power2.in' : 'back.out(3)', overwrite: true });
      if (inn) { T.setGlow(leds.floppy, '#48e06a', 2.2); audio.sfx('hdd'); gsap.delayedCall(0.9, () => T.setGlow(leds.floppy, '#3a4a35', 1)); }
    },
    pressKeys(n = 6 + Math.floor(Math.random() * 5)) {
      let t = 0;
      for (let k = 0; k < n; k++) {
        const i = typeable[Math.floor(Math.random() * typeable.length)];
        gsap.delayedCall(t, () => { audio.sfx('key'); const s = presses.find((q) => q.i < 0); if (s) { s.i = i; s.t = 0; } });
        t += 0.055 + Math.random() * 0.07;
      }
      gsap.fromTo(kb.position, { y: DY - 0.002 }, { y: DY, duration: 0.3, delay: t, ease: 'back.out(3)' });
    },
    clickMouse() {
      const b = mouseBtns[mouseSide]; mouseSide = 1 - mouseSide;
      audio.sfx('click');
      gsap.fromTo(b.position, { y: b.userData.y0 - 0.0035 }, { y: b.userData.y0, duration: 0.25, ease: 'back.out(4)', overwrite: true });
      cableWig = 1; cableT = 0;
    },
    stepVolume() {
      if (audio.muted) audio.setMuted(false);
      const v = audio.volume >= 0.995 ? 0 : Math.min(1, Math.round((audio.volume + 0.2) * 5) / 5);
      audio.setVolume(v);
      audio.sfx('switch'); audio.sfx('desk-blip', v);
    },
    flutterNote(id) {
      const n = notes[id]; if (!n) return;
      audio.sfx('paper');
      gsap.killTweensOf(n.rotation);
      const r0 = n.userData.rot;
      gsap.timeline()
        .to(n.rotation, { x: -1.05, z: r0 + 0.22, duration: 0.13, ease: 'power2.out' })
        .to(n.rotation, { x: -0.55, z: r0 - 0.2, duration: 0.12 })
        .to(n.rotation, { x: -0.85, z: r0 + 0.12, duration: 0.11 })
        .to(n.rotation, { x: 0, z: r0, duration: 0.6, ease: 'elastic.out(1, 0.38)' })
        .add(() => audio.sfx('tick'), 0.5);
    },
    toggleDrawer(id, open) {
      const d = drawers.find((q) => q.id === id); if (!d) return;
      d.open = open ?? !d.open;
      audio.sfx(d.open ? 'whoosh' : 'thunk');
      gsap.to(d.group.position, { z: -2.50 + (d.open ? d.out : 0), duration: d.open ? 0.5 : 0.3, ease: d.open ? 'back.out(1.4)' : 'power2.in', overwrite: true });
    },

    // --- gnome --------------------------------------------------------------------------------------------------
    gnomeWave() {
      if (gnWaving) return;
      gnWaving = true;
      audio.sfx('desk-hello');
      gsap.timeline({ onComplete: () => { gnWaving = false; } })
        .to(gnBody.scale, { y: 0.86, x: 1.1, z: 1.1, duration: 0.1 }, 0)
        .to(gnBody.scale, { y: 1.1, x: 0.95, z: 0.95, duration: 0.14 }, 0.1)
        .to(gnBody.position, { y: 0.03, duration: 0.14, ease: 'power2.out' }, 0.1)
        .to(gnBody.position, { y: 0, duration: 0.3, ease: 'bounce.out' }, 0.24)
        .to(gnBody.scale, { y: 1, x: 1, z: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.35)' }, 0.24)
        .to(gnArm.rotation, { z: -0.2, duration: 0.16, ease: 'back.out(2)' }, 0.06)
        .to(gnArm.rotation, { z: -0.95, duration: 0.15, ease: 'sine.inOut', yoyo: true, repeat: 5 }, 0.22)
        .to(gnArm.rotation, { z: GN_REST, duration: 0.5, ease: 'elastic.out(1, 0.4)' }, 1.12);
    },
    gnomeClick() {
      api.gnomeWave();
      gnClicks++;
      if (!GNOME_LINES.length) { ui.toast('The gnome says hi.'); return; }
      const [id, text] = GNOME_LINES[gnLine % GNOME_LINES.length];
      gnLine++;
      ui.toast(text, { ms: 4200 });
      if (gnClicks % 3 === 0) gsap.delayedCall(1.1, () => ui.showProject(id));
    },

    // --- stapler --------------------------------------------------------------------------------------------------
    staple() {
      gsap.killTweensOf(stArm.rotation);
      if (refilling || loose.length < 2) { // dry fire
        audio.sfx('click');
        gsap.timeline().to(stArm.rotation, { x: 0.02, duration: 0.06 }).to(stArm.rotation, { x: 0.17, duration: 0.4, ease: 'elastic.out(1.2, 0.3)' });
        return;
      }
      const a = loose.pop(), b = loose.pop();
      const pair = T.group('packet');
      pair.userData.project = a.userData.project;
      pair.position.set(a.position.x, b.position.y, a.position.z);
      pair.rotation.y = a.rotation.z;
      papers.remove(a, b);
      a.position.set(0, 0.002, 0); a.rotation.z = 0;
      b.position.set(0.004, 0, 0.004); b.rotation.z = 0.055;
      const stp = T.at(box(0.014, 0.0016, 0.0032, m.steel), SHW / 2 - 0.017, 0.0032, -SHH / 2 + 0.017, 0, 0.78, 0);
      stp.visible = false; stp.castShadow = false;
      pair.add(b, a, stp);
      donePile.add(pair);
      const cornerX = SHW / 2 - 0.017, cornerZ = -SHH / 2 + 0.017;
      const sx = MOUTH.x - cornerX, sz = MOUTH.z - cornerZ;
      const n = stapled + 1;
      const pileY = DY + 0.003 + Math.min(done.length, 9) * 0.0042;
      const jr = (rnd() - 0.5) * 0.5, jx = (rnd() - 0.5) * 0.02, jz = (rnd() - 0.5) * 0.02;
      audio.sfx('paper');
      gsap.timeline()
        .to(pair.position, { x: sx, z: sz, duration: 0.24, ease: 'power2.out' }, 0)
        .to(pair.position, { y: DY + 0.05, duration: 0.12, ease: 'power2.out' }, 0)
        .to(pair.position, { y: DY + 0.0125, duration: 0.12, ease: 'power2.in' }, 0.12)
        .to(pair.rotation, { y: 0, duration: 0.24 }, 0)
        .to(stArm.rotation, { x: 0.012, duration: 0.055, ease: 'power3.in' }, 0.22)
        .add(() => {
          audio.sfx('staple'); stp.visible = true;
          gsap.fromTo(stapler.scale, { y: 0.9 }, { y: 1, duration: 0.3, ease: 'back.out(3)' });
        }, 0.275)
        .to(stArm.rotation, { x: 0.17, duration: 0.5, ease: 'elastic.out(1.3, 0.3)' }, 0.33)
        .to(pair.position, { x: DP.x + jx, z: DP.z + jz, duration: 0.36, ease: 'power2.inOut' }, 0.38)
        .to(pair.position, { y: pileY + 0.03, duration: 0.18, ease: 'power2.out' }, 0.38)
        .to(pair.position, { y: pileY, duration: 0.18, ease: 'bounce.out' }, 0.56)
        .to(pair.rotation, { y: jr, duration: 0.36 }, 0.38)
        .add(() => { audio.sfx('paper'); }, 0.72);
      done.push({ group: pair, project: a.userData.project, sheets: [a, b] });
      if (done.length > 10) { // the oldest packet gets filed (in the bin)
        const old = done.shift();
        gsap.to(old.group.position, { x: '-=0.4', y: '-=0.3', duration: 0.45, ease: 'power2.in', onComplete: () => { donePile.remove(old.group); old.sheets.forEach(disposeSheet); } });
        done.forEach((d, i) => gsap.to(d.group.position, { y: DY + 0.003 + i * 0.0042, duration: 0.3, delay: 0.75 }));
      }
      stapled = n;
      if (MILESTONES[n]) gsap.delayedCall(0.5, () => { ui.toast(MILESTONES[n], { ms: 3600 }); audio.sfx('ding'); });
      if (loose.length < 2) gsap.delayedCall(0.8, () => { for (const s of loose.splice(0)) { papers.remove(s); disposeSheet(s); } refill(true); });
    },
    rifflePapers() {
      audio.sfx('paper');
      loose.forEach((s, i) => {
        gsap.fromTo(s.position, { y: looseY(i) + 0.012 + i * 0.006 }, { y: looseY(i), duration: 0.45, delay: i * 0.03, ease: 'bounce.out', overwrite: true });
      });
      if (!api._riffled) { api._riffled = true; ui.toast('Loose works. The stapler is right there.'); }
    },
    get stapled() { return stapled; },

    // --- furniture --------------------------------------------------------------------------------------------------
    spinChair(dir = 0) {
      const d = dir || (Math.random() < 0.5 ? -1 : 1);
      chairW += d * (7 + Math.random() * 3);
      chairW = clamp(chairW, -22, 22);
      chairSettled = false;
      audio.sfx('desk-squeak');
      gsap.fromTo(chairSpin.scale, { y: 0.955 }, { y: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.35)', overwrite: true });
    },
    setLamp(on) {
      lampOn = !!on;
      audio.sfx('switch');
      T.setGlow(bulbMat, lampOn ? '#fff1c9' : '#6b6558', lampOn ? 2.4 : 1);
      T.setGlow(shadeIn, lampOn ? '#ffe6b0' : '#3d5a4c', lampOn ? 1.25 : 1);
      gsap.to(lampLight, { intensity: lampOn ? LAMP_I : 0, duration: 0.18, overwrite: true });
      gsap.fromTo(lamp.rotation, { z: 0.05 }, { z: 0, duration: 0.6, ease: 'elastic.out(1.2, 0.3)', overwrite: true });
    },
    get lampOn() { return lampOn; },
    sip() {
      audio.sfx('desk-sip');
      gsap.killTweensOf(mug.position); gsap.killTweensOf(mug.rotation);
      gsap.timeline()
        .to(mug.position, { y: DY + 0.14, duration: 0.25, ease: 'power2.out' })
        .to(mug.rotation, { z: -0.7, duration: 0.2, ease: 'power2.inOut' }, 0.12)
        .to(mug.rotation, { z: 0, duration: 0.2, ease: 'power2.inOut' }, 0.48)
        .to(mug.position, { y: DY, duration: 0.22, ease: 'power2.in' }, 0.55)
        .to(mug.scale, { y: 0.92, duration: 0.05 }, 0.77)
        .to(mug.scale, { y: 1, duration: 0.3, ease: 'elastic.out(1.2, 0.4)' }, 0.82);
      puff(mug.position.x, DY + 0.16, mug.position.z, 0, 0.12, 0, 1.4, 0.03, 0.09, 0xffffff, 0.35);
      if (sips % 3 === 0) ui.toast(SIP_LINES[(sips / 3) % SIP_LINES.length]);
      sips++;
    },
    rattlePens() {
      audio.sfx('desk-rattle');
      pens.forEach((p, i) => {
        gsap.fromTo(p.rotation, { x: p.userData.rx + (Math.random() - 0.5) * 0.5, z: p.userData.rz + (Math.random() - 0.5) * 0.5 }, { x: p.userData.rx, z: p.userData.rz, duration: 0.7 + i * 0.05, ease: 'elastic.out(1.4, 0.22)', overwrite: true });
        gsap.fromTo(p.position, { y: 0.03 }, { y: 0.008, duration: 0.35, ease: 'bounce.out', overwrite: true });
      });
      gsap.fromTo(penCup.rotation, { z: 0.09 }, { z: 0, duration: 0.6, ease: 'elastic.out(1.2, 0.3)', overwrite: true });
    },
  };

  // =========================================================================================================
  // per-frame
  // =========================================================================================================
  const cam = engine.camera;
  const kbCentre = new THREE.Vector3(L.KEYBOARD.x, DY, L.KEYBOARD.z);
  let kbInked = true;
  const cablePos = cable.geometry.attributes.position;
  const CABLE_RINGS = 52, RAD = cable.geometry.userData.radial;
  engine.onUpdate((dt, t) => {
    // power LEDs follow shared state
    const on = !!state.pcOn;
    if (on !== lastOn) { lastOn = on; paintPower(on); }

    // animated screens + drive chatter while booting
    osT += dt;
    if (ctx.os) { if (domDirty && !domShown && t - domT > (booting ? 0.1 : 0.3)) drawScreen(); }
    if (booting) {
      if (!ctx.os) { scrAcc += dt; if (scrAcc > 0.12) { scrAcc = 0; drawScreen(); } }
      hddT -= dt; if (hddT <= 0) { audio.sfx('hdd'); hddT = 0.3 + Math.random() * 0.55; }
      ledT -= dt;
      if (ledT <= 0) { hddLit = Math.random() < 0.62; ledT = 0.03 + Math.random() * 0.1; T.setGlow(leds.hdd, hddLit ? '#ff9a2a' : '#4a3a2a', hddLit ? 2.6 : 1); }
    } else if (hddLit) {
      ledT -= dt; if (ledT <= 0) { hddLit = false; T.setGlow(leds.hdd, '#4a3a2a', 1); }
    } else if (on && Math.random() < dt * 0.35) { hddLit = true; ledT = 0.06 + Math.random() * 0.12; T.setGlow(leds.hdd, '#ff9a2a', 2.6); }

    // keycaps
    for (let k = 0; k < presses.length; k++) {
      const pr = presses[k]; if (pr.i < 0) continue;
      pr.t += dt;
      const u = pr.t / 0.14, o = pr.i * 6;
      const dip = u >= 1 ? 0 : Math.sin(Math.min(1, u) * Math.PI) * 0.0042;
      dummy.position.set(keyBase[o], keyBase[o + 1] - dip, keyBase[o + 2]); dummy.rotation.set(0, 0, 0); dummy.scale.set(keyBase[o + 3], keyBase[o + 4], keyBase[o + 5]); dummy.updateMatrix();
      keyMesh.setMatrixAt(pr.i, dummy.matrix); keyMesh.instanceMatrix.needsUpdate = true;
      if (u >= 1) pr.i = -1;
    }

    // keycaps get their own ink lines only up close; from across the room 100 outlined keys turn to soot
    const kbNear = cam.position.distanceToSquared(kbCentre) < 1.45 * 1.45;
    if (kbNear !== kbInked) { kbInked = kbNear; keyMesh.layers.set(kbNear ? 0 : T.LAYER_FX); }

    // mouse wiggle + cable whip
    if (cableWig > 0) {
      cableT += dt; cableWig = Math.max(0, 1 - cableT / 0.9);
      const env = cableWig * cableWig, mx = Math.sin(cableT * 30) * 0.011 * env;
      mouse.position.x = L.MOUSE.x + mx; mouse.rotation.y = -0.12 + Math.sin(cableT * 30 + 0.8) * 0.2 * env;
      const arr = cablePos.array;
      for (let i = 0; i < CABLE_RINGS; i++) {
        const s = i / CABLE_RINGS, fall = (1 - s) * (1 - s);
        const d = mx * fall * fall + Math.sin(s * 26 - cableT * 24) * 0.012 * env * Math.sin(s * Math.PI);
        for (let j = 0; j < RAD; j++) { const o = (i * RAD + j) * 3; arr[o] = cableBase[o] + d; }
      }
      cablePos.needsUpdate = true;
      if (cableWig === 0) { mouse.position.x = L.MOUSE.x; mouse.rotation.y = -0.12; }
    }

    // gnome idle
    gnBody.rotation.z = Math.sin(t * 1.3) * 0.04;
    gnBody.rotation.x = Math.sin(t * 0.9 + 1) * 0.02;
    if (!gnWaving) { gnBody.scale.y = 1 + Math.sin(t * 2.2) * 0.012; gnArm.rotation.z = GN_REST + Math.sin(t * 2.6) * 0.07; }

    // chair coasts to a stop
    if (chairW !== 0) {
      chairSpin.rotation.y += chairW * dt;
      chairW *= Math.exp(-dt * 0.95);
      if (Math.abs(chairW) < 0.25) {
        const w = chairW; chairW = 0;
        if (!chairSettled) { chairSettled = true; audio.sfx('creak'); gsap.to(chairSpin.rotation, { y: chairSpin.rotation.y + w * 0.5, duration: 1.1, ease: 'elastic.out(1, 0.35)' }); }
      }
    }

    // fire
    if (fireState === 'burning' || fireU.i.value > 0.001) {
      shapeFlames(t, fireU.i.value);
      flameRig.rotation.y = Math.atan2(cam.position.x - FB.x, cam.position.z - FB.z);
      const fl = 0.78 + Math.sin(t * 17) * 0.13 + Math.sin(t * 29 + 1.3) * 0.09 + Math.sin(t * 7.3) * 0.06;
      fireLight.intensity = 0.7 * fl * Math.min(1, fireU.i.value);
      halo.material.opacity = 0.3 * Math.min(1, fireU.i.value) * (0.85 + 0.15 * fl);
    } else if (fireLight.intensity !== 0) fireLight.intensity = 0;
    if (fireState === 'burning') {
      burnT += dt;
      for (let i = 0; i < EMBERS; i++) {
        const o = i * 3;
        emberLife[i] -= dt;
        if (emberLife[i] <= 0) {
          emberLife[i] = 0.7 + Math.random() * 1.5;
          emberPos[o] = FB.x + (Math.random() - 0.5) * 0.22; emberPos[o + 1] = DY + 0.2 + Math.random() * 0.4; emberPos[o + 2] = FB.z + (Math.random() - 0.5) * 0.16;
          emberVel[o] = (Math.random() - 0.62) * 0.36; emberVel[o + 1] = 0.45 + Math.random() * 0.7; emberVel[o + 2] = (Math.random() - 0.5) * 0.3;
        }
        emberVel[o] += Math.sin(t * 5 + i) * dt * 0.6;
        emberPos[o] = Math.max(2.34, emberPos[o] + emberVel[o] * dt); emberPos[o + 1] += emberVel[o + 1] * dt; emberPos[o + 2] += emberVel[o + 2] * dt;
      }
      embers.geometry.attributes.position.needsUpdate = true;
      smokeT -= dt;
      if (smokeT <= 0) {
        smokeT = 0.22;
        puff(FB.x - 0.06 + (Math.random() - 0.5) * 0.34, DY + 0.62 + Math.random() * 0.3, FB.z - 0.1 + (Math.random() - 0.5) * 0.1, -0.02 + Math.random() * 0.1, 0.16 + Math.random() * 0.14, (Math.random() - 0.5) * 0.06, 2.6 + Math.random() * 1.2, 0.16, 0.62, 0x5b4e46, 0.5, 0, 0.25);
      }
      if (!hinted && burnT > 9 && (state.station === 'desk' || state.station === 'computer') && !ui.modalOpen) { hinted = true; ui.toast('There is an extinguisher at the east end of the desk. No rush.', { ms: 4200 }); }
    } else if (fireState === 'out') {
      smokeT -= dt;
      if (smokeT <= 0) { smokeT = 0.55; puff(FB.x + (Math.random() - 0.5) * 0.06, DY + 0.2, FB.z + (Math.random() - 0.5) * 0.05, 0.03 + Math.random() * 0.04, 0.16 + Math.random() * 0.08, 0, 2.6, 0.035, 0.2, 0xb8b0a6, 0.3); }
    }
    // extinguisher spray
    if (api._spray > 0) {
      api._spray -= dt;
      nozzle.getWorldPosition(tmpV);
      for (let k = 0; k < 2; k++) {
        const dx = FB.x - tmpV.x, dy = DY + 0.3 - tmpV.y, dz = FB.z - tmpV.z, sp1 = 1.25 + Math.random() * 0.5;
        puff(tmpV.x, tmpV.y, tmpV.z, dx * sp1 + (Math.random() - 0.5) * 0.25, dy * sp1 + 0.55 + (Math.random() - 0.5) * 0.25, dz * sp1 + (Math.random() - 0.5) * 0.25, 0.75 + Math.random() * 0.3, 0.05, 0.3, 0xffffff, 0.85, 1.1, 0.3);
      }
    }
    // puffs
    for (let i = 0; i < PUFFS; i++) {
      const p = puffs[i]; if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const u = 1 - p.life / p.max, k = Math.exp(-dt * p.drag);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt;
      const pos = p.s.position; pos.x += p.vx * dt; pos.y += p.vy * dt; pos.z += p.vz * dt;
      p.s.scale.setScalar(p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u)));
      p.s.material.opacity = p.op * Math.min(1, u * 8) * (1 - u) * (1 - u * 0.3);
    }
  });

  // draw-call diet (core/bake.js). The burning box recolours its own materials, so it is left as built.
  fire.userData.keep = true;
  bake(g, { interact, vc: true });
  return api;
}
