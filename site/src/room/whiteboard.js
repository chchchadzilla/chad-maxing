// Rolling, flippable whiteboard (storyboard panel 3) — the "whiteboard stage": every work on one wall.
//   Side A  everything shipped outside the day job, as clusters of sticky notes under marker headings.
//   Side B  the day job: the Fortuity systems laid out as a flow of how the firm runs.
// Hover a sticky to lift it into a card, click it for the dossier, grab a marker and draw, erase, flip.
//
// API (ctx.room.whiteboard):
//   group                     the THREE.Group
//   flip()                    flip to the other side (physically, about the pivots)
//   showSide('A' | 'B')       flip only if needed
//   setTool(name)             'black' | 'red' | 'blue' | 'green' | 'eraser' | null (put it back)
//   clear()                   sweep-wipe every stroke on the visible side (never the map)
//   nudge()                   give the stand a shove
//   filter(label | null)      dim every sticky that is not 'live' | 'open source' | 'internal' | 'prototype'
//   state                     { side, tool, flipping, wiping, hover, reveal, filter, strokes }
//   test                      hooks for the headless harness (same code paths as the pointer); only under webdriver
//
// Input, on purpose:
//   mouse   hover lifts a sticky into a card, click opens its dossier, drag draws (the last marker jumps to hand)
//   finger  tap opens the dossier (no hover cards on touch). A bare finger never draws: up/down is the page
//           scroll, sideways looks along the board. Tap a marker first and the finger draws instead.
//
// Core workarounds (reported to the lead): the pointer parallax in core/scroll.js has no "hold still" switch, so
// while the visitor is at this station the module scales scroll.rig.px / .py toward the centre itself.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBoard, TOOLS, W as CW, H as CH } from '../wb/board.js';
import { LEGEND } from '../wb/map.js';

export async function build(ctx) {
  const { THREE, T, L, engine, interact, scroll, audio, bus, state, ui, gsap } = ctx;
  const WB = L.WHITEBOARD, BW = WB.w, BH = WB.h, CY = WB.cy;
  const FACE_Z = 0.0115, TRAY_Y = CY - 0.725, UPX = BW / 2 + 0.1, WHEEL_R = 0.046, FOOT_Y = 0.123;
  const PAL = T.PAL;

  const g = T.group('whiteboard');
  g.position.set(WB.x, 0, WB.z);
  g.rotation.y = WB.rotY;

  // One toon material paints every solid part: the colour lives in the vertices, so the parts of each assembly that
  // move together (frame, stand, tray, a caster, a marker…) bake down to one mesh = one draw call per pass.
  const paint = T.toon('#ffffff', { vertexColors: true });
  const paint2 = T.toon('#ffffff', { vertexColors: true, side: THREE.DoubleSide });
  const tint = (hex) => ({ color: new THREE.Color(hex) });   // colour carrier for parts that only exist to be baked
  function bake(name, parts, mat = paint) {
    const geos = [];
    for (const m of parts) {
      m.updateMatrix();
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      if (geo !== m.geometry) m.geometry.dispose();
      geo.applyMatrix4(m.matrix);
      const n = geo.attributes.position.count, col = new Float32Array(n * 3), c = m.material.color;
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geos.push(geo);
    }
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
    for (const geo of geos) geo.dispose();
    mesh.name = name;
    return mesh;
  }
  const alu = tint('#c9ced4'), aluDark = tint('#959ba3'), plastic = tint('#3f434c'), rubber = tint('#2b2a2c');
  const steel = tint('#e3e6ea');

  // ---------------------------------------------------------------------------------------------------------
  // The writing surface
  // ---------------------------------------------------------------------------------------------------------
  const board = createBoard({ projects: ctx.PROJECTS, categories: ctx.CATEGORIES });
  const aniso = engine.renderer?.capabilities.getMaxAnisotropy?.() || 8;
  const tex = {}, faceMat = {};
  for (const k of ['A', 'B']) {
    const t = new THREE.CanvasTexture(board.canvas[k]);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    tex[k] = t;
    faceMat[k] = T.flat('#ffffff', { map: t });
  }
  board.onDirty = (k) => { tex[k].needsUpdate = true; };

  const panel = T.group('wb-panel');
  panel.position.set(0, CY, 0);
  const faceA = T.at(T.plane(BW, BH, faceMat.A), 0, 0, FACE_Z);
  const faceB = T.at(T.plane(BW, BH, faceMat.B), 0, 0, -FACE_Z, Math.PI, 0, 0);
  faceA.name = 'wb-face-a'; faceB.name = 'wb-face-b';
  // backing sheet + aluminium frame: four extrusions, plastic corner caps, a pivot block and pin on each side
  const RT = 0.038, RD = 0.032, fx = BW / 2 + 0.012, fy = BH / 2 + 0.012;
  const frameParts = [T.box(BW + 0.01, BH + 0.01, 0.018, tint('#e9e5da'))];
  for (const s of [-1, 1]) {
    frameParts.push(T.at(T.box(BW + 0.05, RT, RD, alu, 0.009), 0, s * fy, 0));
    frameParts.push(T.at(T.box(RT, BH + 0.05, RD, alu, 0.009), s * fx, 0, 0));
    frameParts.push(T.at(T.box(BW - 0.06, 0.008, RD + 0.006, aluDark, 0.003, 1), 0, s * (fy - 0.006), 0));   // inner bead
    for (const v of [-1, 1]) frameParts.push(T.at(T.box(0.066, 0.066, RD + 0.008, plastic, 0.014), s * (fx + 0.003), v * (fy + 0.003), 0));
    frameParts.push(T.at(T.box(0.03, 0.12, RD + 0.012, aluDark, 0.008, 2), s * (fx + 0.018), 0, 0));
    frameParts.push(T.at(T.cyl(0.012, 0.012, 0.085, steel, 12), s * (fx + 0.06), 0, 0, 0, 0, Math.PI / 2));
  }
  const frame = bake('wb-frame', frameParts);
  panel.add(frame, faceA, faceB);
  g.add(panel);

  // ---------------------------------------------------------------------------------------------------------
  // The stand: uprights, pivot knobs, feet, casters, cross rails
  // ---------------------------------------------------------------------------------------------------------
  const stand = T.group('wb-stand');
  const knobs = [], wheels = [], swivels = [], standParts = [];
  for (const s of [-1, 1]) {
    standParts.push(T.at(T.box(0.052, 1.42, 0.038, alu, 0.011), s * UPX, 0.8, 0));
    standParts.push(T.at(T.box(0.06, 0.024, 0.046, plastic, 0.009, 2), s * UPX, 1.515, 0));
    // foot + end caps
    standParts.push(T.at(T.box(0.062, 0.05, 0.64, alu, 0.015), s * UPX, FOOT_Y, 0));
    for (const v of [-1, 1]) standParts.push(T.at(T.box(0.07, 0.058, 0.034, plastic, 0.012), s * UPX, FOOT_Y, v * 0.32));
    standParts.push(T.at(T.box(0.07, 0.09, 0.06, aluDark, 0.012), s * UPX, FOOT_Y + 0.04, 0));          // gusset where the upright meets the foot
    standParts.push(T.at(T.box(0.016, 0.07, 0.07, aluDark, 0.006, 2), s * (UPX + 0.027), CY, 0));       // washer plate behind the knob
    // casters: swivel plate, fork, a fat rubber wheel, a red brake tab on the front pair
    for (const v of [-1, 1]) {
      const sw = T.group('caster');
      sw.position.set(s * UPX, FOOT_Y - 0.025, v * 0.262);
      sw.rotation.y = (s * 0.5 + v * 0.9) + (v > 0 ? 0.3 : -0.2);
      const fork = [
        T.at(T.cyl(0.027, 0.027, 0.012, aluDark, 14), 0, -0.004, 0),
        T.at(T.box(0.009, 0.062, 0.036, aluDark, 0.003, 1), 0.0225, -0.036, 0.012), T.at(T.box(0.009, 0.062, 0.036, aluDark, 0.003, 1), -0.0225, -0.036, 0.012),
      ];
      if (v > 0) fork.push(T.at(T.box(0.034, 0.009, 0.03, tint(PAL.red), 0.003, 1), 0, -0.014, 0.058, 0.5, 0, 0)); // brake tab
      const tyre = T.cyl(WHEEL_R, WHEEL_R, 0.03, rubber, 20); tyre.rotation.z = Math.PI / 2;
      const hub = T.cyl(0.02, 0.02, 0.034, steel, 12); hub.rotation.z = Math.PI / 2;
      const wheel = bake('wheel', [tyre, hub, T.box(0.036, 0.008, 0.06, steel)]);
      wheel.position.set(0, -(FOOT_Y - 0.025 - WHEEL_R), 0.018);
      sw.add(bake('fork', fork), wheel);
      stand.add(sw); wheels.push(wheel); swivels.push(sw);
    }
    // pivot knob (clickable): a chunky star knob on the outside of each upright
    const hubK = T.cyl(0.04, 0.046, 0.034, plastic, 20); hubK.rotation.z = -s * Math.PI / 2;
    const knobParts = [hubK];
    for (let i = 0; i < 6; i++) {
      const lobe = T.cyl(0.0155, 0.0175, 0.034, plastic, 10); lobe.rotation.z = -s * Math.PI / 2;
      lobe.position.set(0, Math.cos(i * Math.PI / 3) * 0.043, Math.sin(i * Math.PI / 3) * 0.043);
      knobParts.push(lobe);
    }
    knobParts.push(T.at(T.cyl(0.017, 0.017, 0.01, tint(PAL.brass), 14), s * 0.02, 0, 0, 0, 0, Math.PI / 2), T.at(T.box(0.006, 0.03, 0.005, tint(PAL.woodDark)), s * 0.026, 0, 0));
    const knob = bake(s < 0 ? 'wb-knob-left' : 'wb-knob-right', knobParts);
    knob.position.set(s * (UPX + 0.05), CY, 0);
    stand.add(knob); knobs.push(knob);
  }
  standParts.push(T.at(T.box(UPX * 2 - 0.04, 0.036, 0.028, alu, 0.009, 2), 0, 0.27, 0));               // low cross rail
  const standFrame = bake('wb-stand-frame', standParts);
  stand.add(standFrame);
  // marker tray: shelf, lips, end caps, the bar it hangs from
  const trayParts = [
    T.at(T.box(UPX * 2 - 0.05, 0.03, 0.026, alu, 0.008, 2), 0, -0.036, 0),
    T.at(T.box(UPX * 2 - 0.1, 0.012, 0.112, alu, 0.004, 2), 0, -0.006, 0.056),
    T.at(T.box(UPX * 2 - 0.1, 0.024, 0.009, alu, 0.003, 2), 0, 0.004, 0.11),
    T.at(T.box(UPX * 2 - 0.1, 0.018, 0.008, aluDark, 0.003, 1), 0, 0.002, 0.003),
  ];
  for (const s of [-1, 1]) {
    trayParts.push(T.at(T.box(0.016, 0.034, 0.124, plastic, 0.006, 2), s * (UPX - 0.047), 0.002, 0.056));
    trayParts.push(T.at(T.box(0.022, 0.05, 0.085, aluDark, 0.006, 2), s * (UPX - 0.075), -0.036, 0.04, 0.5, 0, 0));
  }
  const tray = bake('wb-tray', trayParts);
  tray.position.set(0, TRAY_Y, 0);
  stand.add(tray);
  g.add(stand);

  // the cloth: folded on the tray, one corner hanging over the lip
  const cloth = T.group('wb-cloth');
  cloth.add(bake('pile', [
    T.at(T.box(0.15, 0.012, 0.085, tint('#f0c64e'), 0.005, 2), 0, 0.007, 0),
    T.at(T.box(0.13, 0.01, 0.07, tint('#d9a92f'), 0.004, 2), 0.006, 0.017, -0.004, 0, 0.12, 0),
  ]));
  let flap;
  {
    const FW = 0.118, FH = 0.092;
    const geo = new THREE.PlaneGeometry(FW, FH, 12, 6), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), d = 0.5 - pos.getY(i) / FH;                       // d: 0 at the tray lip, 1 at the hem
      pos.setXYZ(i, x * (1 - d * 0.1) + d * 0.006, pos.getY(i) - FH / 2, Math.sin(x * 62 + 0.8) * 0.0075 * d + d * d * 0.008 + 0.004);
    }
    geo.computeVertexNormals();
    const drape = new THREE.Mesh(geo, tint('#f0c64e'));
    drape.rotation.set(0.1, 0, 0.04);
    flap = bake('flap', [drape, T.at(T.box(0.016, 0.024, 0.002, tint('#fbf6e6')), 0.036, -FH + 0.016, 0.019, 0.1, 0, 0.1)], paint2); // + care tag
  }
  flap.position.set(0.015, 0.008, 0.046);
  cloth.add(flap);
  cloth.position.set(0.78, TRAY_Y, 0.058);
  cloth.rotation.y = -0.1;
  g.add(cloth);

  // a tiny note stuck on the right upright, pointing at the knob
  const flipNote = T.at(T.plane(0.085, 0.085, T.flat('#ffffff', {
    map: T.cardTex({ w: 256, h: 256, bg: PAL.sticky, key: 'wb:flipnote', size: 78, lines: ['flip', 'me'], draw: (c, w, h) => {
      c.strokeStyle = PAL.red; c.lineWidth = 12; c.lineCap = 'round';
      c.beginPath(); c.moveTo(w * 0.3, h * 0.12); c.quadraticCurveTo(w * 0.62, h * 0.02, w * 0.84, h * 0.2); c.stroke();
      c.beginPath(); c.moveTo(w * 0.84, h * 0.2); c.lineTo(w * 0.66, h * 0.2); c.moveTo(w * 0.84, h * 0.2); c.lineTo(w * 0.86, h * 0.04); c.stroke();
      c.fillStyle = 'rgba(120,80,20,0.14)'; c.fillRect(0, 0, w, 30);
    } }),
  })), UPX + 0.004, CY - 0.17, 0.0205, 0, 0, -0.09);
  flipNote.name = 'wb-flipnote';
  g.add(flipNote);

  // ---------------------------------------------------------------------------------------------------------
  // Markers + eraser
  // ---------------------------------------------------------------------------------------------------------
  const tools = {};
  const R = 0.0135;
  const along = (m, x) => { m.rotation.z = -Math.PI / 2; m.position.x = x; return m; }; // lay a cylinder along +x
  // Every tool has a slot on the tray: an unseen box (never drawn, only ray-cast) that takes the click. A marker is
  // a dozen pixels thick from the station and its slot is empty while it is in hand, so the slot is the real target.
  const slotMat = new THREE.MeshBasicMaterial({ visible: false });
  const slotGeo = new THREE.BoxGeometry(0.19, 0.075, 0.1);
  Object.entries(TOOLS).forEach(([name, color], i) => {
    const obj = T.group(`wb-marker-${name}`);
    const col = tint(color), white = tint('#f6f3ea');
    const body = bake('body', [
      along(T.cyl(0.0045, 0.0028, 0.014, col, 8), 0.007),                    // nib
      along(T.cyl(R * 0.86, 0.0055, 0.024, tint('#d8d5cc'), 12), 0.026),     // shoulder
      along(T.cyl(R, R, 0.112, white, 14), 0.094),                           // barrel
      along(T.cyl(R * 1.05, R * 1.05, 0.05, col, 14), 0.098),                // label band
      along(T.cyl(R * 0.8, R * 0.98, 0.014, col, 14), 0.157),                // end plug
    ]);
    obj.add(body);
    const cap = bake('cap', [
      along(T.cyl(R * 1.12, R * 1.02, 0.05, col, 14), 0.019),
      T.at(T.box(0.036, 0.005, 0.006, col, 0.002, 1), 0.024, R * 1.15, 0),   // pocket clip
    ]);
    const x = -0.62 + i * 0.205, z = 0.05 + (i % 2) * 0.012, ry = [0.07, -0.05, 0.04, -0.08][i];
    const rest = { x: x - 0.08, y: TRAY_Y + R, z, rx: 0, ry, rz: 0 };
    const lift = { x: x - 0.06, y: TRAY_Y + 0.068, z: 0.135, rx: 0.2, ry: -0.25, rz: 0.52 };
    obj.position.set(rest.x, rest.y, rest.z); obj.rotation.set(0, ry, 0);
    cap.position.copy(obj.position); cap.rotation.copy(obj.rotation);
    const slot = T.at(new THREE.Mesh(slotGeo, slotMat), rest.x + 0.082, TRAY_Y + 0.031, 0.056);
    slot.name = `wb-slot-${name}`;
    g.add(obj, cap, slot);
    tools[name] = { name, color, obj, body, cap, slot, rest, lift, mode: 'rest', seed: i * 1.7 };
  });
  {
    const obj = T.group('wb-eraser');
    const body = bake('body', [
      T.at(T.box(0.128, 0.013, 0.052, tint('#3a3d46'), 0.004, 2), 0, 0.0065, 0),
      T.at(T.box(0.134, 0.03, 0.058, tint('#3f6fb8'), 0.011), 0, 0.027, 0),
      T.at(T.box(0.09, 0.005, 0.03, tint('#f6f3ea'), 0.002, 1), 0, 0.0425, 0),
      T.at(T.box(0.136, 0.006, 0.06, tint('#2d528c'), 0.002, 1), 0, 0.016, 0),
    ]);
    obj.add(body);
    const rest = { x: 0.36, y: TRAY_Y, z: 0.056, rx: 0, ry: -0.12, rz: 0 };
    const lift = { x: 0.36, y: TRAY_Y + 0.085, z: 0.135, rx: 0.8, ry: -0.2, rz: 0.12 };
    obj.position.set(rest.x, rest.y, rest.z); obj.rotation.set(0, rest.ry, 0);
    // tall enough to sit behind the eraser while it floats over the tray, so the second click of a double-click lands
    const slot = T.at(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.1), slotMat), 0.36, TRAY_Y + 0.059, 0.056);
    slot.name = 'wb-eraser-pad';
    g.add(obj, slot);
    tools.eraser = { name: 'eraser', obj, body, cap: null, slot, rest, lift, mode: 'rest', seed: 9 };
  }
  const qDraw = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0.52, -0.5, 0.69).normalize());
  const qErase = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0.12));

  // ---------------------------------------------------------------------------------------------------------
  // Hover card: the sticky lifts off the board and grows into something readable
  // ---------------------------------------------------------------------------------------------------------
  const CARD_W = 0.58, CARD_H = 0.3625, CARD_Z = 0.085;
  const cardCanvas = Object.assign(document.createElement('canvas'), { width: 720, height: 450 });
  const cardG = cardCanvas.getContext('2d');
  const cardTex = new THREE.CanvasTexture(cardCanvas);
  cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.anisotropy = aniso;
  const cardEdge = T.toon(PAL.sticky);
  const cardFace = T.flat('#ffffff', { map: cardTex });
  const card = T.box(CARD_W, CARD_H, 0.006, [cardEdge, cardEdge, cardEdge, cardEdge, cardFace, cardEdge]);
  const cardShadow = T.plane(CARD_W * 1.02, CARD_H * 1.03, T.flat('#3a2412', { transparent: true, opacity: 0.2, depthWrite: false }));
  cardShadow.position.set(0.014, -0.022, FACE_Z + 0.0015);
  const cardRig = T.group('wb-card', cardShadow, card);
  cardRig.visible = false;
  g.add(cardRig);
  T.noOutline(cardShadow);

  // ---------------------------------------------------------------------------------------------------------
  // Storyboard attention lines
  // ---------------------------------------------------------------------------------------------------------
  const zing = T.group('wb-zing');
  zing.position.set(0, CY, 0.012);
  const inkMat = T.flat(PAL.ink, { side: THREE.DoubleSide });
  const flick = (len, th) => {
    const sh = new THREE.Shape();
    sh.moveTo(0, -th / 2); sh.quadraticCurveTo(len * 0.45, -th * 0.6, len, -th * 0.1);
    sh.lineTo(len, th * 0.1); sh.quadraticCurveTo(len * 0.45, th * 0.6, 0, th / 2);
    sh.quadraticCurveTo(-th * 0.6, 0, 0, -th / 2);
    return new THREE.Mesh(new THREE.ShapeGeometry(sh, 5), inkMat);
  };
  const dashes = [];
  const cornerX = BW / 2 + 0.04, cornerY = BH / 2 + 0.04;
  for (const [side, deg, len, gap] of [
    [1, 84, 0.085, 0.06], [1, 58, 0.115, 0.075], [1, 31, 0.09, 0.07], [1, 6, 0.075, 0.075], [1, -19, 0.06, 0.085],
    [-1, 99, 0.07, 0.06], [-1, 126, 0.1, 0.075], [-1, 153, 0.075, 0.07],
  ]) {
    const a = (deg * Math.PI) / 180;
    const d = T.group('dash');
    d.position.set(side * cornerX + Math.cos(a) * gap, cornerY + Math.sin(a) * gap, 0);
    d.rotation.z = a;
    d.add(flick(len, 0.0085));
    d.scale.set(0.001, 1, 1); d.userData.k = 0;
    zing.add(d); dashes.push(d);
  }
  zing.visible = false;
  g.add(zing);

  // Shadows: only the three big shapes cast (board, stand, tray). The sun comes in behind the board, so the casters,
  // knobs, markers, eraser and cloth all sit inside the board's own shadow and theirs could never be seen.
  g.traverse((o) => { if (o.isMesh) { o.castShadow = o === frame || o === standFrame || o === tray; o.receiveShadow = o.material === paint || o.material === paint2; } });
  T.noOutline(zing);
  ctx.scene.add(g);

  // ---------------------------------------------------------------------------------------------------------
  // Sound
  // ---------------------------------------------------------------------------------------------------------
  audio.define('wb-marker', () => {
    audio.noise({ dur: 0.07, vol: 0.05, freq: 4400 + Math.random() * 1900, q: 2.6 });
    if (Math.random() < 0.2) audio.tone({ freq: 1900 + Math.random() * 800, dur: 0.07, vol: 0.012, slide: 380 });
  });
  audio.define('wb-erase', () => audio.noise({ dur: 0.14, vol: 0.07, filter: 'lowpass', freq: 800 + Math.random() * 400, q: 0.6 }));
  audio.define('wb-uncap', () => { audio.tone({ freq: 480, dur: 0.07, vol: 0.2, slide: 760 }); audio.noise({ dur: 0.03, vol: 0.2, freq: 3000, q: 2 }); });
  audio.define('wb-cap', () => { audio.noise({ dur: 0.03, vol: 0.28, freq: 2400, q: 2 }); audio.tone({ freq: 400, dur: 0.05, vol: 0.12, type: 'triangle' }); });
  audio.define('wb-flip', () => {
    audio.tone({ freq: 240, type: 'sawtooth', dur: 0.14, vol: 0.03, slide: 120 });
    audio.noise({ dur: 0.6, vol: 0.2, freq: 380, q: 0.7, slide: 2000, at: 0.1 });
    audio.tone({ freq: 125, dur: 0.17, vol: 0.36, slide: -60, at: 0.66 });
    audio.noise({ dur: 0.05, vol: 0.22, freq: 1500, q: 1.5, at: 0.66 });
    for (let i = 0; i < 4; i++) audio.noise({ dur: 0.025, vol: 0.12 - i * 0.02, freq: 2600 + i * 300, q: 3, at: 0.74 + i * 0.07 });
  });
  audio.define('wb-wipe', () => { for (let i = 0; i < 6; i++) audio.noise({ dur: 0.2, vol: 0.12, filter: 'lowpass', freq: 650 + (i % 2) * 500, q: 0.6, at: i * 0.17, slide: 700 }); });
  audio.define('wb-roll', () => {
    audio.noise({ dur: 0.55, vol: 0.16, filter: 'lowpass', freq: 150, q: 0.8, slide: 140 });
    audio.tone({ freq: 1500, type: 'sine', dur: 0.12, vol: 0.022, slide: 500, at: 0.08 });
    audio.tone({ freq: 1700, type: 'sine', dur: 0.1, vol: 0.016, slide: -400, at: 0.4 });
  });
  audio.define('wb-zing', () => [0, 1, 2].forEach((i) => audio.tone({ freq: 1250 + i * 330, dur: 0.07, vol: 0.05, at: i * 0.055, type: 'triangle' })));
  audio.define('wb-card', () => audio.noise({ dur: 0.05, vol: 0.045, freq: 5200, q: 0.8, slide: -2500 }));
  audio.define('wb-filter', () => { audio.tone({ freq: 700, dur: 0.07, vol: 0.12, slide: 500 }); audio.tone({ freq: 1150, dur: 0.1, vol: 0.08, at: 0.06, type: 'triangle' }); });
  audio.define('wb-shrug', () => { audio.tone({ freq: 300, dur: 0.09, vol: 0.12, slide: -90, type: 'triangle' }); audio.tone({ freq: 220, dur: 0.12, vol: 0.12, slide: -70, type: 'triangle', at: 0.1 }); });

  // ---------------------------------------------------------------------------------------------------------
  // State + behaviour
  // ---------------------------------------------------------------------------------------------------------
  const st = { side: 'A', tool: null, lastColor: 'black', flipping: false, wiping: false, hover: null, angle: 0, pin: false };
  const busy = () => st.flipping || st.wiping;
  const rev = { v: 0 };                 // scroll-driven: the map inks itself in as the visitor walks up
  const inked = { A: 1, B: 0 };         // per side: B inks itself in the first time it is flipped into view
  let lastTarget = -1, lastRevAt = -1, lastScribble = 0, lastSfx = 0, strokeDist = 0;
  const over = { on: false, x: 0, y: 0 }; // pointer on the writing surface, in board metres
  const fluff = { x: 0 };                 // the cloth's click kick, added to its idle sway
  const press = { active: false, moved: false, bare: false, looked: false, cancelled: false, x: 0, y: 0, cx: 0, cy: 0 };
  // the last pointer: where it is, and whether it is a finger (no hover on touch; a guess until the first event)
  const ptr = { x: -1, y: -1, nx: 0.5, ny: 0.5, touch: typeof matchMedia === 'function' && matchMedia('(hover: none)').matches, told: false, swiped: false };
  const seen = (e) => { const t = e && e.event && e.event.pointerType; if (t) ptr.touch = t === 'touch'; };
  let hoverSticky = null;                 // the sticky the card is showing, if any

  // -- pointer parallax, held nearly still at this station (see the header: a local stand-in for a core switch) --
  const rig = scroll.rig && 'px' in scroll.rig ? scroll.rig : null;
  let lookK = 1;
  function steady() { if (rig && ptr.x >= 0) { rig.px = 0.5 + (ptr.nx - 0.5) * lookK; rig.py = 0.5 + (ptr.ny - 0.5) * lookK; } }

  // -- the faces are printed (unlit) art, so they take the room's light level by hand: lights off = a dim board --
  const hemi = engine.lights.hemi, HEMI_BASE = hemi.intensity || 2;
  const lit = new THREE.Color(1, 1, 1), DUSK = new THREE.Color('#f1d9b0');
  let litLv = -1, flipK = 1;
  function tintFaces() { faceMat.A.color.copy(lit).multiplyScalar(flipK); faceMat.B.color.copy(faceMat.A.color); }

  // -- pointer -> board coordinates (no allocations) --
  const _ray = new THREE.Raycaster(), _ndc = new THREE.Vector2(), _inv = new THREE.Matrix4();
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _hit = { x: 0, y: 0, cx: 0, cy: 0, inside: false };
  function rayBoard(clientX, clientY) {
    _ndc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    _ray.setFromCamera(_ndc, engine.camera);
    _inv.copy(g.matrixWorld).invert();
    _o.copy(_ray.ray.origin).applyMatrix4(_inv); _d.copy(_ray.ray.direction).transformDirection(_inv);
    if (Math.abs(_d.z) < 1e-5) return null;
    const t = (FACE_Z - _o.z) / _d.z;
    if (t <= 0) return null;
    return fromMetres(_o.x + _d.x * t, _o.y + _d.y * t - CY);
  }
  function fromMetres(x, y) {
    _hit.inside = Math.abs(x) <= BW / 2 && Math.abs(y) <= BH / 2;
    _hit.x = Math.max(-BW / 2, Math.min(BW / 2, x)); _hit.y = Math.max(-BH / 2, Math.min(BH / 2, y));
    _hit.cx = (_hit.x / BW + 0.5) * CW; _hit.cy = (0.5 - _hit.y / BH) * CH;
    return _hit;
  }
  const fromUV = (u, v) => fromMetres((u - 0.5) * BW, (v - 0.5) * BH);
  const toMetresX = (cx) => (cx / CW - 0.5) * BW, toMetresY = (cy) => (0.5 - cy / CH) * BH;

  // -- tools --
  function toRest(tl, quick) {
    if (tl.mode === 'rest') return;
    tl.mode = 'rest';
    gsap.killTweensOf(tl.obj.position); gsap.killTweensOf(tl.obj.rotation);
    const r = tl.rest, dur = quick ? 0.16 : 0.34;
    gsap.to(tl.obj.position, { x: r.x, z: r.z, duration: dur, ease: 'power2.out' });
    gsap.to(tl.obj.position, { y: r.y, duration: dur, ease: quick ? 'power2.in' : 'bounce.out' });
    gsap.to(tl.obj.rotation, { x: r.rx, y: r.ry, z: r.rz, duration: dur, ease: 'power2.out' });
    tl.body.position.set(0, 0, 0); tl.body.rotation.set(0, 0, 0);
    if (tl.cap) {
      gsap.killTweensOf(tl.cap.position); gsap.killTweensOf(tl.cap.rotation);
      tl.cap.rotation.z = 0; tl.cap.position.y = r.y;
      gsap.fromTo(tl.cap.position, { y: r.y }, { y: r.y + 0.012, duration: 0.09, ease: 'power2.out', yoyo: true, repeat: 1, delay: dur * 0.8 });
    }
  }
  /** Let go of a stroke: the tool stays at the pointer if there is one on the board, else floats back over the tray. */
  function release(tl, pointer) {
    if (pointer && over.on) { tl.mode = 'hold'; return; }
    toLift(tl);
  }
  function toLift(tl) {
    tl.mode = 'lift';
    gsap.killTweensOf(tl.obj.position); gsap.killTweensOf(tl.obj.rotation);
    const l = tl.lift;
    gsap.to(tl.obj.position, { x: l.x, y: l.y, z: l.z, duration: 0.42, ease: 'back.out(2.4)' });
    gsap.to(tl.obj.rotation, { x: l.rx, y: l.ry, z: l.rz, duration: 0.5, ease: 'back.out(1.6)' });
    if (tl.cap) {
      gsap.killTweensOf(tl.cap.position); gsap.killTweensOf(tl.cap.rotation);
      gsap.fromTo(tl.cap.position, { y: tl.rest.y }, { y: tl.rest.y + 0.035, duration: 0.14, ease: 'power2.out', yoyo: true, repeat: 1 });
      gsap.fromTo(tl.cap.rotation, { z: 0 }, { z: -0.5, duration: 0.14, ease: 'power1.out', yoyo: true, repeat: 1 });
    }
  }

  function setTool(name, { quiet = false } = {}) {
    if (name === 'none' || name === undefined) name = null;
    if (name && !tools[name]) { const k = Object.keys(TOOLS).find((q) => TOOLS[q].toLowerCase() === String(name).toLowerCase()); name = k || null; }
    if (name === st.tool) return st.tool;
    if (board.drawing()) endStroke();
    const prev = tools[st.tool];
    if (prev) { toRest(prev); if (!quiet) audio.sfx(prev.cap ? 'wb-cap' : 'thunk'); }
    st.tool = name;
    const next = tools[name];
    if (next) {
      if (name !== 'eraser') st.lastColor = name;
      if (!busy()) toLift(next);
      if (!quiet) audio.sfx(next.cap ? 'wb-uncap' : 'pop');
      if (ptr.touch && !ptr.told && !quiet) { ptr.told = true; ui.toast('Drag on the board to use it. Tap its spot on the tray to put it back.', { ms: 3600 }); }
    }
    setCursor();
    return st.tool;
  }

  // -- strokes: the pointer handlers and the test hook both go through these three --
  function beginStroke(cx, cy) {
    if (busy()) return false;
    if (!st.tool) setTool(st.lastColor);
    setHover(null);
    const tl = tools[st.tool];
    tl.mode = 'draw';
    gsap.killTweensOf(tl.obj.position); gsap.killTweensOf(tl.obj.rotation);
    tl.body.position.set(0, 0, 0); tl.body.rotation.set(0, 0, 0);
    tl.obj.quaternion.copy(st.tool === 'eraser' ? qErase : qDraw);
    tl.obj.position.set(toMetresX(cx), CY + toMetresY(cy), FACE_Z + 0.004);
    board.begin(st.tool, cx, cy);
    strokeDist = 0;
    audio.sfx(st.tool === 'eraser' ? 'wb-erase' : 'wb-marker');
    return true;
  }
  function moveStroke(cx, cy) {
    if (!board.drawing()) return;
    const d = board.extend(cx, cy);
    const tl = tools[st.tool];
    if (tl) tl.obj.position.set(toMetresX(cx), CY + toMetresY(cy), FACE_Z + 0.004);
    strokeDist += d;
    const now = performance.now();
    if (strokeDist > 26 && now - lastSfx > 62) { lastSfx = now; strokeDist = 0; audio.sfx(st.tool === 'eraser' ? 'wb-erase' : 'wb-marker'); }
  }
  function endStroke(pointer = false) {
    if (!board.drawing()) return;
    board.end();
    const tl = tools[st.tool];
    if (tl && tl.mode === 'draw') release(tl, pointer && !ptr.touch);
  }

  // -- hover card --
  function setCursor(over) {
    if (interact.hoveredId !== 'wb-board' && interact.hoveredId !== 'wb-board-back') return;
    const c = over ? 'pointer' : 'crosshair';
    if (document.body.style.cursor !== c) document.body.style.cursor = c;
  }
  function setHover(hit) {
    const id = hit ? (hit.kind === 'sticky' ? hit.sticky.id : hit.kind) : null;
    setCursor(!!hit);
    if (id === st.hover) return;
    const had = cardRig.visible;
    st.hover = id; hoverSticky = hit && hit.kind === 'sticky' ? hit.sticky : null;
    gsap.killTweensOf(cardRig.scale); gsap.killTweensOf(card.position); gsap.killTweensOf(card.rotation); gsap.killTweensOf(cardShadow.material);
    if (hit && hit.kind === 'sticky') {
      const s = hit.sticky;
      board.drawCard(cardG, cardCanvas.width, cardCanvas.height, s);
      cardTex.needsUpdate = true;
      cardEdge.color.set(s.fill);
      const x = toMetresX(s.x), y = toMetresY(s.y), mx = BW / 2 - CARD_W / 2 + 0.03, my = BH / 2 - CARD_H / 2 + 0.03;
      cardRig.position.set(Math.max(-mx, Math.min(mx, x)), CY + Math.max(-my, Math.min(my, y + 0.03)), 0);
      cardRig.visible = true;
      const from = had ? 0.72 : 0.32;
      gsap.fromTo(cardRig.scale, { x: from, y: from, z: 1 }, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'back.out(2.1)' });
      gsap.fromTo(card.position, { z: FACE_Z + 0.006 }, { z: CARD_Z, duration: 0.3, ease: 'back.out(1.6)' });
      gsap.fromTo(card.rotation, { z: s.rot * 2.2, x: 0.25 }, { z: s.rot * 0.55, x: -0.045, duration: 0.42, ease: 'back.out(2.6)' });
      gsap.fromTo(cardShadow.material, { opacity: 0.05 }, { opacity: 0.22, duration: 0.3 });
      audio.sfx('wb-card');
    } else if (cardRig.visible) {
      gsap.to(cardRig.scale, { x: 0.3, y: 0.3, duration: 0.13, ease: 'power2.in', onComplete: () => { cardRig.visible = false; } });
      gsap.to(card.position, { z: FACE_Z + 0.006, duration: 0.13, ease: 'power2.in' });
    }
  }

  /** What the pointer is on. The lifted card holds on to its sticky for a few pixels past the edge, so a hand
   *  tremor (or the last of the camera's drift) on a border does not flick between two cards; a click opens what the card shows. */
  function hitAt(cx, cy) {
    if (hoverSticky && cardRig.visible && board.near(hoverSticky, cx, cy, 12)) return hoverSticky.hit;
    return board.hit(cx, cy);
  }

  function setFilter(color, label) {
    const on = color && board.filter !== color ? color : null;
    const n = board.setFilter(on);
    audio.sfx(on ? 'wb-filter' : 'pop');
    ui.toast(on ? `${n} ${label} on this side. Tap the dot again for everything.` : 'Everything again.');
    return n;
  }
  function activate(hit) {
    if (!hit) return false;
    if (hit.kind === 'sticky') { audio.sfx('paper'); setHover(null); ui.showProject(hit.sticky.id); return true; }
    if (hit.kind === 'flip') { api.flip(); return true; }
    if (hit.kind === 'legend') { setFilter(hit.color, hit.label); return true; }
    if (hit.kind === 'next') { audio.sfx('wb-shrug'); ui.toast('Not shipped yet. Give it a week.'); return true; }
    return false;
  }

  // -- flip --
  function shadeFaces() {
    flipK = 0.58 + 0.42 * Math.pow(Math.abs(Math.cos(panel.rotation.x)), 0.6);
    tintFaces();
    for (const kn of knobs) kn.rotation.x = panel.rotation.x;
  }
  function flip() {
    if (busy()) return false;
    st.flipping = true;
    setHover(null);
    if (board.drawing()) endStroke();
    const held = tools[st.tool];
    if (held) toRest(held, true);
    const next = st.side === 'A' ? 'B' : 'A';
    lastTarget = Math.min(rev.v, inked[next]);
    board.activate(next, lastTarget);   // the other face is now the live one (and freshly rendered)
    st.side = next;
    if (inked[next] < 1) gsap.to(inked, { [next]: 1, duration: 2.8, delay: 0.62, ease: 'power1.inOut' });
    const target = st.angle + Math.PI;
    audio.sfx('wb-flip');
    gsap.timeline({
      onUpdate: shadeFaces,
      onComplete: () => {
        st.angle = target % (Math.PI * 2);
        panel.rotation.x = st.angle; shadeFaces();
        st.flipping = false;
        const tl = tools[st.tool]; if (tl) toLift(tl);
        bus.emit('whiteboard:side', st.side);
      },
    })
      .to(panel.rotation, { x: st.angle - 0.2, duration: 0.2, ease: 'power2.out' })
      .to(panel.rotation, { x: target, duration: 0.95, ease: 'back.out(1.7)' })
      .to(panel.scale, { y: 0.97, x: 1.012, duration: 0.09, ease: 'power1.out', yoyo: true, repeat: 1 }, 0.72);
    // the whole stand takes the hit
    gsap.timeline()
      .to(stand.rotation, { x: -0.022, duration: 0.2, ease: 'power2.out' })
      .to(stand.rotation, { x: 0, duration: 1.1, ease: 'elastic.out(1.2, 0.28)' });
    gsap.fromTo(tray.position, { y: TRAY_Y }, { y: TRAY_Y + 0.008, duration: 0.07, delay: 0.72, yoyo: true, repeat: 3, ease: 'power1.out' });
    for (const k of Object.keys(tools)) {
      const tl = tools[k];
      if (tl.mode === 'rest') gsap.fromTo(tl.obj.position, { y: tl.rest.y }, { y: tl.rest.y + 0.012 + Math.random() * 0.012, duration: 0.08, delay: 0.72 + Math.random() * 0.06, yoyo: true, repeat: 1, ease: 'power1.out' });
    }
    return true;
  }

  // -- clear: the eraser sweeps the whole board --
  function clear() {
    if (busy()) return false;
    const er = tools.eraser;
    if (board.drawing()) endStroke();
    if (!board.strokeCount()) {       // nothing to wipe: the eraser shrugs
      gsap.fromTo(er.body.rotation, { z: -0.35 }, { z: 0, duration: 0.6, ease: 'elastic.out(1.4, 0.3)' });
      gsap.fromTo(er.body.position, { y: 0.03 }, { y: 0, duration: 0.4, ease: 'bounce.out' });
      audio.sfx('wb-shrug');
      ui.toast('Nothing to erase. The stickies stay.');
      return false;
    }
    st.wiping = true;
    setHover(null);
    const back = st.tool === 'eraser' ? null : st.tool;
    for (const k of Object.keys(tools)) if (k !== 'eraser' && tools[k].mode !== 'rest') toRest(tools[k], true);
    er.mode = 'draw';
    gsap.killTweensOf(er.obj.position); gsap.killTweensOf(er.obj.rotation);
    er.body.position.set(0, 0, 0); er.body.rotation.set(0, 0, 0);
    audio.sfx('wb-wipe');
    const sweep = { t: 0 };
    gsap.timeline({
      onComplete: () => {
        board.wipeDone();
        st.wiping = false;
        st.tool = 'eraser'; er.mode = 'draw';
        setTool(back, { quiet: true });
        audio.sfx('thunk');
        ui.toast('Clean slate. The map stays.');
      },
    })
      .to(er.obj.position, { x: -BW / 2 + 0.06, y: CY + BH * 0.3, z: FACE_Z + 0.004, duration: 0.26, ease: 'power2.out' })
      .to(er.obj.rotation, { x: Math.PI / 2, y: 0, z: 0.12, duration: 0.26, ease: 'power2.out' }, 0)
      .to(sweep, {
        t: 1, duration: 1.05, ease: 'sine.inOut',
        onUpdate: () => {
          const t = sweep.t;
          er.obj.position.x = -BW / 2 + 0.06 + (BW - 0.12) * t;
          er.obj.position.y = CY + Math.cos(t * Math.PI * 7) * BH * 0.34;
          er.obj.rotation.z = 0.12 + Math.sin(t * Math.PI * 7) * 0.35;
          board.wipe(t + 0.035);
        },
      })
      .to(panel.rotation, { z: 0.006, duration: 0.07, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 0.3);
    return true;
  }

  // -- nudge: the stand rolls a little and settles --
  let nudging = false, rollX = 0, lastRoll = 0;
  const dirX = new THREE.Vector3(Math.cos(WB.rotY), 0, -Math.sin(WB.rotY));
  function nudge() {
    if (nudging) return false;
    nudging = true;
    const roll = { x: 0 }, dir = Math.random() > 0.5 ? 1 : -1;
    audio.sfx('wb-roll');
    gsap.timeline({ onUpdate: () => {
      rollX = roll.x;
      g.position.set(WB.x + dirX.x * rollX, 0, WB.z + dirX.z * rollX);
      const dx = rollX - lastRoll; lastRoll = rollX;
      for (const w of wheels) w.rotation.x += dx / WHEEL_R;
    }, onComplete: () => { nudging = false; } })
      .to(roll, { x: 0.075 * dir, duration: 0.3, ease: 'power2.out' })
      .to(roll, { x: 0, duration: 1.1, ease: 'elastic.out(1, 0.35)' });
    gsap.timeline()
      .to(g.rotation, { z: -0.02 * dir, duration: 0.16, ease: 'power2.out' })
      .to(g.rotation, { z: 0, duration: 1.2, ease: 'elastic.out(1.3, 0.25)' });
    for (const sw of swivels) gsap.to(sw.rotation, { y: (dir > 0 ? Math.PI / 2 : -Math.PI / 2) + (Math.random() - 0.5) * 0.3, duration: 0.3, ease: 'power2.out' });
    gsap.fromTo(panel.rotation, { z: 0 }, { z: 0.012 * dir, duration: 0.12, yoyo: true, repeat: 3, ease: 'sine.inOut' });
    return true;
  }

  // -- attention lines --
  let zingOn = false;
  function zingIn(sound = true) {
    if (zingOn) return;
    zingOn = true; zing.visible = true;
    dashes.forEach((d, i) => {
      gsap.killTweensOf(d.scale);
      gsap.fromTo(d.scale, { x: 0.001 }, { x: 1, duration: 0.34, delay: 0.03 * i + (i > 4 ? 0.05 : 0), ease: 'back.out(3.2)' });
    });
    if (sound && state.entered) audio.sfx('wb-zing');
  }
  function zingOut() {
    if (!zingOn) return;
    zingOn = false;
    dashes.forEach((d, i) => { gsap.killTweensOf(d.scale); gsap.to(d.scale, { x: 0.001, duration: 0.16, delay: 0.012 * i, ease: 'power2.in', onComplete: i === dashes.length - 1 ? () => { if (!zingOn) zing.visible = false; } : undefined }); });
  }

  // ---------------------------------------------------------------------------------------------------------
  // Interaction wiring
  // ---------------------------------------------------------------------------------------------------------
  const boardSpec = (id) => ({
    id, cursor: 'crosshair', highlight: false, enabled: () => !busy(),
    onDown(e) {
      seen(e);
      press.active = true; press.moved = false; press.looked = false; press.cancelled = false;
      // A bare finger (no marker in hand) never draws: the swipe belongs to the page scroll, so hand back the hold
      // interact took for this press. Its own release on pointer-up then clamps at zero, same as any click-only prop.
      press.bare = ptr.touch && !st.tool;
      if (press.bare) bus.emit('scroll:hold', false);
      press.x = e.event ? e.event.clientX : 0; press.y = e.event ? e.event.clientY : 0;
      const h = e.uv ? fromUV(e.uv.x, e.uv.y) : null;
      press.cx = h ? h.cx : 0; press.cy = h ? h.cy : 0;
    },
    onDrag(e) {
      if (!press.active || !e.event) return;
      if (press.bare) {     // up/down went to the browser as a scroll; what arrives here is sideways: look along the board
        if (e.dx) { press.looked = true; bus.emit('lookdrag', e.dx, 0); }
        return;
      }
      if (!press.moved) {
        if (Math.hypot(e.event.clientX - press.x, e.event.clientY - press.y) <= 6) return;
        press.moved = true;
        if (!beginStroke(press.cx, press.cy)) { press.active = false; return; }
      }
      const h = rayBoard(e.event.clientX, e.event.clientY);
      if (h) moveStroke(h.cx, h.cy);
    },
    onUp(e) {
      press.cancelled = !!e.event && e.event.type === 'pointercancel';   // the browser took the gesture (a scroll): not a tap
      if (press.looked) bus.emit('lookdrag:end');
      if (press.moved) endStroke(true);
      press.active = false;
    },
    onClick(e) {
      if (press.cancelled) return;
      if (e.uv) { const h = fromUV(e.uv.x, e.uv.y); if (!activate(hitAt(h.cx, h.cy))) setHover(null); return; }
      const s = st.hover ? board.stickyById(st.hover) : null;   // keyboard / test click with no pointer
      if (s) activate({ kind: 'sticky', sticky: s }); else ui.toast('Tap a sticky for its story. Drag to draw.');
    },
  });
  interact.add(faceA, boardSpec('wb-board'));
  interact.add(faceB, boardSpec('wb-board-back'));
  knobs.forEach((k, i) => interact.add(k, {
    id: i ? 'wb-knob-right' : 'wb-knob-left', label: 'Pivot knob',
    hint: () => (st.side === 'A' ? 'Click to flip to the day job' : 'Click to flip back to the fun stuff'),
    onClick: () => { if (flip()) gsap.fromTo(k.scale, { x: 0.8 }, { x: 1, duration: 0.5, ease: 'elastic.out(1.4, 0.3)' }); },
  }));
  interact.add(flipNote, { id: 'wb-flipnote', label: 'Note to self', hint: 'Click to flip the board', onClick: () => flip() });
  const idle = (tl) => tl.mode === 'rest' || tl.mode === 'lift';   // a tool at the pointer must not steal the pointer
  for (const name of Object.keys(TOOLS)) {
    const tl = tools[name];
    const spec = (id) => ({
      id, label: `${name[0].toUpperCase()}${name.slice(1)} marker`, enabled: () => idle(tl) && !st.wiping, highlight: [tl.obj, tl.cap],
      hint: () => (st.tool === name ? 'Click to cap it and put it back' : 'Click to grab it, then drag on the board'),
      onClick: (e) => { seen(e); setTool(st.tool === name ? null : name); },
    });
    interact.add(tl.obj, spec(`wb-marker-${name}`));
    interact.add(tl.cap, spec(`wb-cap-${name}`));     // the cap stays in the tray: clicking it puts the marker back
    interact.add(tl.slot, { ...spec(`wb-slot-${name}`), enabled: () => !st.wiping });   // …and so does its spot on the tray
  }
  let lastEraserClick = -1e9;
  const eraserSpec = (id, on) => ({
    id, label: 'Eraser', enabled: () => on() && !st.wiping, highlight: [tools.eraser.obj],
    hint: () => (st.tool === 'eraser' ? 'Drag on the board to erase · double-click to wipe it all' : 'Click to erase your doodles · double-click to wipe them all'),
    onClick: (e) => {
      seen(e);
      const now = performance.now();
      if (now - lastEraserClick < 480) { lastEraserClick = -1e9; clear(); return; }
      lastEraserClick = now;
      setTool(st.tool === 'eraser' ? null : 'eraser');
    },
  });
  interact.add(tools.eraser.obj, eraserSpec('wb-eraser', () => idle(tools.eraser)));
  interact.add(tools.eraser.slot, eraserSpec('wb-eraser-pad', () => true));
  interact.add(stand, { id: 'wb-stand', label: 'Rolling stand', hint: 'Click to give it a shove', highlight: [standFrame, tray], onClick: () => nudge() });
  interact.add(cloth, {
    id: 'wb-cloth', label: 'Microfibre cloth', hint: 'Click to fluff it',
    onClick: () => {
      audio.sfx('paper');
      gsap.fromTo(fluff, { x: -1.1 }, { x: 0, duration: 1.1, ease: 'elastic.out(1.2, 0.22)' });
      gsap.fromTo(cloth.position, { y: TRAY_Y + 0.03 }, { y: TRAY_Y, duration: 0.5, ease: 'bounce.out' });
      gsap.fromTo(cloth.scale, { y: 1.5, x: 0.92 }, { y: 1, x: 1, duration: 0.6, ease: 'elastic.out(1.3, 0.3)' });
    },
  });

  // registered after core/scroll.js's own 'pointer' listener, so steady() has the last word on the parallax target
  bus.on('pointer', (nx, ny, e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.nx = nx; ptr.ny = ny; ptr.touch = e.pointerType === 'touch'; st.pin = false; if (lookK < 1) steady(); });
  bus.on('station', (id, prev) => {
    if (prev === 'whiteboard') { if (st.tool) setTool(null); setHover(null); }        // walking away: cap it, put it back
    // on a phone the board is wider than the screen: say how to see the rest (once)
    if (id === 'whiteboard' && ptr.touch && !ptr.swiped && innerWidth < innerHeight * 1.2) { ptr.swiped = true; ui.toast('Swipe sideways to look along the board.', { ms: 3600 }); }
  });
  addEventListener('keydown', (e) => {
    if (state.station !== 'whiteboard' || document.body.classList.contains('os-active') || ui.modalOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    const k = e.key.toLowerCase();
    if (k === 'f') flip();
    else if (k === 'e') setTool(st.tool === 'eraser' ? null : 'eraser');
    else if (k >= '1' && k <= '4') { const name = Object.keys(TOOLS)[Number(k) - 1]; setTool(st.tool === name ? null : name); }
  });

  // ---------------------------------------------------------------------------------------------------------
  // Story
  // ---------------------------------------------------------------------------------------------------------
  scroll.tween(rev, { v: 1, from: { v: 0 }, ease: 'none' }, 0.29, 0.335);
  scroll.cross(0.318, (dir) => (dir > 0 ? zingIn() : zingOut()));
  scroll.cross(0.405, (dir) => (dir > 0 ? zingOut() : zingIn(false)));

  engine.onUpdate((dt, t) => {
    // headings and arrows ink themselves in (over their pencil lines) as the visitor walks up
    const target = Math.min(rev.v, inked[st.side]);
    if (target !== lastTarget && (t - lastRevAt > 0.03 || target <= 0 || target >= 1)) {
      const grew = target > lastTarget;
      lastTarget = target; lastRevAt = t;
      if (board.setReveal(target) && grew && target < 1 && state.entered && t - lastScribble > 0.09) { lastScribble = t; audio.sfx('wb-marker'); }
    }
    // the pointer parallax eases down while the visitor is here (a mouse still gets a little; a finger gets none)
    const wantK = state.station === 'whiteboard' ? (ptr.touch ? 0 : 0.3) : 1;
    if (lookK !== wantK) { lookK += (wantK - lookK) * Math.min(1, dt * 4); if (Math.abs(wantK - lookK) < 0.004) lookK = wantK; steady(); }
    // the printed faces follow the room's light level
    const lv = Math.min(1, hemi.intensity / HEMI_BASE);
    if (Math.abs(lv - litLv) > 0.003) {
      litLv = lv;
      lit.setRGB(1, 1, 1).lerp(DUSK, (1 - lv) * 0.55).multiplyScalar(Math.min(1, 0.12 + 0.88 * lv));
      tintFaces(); cardFace.color.copy(lit); flipNote.material.color.copy(lit);
    }
    // what is under the pointer (a finger has no hover: it taps)
    const hov = interact.hoveredId;
    over.on = false;
    if ((hov === 'wb-board' || hov === 'wb-board-back') && !busy() && !ptr.touch) {
      const h = rayBoard(ptr.x, ptr.y);
      if (h && h.inside) { over.on = true; over.x = h.x; over.y = h.y; }
      if (!press.active) setHover(over.on ? hitAt(h.cx, h.cy) : null);
    } else if (st.hover && !press.active && !st.pin) setHover(null);
    // the tool in hand: follows the pointer over the board, floats above the tray otherwise
    const tl = tools[st.tool];
    if (tl && !busy()) {
      if (tl.mode === 'lift' && over.on && !press.active) { tl.mode = 'hold'; gsap.killTweensOf(tl.obj.position); gsap.killTweensOf(tl.obj.rotation); }
      else if (tl.mode === 'hold' && !over.on && !press.active) toLift(tl);
      if (tl.mode === 'hold') {
        const k = 1 - Math.exp(-dt * 20), p = tl.obj.position;
        const z = FACE_Z + (cardRig.visible ? CARD_Z + 0.03 : 0.03);
        p.x += (over.x - p.x) * k; p.y += (CY + over.y - p.y) * k; p.z += (z - p.z) * k;
        tl.obj.quaternion.slerp(st.tool === 'eraser' ? qErase : qDraw, 1 - Math.exp(-dt * 12));
        tl.body.position.y = 0; tl.body.rotation.z = state.reducedMotion ? 0 : Math.sin(t * 2.1 + tl.seed) * 0.035;
      } else if (tl.mode === 'lift' && !state.reducedMotion) {
        tl.body.position.y = Math.sin(t * 2.3 + tl.seed) * 0.007;
        tl.body.rotation.z = Math.sin(t * 1.7 + tl.seed) * 0.06;
      }
    }
    // the room breathes: the cloth sways, the flip note flutters
    const calm = state.reducedMotion;
    flap.rotation.x = fluff.x + (calm ? 0 : Math.sin(t * 1.25) * 0.045 + Math.sin(t * 2.9) * 0.012);
    if (!calm) flipNote.rotation.z = -0.09 + Math.sin(t * 0.9) * 0.022;
    // line boil on the attention flicks
    if (zingOn && !state.reducedMotion) {
      const k = Math.floor(t * 7);
      for (let i = 0; i < dashes.length; i++) {
        const d = dashes[i];
        if (d.userData.k !== k) { d.userData.k = k; d.scale.y = 0.8 + (Math.abs(Math.sin(k * 12.9898 + i * 78.233) * 43758.5453) % 1) * 0.5; }
      }
    }
  });

  // ---------------------------------------------------------------------------------------------------------
  const _v = new THREE.Vector3();
  const api = {
    group: g, board,
    flip, clear, nudge, setTool,
    /** Dim everything but one status: 'live' | 'open source' | 'internal' | 'prototype'. null (or the same again) clears. */
    filter(label) { const e = LEGEND.find(([, l]) => l === label); return e ? setFilter(e[0], e[1]) : (board.filter ? setFilter(null) : board.setFilter(null)); },
    showSide(side) { side = String(side).toUpperCase(); if (side !== 'A' && side !== 'B') return false; return side === st.side ? true : flip(); },
    state: {
      get side() { return st.side; }, get tool() { return st.tool; }, get flipping() { return st.flipping; }, get wiping() { return st.wiping; },
      get hover() { return st.hover; }, get reveal() { return board.reveal; },
      get filter() { const e = LEGEND.find(([c]) => c === board.filter); return e ? e[1] : null; },
      get strokes() { return { A: board.strokeCount('A'), B: board.strokeCount('B') }; },
    },
  };
  // Hooks for the headless harness (devtools/shot.mjs, devtools/qa): same code paths as the pointer. Not shipped to people.
  if (navigator.webdriver) {
    api.test = {
      /** Draw (or erase) through the same code path as a drag. points: [[u, v], …] with v up, like interact uv. */
      drag(points, tool) {
        if (tool !== undefined) setTool(tool);
        const a = fromUV(points[0][0], points[0][1]);
        if (!beginStroke(a.cx, a.cy)) return false;
        for (let i = 1; i < points.length; i++) { const h = fromUV(points[i][0], points[i][1]); moveStroke(h.cx, h.cy); }
        endStroke();
        return board.strokeCount();
      },
      /** uv of a sticky's centre (active side only), for interact.click(id, { uv }). */
      uvOf(id) { const s = board.side[st.side].stickies.find((q) => q.id === id); return s ? { x: s.x / CW, y: 1 - s.y / CH } : null; },
      /** Viewport pixel of a sticky's centre, for real mouse moves / clicks. */
      screenOf(id) {
        const s = board.side[st.side].stickies.find((q) => q.id === id); if (!s) return null;
        _v.set(toMetresX(s.x), CY + toMetresY(s.y), FACE_Z); g.localToWorld(_v); _v.project(engine.camera);
        return [Math.round((_v.x + 1) / 2 * innerWidth), Math.round((1 - _v.y) / 2 * innerHeight)];
      },
      /** Viewport pixel of a point on the visible face, u right / v up in 0..1. */
      screenOfUV(u, v) {
        _v.set((u - 0.5) * BW, CY + (v - 0.5) * BH, FACE_Z); g.localToWorld(_v); _v.project(engine.camera);
        return [Math.round((_v.x + 1) / 2 * innerWidth), Math.round((1 - _v.y) / 2 * innerHeight)];
      },
      /** Viewport pixel of a named part: a marker ('black'…), 'eraser', 'knob'. */
      screenOfPart(name) {
        const o = name === 'knob' ? knobs[1] : tools[name]?.obj; if (!o) return null;
        o.getWorldPosition(_v); if (tools[name]) { _v.set(name === 'eraser' ? 0 : 0.09, 0.012, 0); o.localToWorld(_v); }
        _v.project(engine.camera);
        return [Math.round((_v.x + 1) / 2 * innerWidth), Math.round((1 - _v.y) / 2 * innerHeight)];
      },
      hover(id) { const s = board.side[st.side].stickies.find((q) => q.id === id); st.pin = !!s; setHover(s ? { kind: 'sticky', sticky: s } : null); return !!s; },
      ids(side = st.side) { return board.side[side].stickies.map((s) => s.id); },
      zing(on = true) { if (on) zingIn(false); else zingOut(); },
    };
  }
  return api;
}
