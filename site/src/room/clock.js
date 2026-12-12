// Wall clock (film style): round, gold rim, cream face, Roman numerals, real local time, smooth second hand.
// Click: the hands lose their minds, then settle back on the right time with a chime and a dry remark.
//
// Public API (ctx.room.clock): { group, spin(), timeString(), state }
import * as THREE from 'three';
import gsap from 'gsap';
import * as T from '../core/toon.js';

const PI = Math.PI, TAU = PI * 2;
const GOLD = '#e9c05c', GOLD_DEEP = '#c2933a', CREAM = '#fbf3df', INK = '#3a2618', SECOND = '#b8442f';
const NUMERALS = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

function faceTexture() {
  return T.canvasTex(1024, 1024, (c, w) => {
    const R = w / 2;
    c.translate(R, R);
    const bg = c.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R * 1.05);
    bg.addColorStop(0, '#fffaf0'); bg.addColorStop(0.7, CREAM); bg.addColorStop(1, '#ead9b4');
    c.fillStyle = bg; c.fillRect(-R, -R, w, w);
    c.strokeStyle = INK; c.lineCap = 'butt';
    c.lineWidth = 5; c.beginPath(); c.arc(0, 0, R * 0.93, 0, TAU); c.stroke();
    c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, R * 0.865, 0, TAU); c.stroke();
    for (let i = 0; i < 60; i++) {                       // minute track
      const a = (i / 60) * TAU, five = i % 5 === 0;
      c.lineWidth = five ? 9 : 3;
      c.beginPath(); c.moveTo(Math.sin(a) * R * 0.87, -Math.cos(a) * R * 0.87); c.lineTo(Math.sin(a) * R * (five ? 0.925 : 0.92), -Math.cos(a) * R * (five ? 0.925 : 0.92)); c.stroke();
    }
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '600 112px "Cormorant", "Times New Roman", serif';
    NUMERALS.forEach((n, i) => {                         // numerals stand radially, heads toward the rim
      c.save(); c.rotate((i / 12) * TAU); c.translate(0, -R * 0.705);
      c.fillText(n, 0, 0, R * 0.3);
      c.restore();
    });
    c.lineWidth = 2; c.strokeStyle = 'rgba(58,38,24,0.55)'; c.beginPath(); c.arc(0, 0, R * 0.52, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(58,38,24,0.8)';
    c.font = '500 34px "Cormorant", "Times New Roman", serif';
    c.fillText('KEITH  &  CO.', 0, -R * 0.3);
    c.font = 'italic 500 27px "Cormorant", "Times New Roman", serif';
    c.fillText('quartz, allegedly', 0, R * 0.33);
  }, { key: 'clock-face' });
}

/** Tapered hand, pivot at the origin, pointing +y. tail = length behind the pivot. */
function handGeo(len, baseW, tipW, tail, depth = 0.005) {
  const s = new THREE.Shape();
  s.moveTo(-baseW * 0.35, -tail); s.lineTo(baseW * 0.35, -tail); s.lineTo(baseW / 2, 0);
  s.lineTo(tipW / 2, len * 0.94); s.lineTo(0, len); s.lineTo(-tipW / 2, len * 0.94); s.lineTo(-baseW / 2, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

const pad = (n) => String(n).padStart(2, '0');
function timeString(d = new Date()) {
  const h = d.getHours(), m = d.getMinutes();
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}
function quip(d = new Date()) {
  const h = d.getHours(), day = d.getDay(), ts = timeString(d);
  if (day === 0 || day === 6) {
    if (h < 6) return `${ts} on a weekend. Go to bed. The portfolio will be here.`;
    if (h < 12) return `${ts}, weekend edition. This counts as a hobby.`;
    return `${ts} on a weekend. Nobody is paying either of us for this.`;
  }
  if (h < 5) return `${ts}. Chad is probably still shipping something.`;
  if (h < 9) return `${ts}. Too early for meetings, perfect for deploys.`;
  if (h < 12) return `${ts}. Somewhere a stand-up is running long.`;
  if (h < 14) return `${ts}. Lunch is a mindset.`;
  if (h < 17) return `${ts}. Peak "quick question" hours.`;
  if (h < 19) return `${ts}. The good ideas show up right as everyone leaves.`;
  if (h < 22) return `${ts}. Technically after hours. Technically.`;
  return `${ts}. The best commits happen about now. So do the worst.`;
}

export async function build(ctx) {
  const { L, interact, audio, ui, engine } = ctx;
  const CL = L.CLOCK, R = CL.r;
  const g = T.group('clock'), swing = T.group('clock-swing');
  g.position.set(CL.x, CL.y, CL.z);
  g.rotation.y = -PI / 2; // local +z (the face) -> world -x

  const gold = T.toon(GOLD, { steps: 4 }), goldD = T.toon(GOLD_DEEP, { steps: 4 });
  const D = 0.06; // overall depth, centred on the layout x
  // case + stepped rim (lathe turned to face +z)
  const caseM = T.lathe([[0, 0], [R * 0.9, 0], [R * 0.93, 0.01], [R * 0.93, 0.03], [0, 0.03]], goldD, 56);
  caseM.rotation.x = PI / 2; caseM.position.z = -D / 2;
  const rim = T.lathe([[R * 0.86, 0.026], [R * 0.93, 0.024], [R, 0.034], [R, 0.048], [R * 0.965, 0.06], [R * 0.9, 0.064], [R * 0.862, 0.056], [R * 0.855, 0.04]], gold, 64);
  rim.rotation.x = PI / 2; rim.position.z = -D / 2;
  const bead = new THREE.Mesh(new THREE.TorusGeometry(R * 0.862, 0.006, 8, 64), goldD); bead.position.z = -D / 2 + 0.052;
  const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.858, 64), T.toon('#ffffff', { map: faceTexture(), steps: 4 }));
  face.position.z = -D / 2 + 0.0345;
  swing.add(caseM, rim, bead, face);

  // hands
  const inkM = T.flat('#2f1e13'), secM = T.flat('#b23c28'); // hands are printed-ink dark whatever the light is doing
  const z0 = -D / 2 + 0.04;
  const hour = new THREE.Mesh(handGeo(R * 0.46, 0.03, 0.014, 0.05, 0.006), inkM); hour.position.z = z0;
  const minute = new THREE.Mesh(handGeo(R * 0.68, 0.022, 0.009, 0.06, 0.005), inkM); minute.position.z = z0 + 0.007;
  const second = T.group('second-hand'); second.position.z = z0 + 0.014;
  second.add(new THREE.Mesh(handGeo(R * 0.74, 0.007, 0.004, 0.09, 0.003), secM));
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.003, 16), secM); weight.rotation.x = PI / 2; weight.position.y = -0.075;
  second.add(weight);
  const cap = T.lathe([[0, 0], [0.024, 0], [0.024, 0.006], [0.016, 0.012], [0, 0.013]], gold, 20);
  cap.rotation.x = PI / 2; cap.position.z = z0 + 0.016;
  swing.add(hour, minute, second, cap);

  // domed glass with a painted glint (no ink outline)
  const glintTex = T.canvasTex(256, 256, (c, w) => {
    c.clearRect(0, 0, w, w);
    c.save(); c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 2, 0, TAU); c.clip();
    c.fillStyle = 'rgba(205,232,243,0.06)'; c.fillRect(0, 0, w, w);
    c.fillStyle = 'rgba(255,255,255,0.42)';
    c.beginPath(); c.moveTo(40, 150); c.quadraticCurveTo(52, 60, 150, 34); c.quadraticCurveTo(76, 76, 64, 158); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)';
    c.beginPath(); c.moveTo(196, 214); c.quadraticCurveTo(226, 186, 226, 140); c.quadraticCurveTo(236, 196, 204, 222); c.closePath(); c.fill();
    c.restore();
  }, { key: 'clock-glint' });
  const glass = new THREE.Mesh(new THREE.CircleGeometry(R * 0.858, 48), new THREE.MeshBasicMaterial({ map: glintTex, transparent: true, depthWrite: false }));
  glass.position.z = z0 + 0.03;
  T.noOutline(glass);
  swing.add(glass);

  g.add(swing);
  T.shadows(g);
  glass.castShadow = false; glass.receiveShadow = false;
  ctx.scene.add(g);

  // --- time ---
  let tz = new Date().getTimezoneOffset() * 60000, tzCheck = 0;
  const spin = { h: 0, m: 0, s: 0 };
  const st = { busy: false, spins: 0 };
  engine.onUpdate((dt) => {
    tzCheck += dt;
    if (tzCheck > 60) { tzCheck = 0; tz = new Date().getTimezoneOffset() * 60000; }
    const ms = Date.now() - tz;
    const secs = (((ms % 86400000) + 86400000) % 86400000) / 1000;
    second.rotation.z = -(((secs % 60) / 60) * TAU + spin.s);
    minute.rotation.z = -(((secs % 3600) / 3600) * TAU + spin.m);
    hour.rotation.z = -(((secs % 43200) / 43200) * TAU + spin.h);
  });

  audio.define('clock.whirr', () => {
    let at = 0;
    for (let i = 0; i < 30; i++) {            // a ratchet that speeds up, then winds down
      const u = i / 29, gap = 0.028 + 0.085 * Math.pow(Math.abs(u - 0.42) / 0.58, 1.6);
      audio.tone({ freq: 1500 + 900 * Math.sin(u * PI), type: 'square', dur: 0.018, vol: 0.035, at });
      audio.noise({ dur: 0.02, vol: 0.05, freq: 3000, q: 3, at });
      at += gap;
    }
  });

  function spinHands() {
    if (st.busy) return false;
    st.busy = true; st.spins++;
    audio.sfx('clock.whirr');
    gsap.timeline({ onComplete: () => { spin.h = spin.m = spin.s = 0; st.busy = false; } })
      .to(spin, { h: -0.35, m: -0.6, s: -0.9, duration: 0.22, ease: 'power2.out' })                    // wind up
      .to(spin, { h: TAU * 3, m: TAU * 7, s: TAU * 12, duration: 1.9, ease: 'power3.inOut' })       // lose it
      .to(spin, { h: TAU * 3 + 0.22, m: TAU * 7 + 0.4, s: TAU * 12 + 0.7, duration: 0.16, ease: 'power1.out' })
      .to(spin, { h: TAU * 3, m: TAU * 7, s: TAU * 12, duration: 0.9, ease: 'elastic.out(1.2, 0.3)' }) // settle on the truth
      .add(() => { audio.sfx('chime'); ui.toast(quip(), { ms: 3600 }); }, 2.35);
    gsap.killTweensOf(swing.rotation); gsap.killTweensOf(swing.scale);
    gsap.timeline()
      .to(swing.scale, { x: 1.06, y: 1.06, duration: 0.14, ease: 'power2.out' })
      .to(swing.scale, { x: 1, y: 1, duration: 0.8, ease: 'elastic.out(1, 0.3)' })
      .fromTo(swing.rotation, { z: 0.09 }, { z: 0, duration: 2.6, ease: 'elastic.out(1.4, 0.16)' }, 0);
    return true;
  }

  interact.add(g, {
    id: 'clock', label: 'Clock',
    hint: () => `It is ${timeString()}. Click to make it double-check.`,
    onClick: spinHands,
  });

  return { group: g, spin: spinHands, timeString, state: st };
}
