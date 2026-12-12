// Pin a DOM element onto a quad in the 3D scene with an exact perspective match (4-point homography ->
// CSS matrix3d). This is how the real, fully interactive Chadows 95 DOM sits "on" the CRT glass from any angle.
//
//   const link = domScreen.attach(el, screenMesh, { width: 1024, height: 768, visible: () => state.p > 0.8 })
//   link.setSize(w, h); link.detach();
//
// `screenMesh` must be a PlaneGeometry mesh whose +Z face is the visible front. `el` gets
// position:fixed; left:0; top:0; transform-origin:0 0 and a fixed logical pixel size.
import * as THREE from 'three';
import { engine } from './engine.js';

function adj(m) {
  return [m[4] * m[8] - m[5] * m[7], m[2] * m[7] - m[1] * m[8], m[1] * m[5] - m[2] * m[4],
    m[5] * m[6] - m[3] * m[8], m[0] * m[8] - m[2] * m[6], m[2] * m[3] - m[0] * m[5],
    m[3] * m[7] - m[4] * m[6], m[1] * m[6] - m[0] * m[7], m[0] * m[4] - m[1] * m[3]];
}
function mulmm(a, b) {
  const c = Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += a[3 * i + k] * b[3 * k + j]; c[3 * i + j] = s; }
  return c;
}
function mulmv(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
function basisToPoints(x1, y1, x2, y2, x3, y3, x4, y4) {
  const m = [x1, x2, x3, y1, y2, y3, 1, 1, 1];
  const v = mulmv(adj(m), [x4, y4, 1]);
  return mulmm(m, [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]]);
}
function homography(w, h, q) { // q = [tl, tr, bl, br] screen px
  const s = basisToPoints(0, 0, w, 0, 0, h, w, h);
  const d = basisToPoints(q[0].x, q[0].y, q[1].x, q[1].y, q[2].x, q[2].y, q[3].x, q[3].y);
  const t = mulmm(d, adj(s));
  for (let i = 0; i < 9; i++) t[i] /= t[8];
  return [t[0], t[3], 0, t[6], t[1], t[4], 0, t[7], 0, 0, 1, 0, t[2], t[5], 0, t[8]];
}

const links = new Set();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();
let hooked = false;

function update() {
  const cam = engine.camera;
  const { w: vw, h: vh } = engine.size;
  cam.updateMatrixWorld(true); // updaters run before render; make sure this frame's pose is used
  for (const L of links) {
    let show = L.visible ? !!L.visible() : true;
    const quad = [];
    if (show) {
      L.mesh.updateWorldMatrix(true, false);
      // facing test
      _n.set(0, 0, 1).transformDirection(L.mesh.matrixWorld);
      _c.setFromMatrixPosition(L.mesh.matrixWorld).sub(cam.position);
      if (_n.dot(_c) >= -0.02) show = false;
    }
    if (show) {
      for (const [lx, ly] of L.corners) {
        _v.set(lx, ly, 0).applyMatrix4(L.mesh.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        if (_v.z > -cam.near) { show = false; break; } // behind the camera
        _v.applyMatrix4(cam.projectionMatrix);
        quad.push({ x: (_v.x * 0.5 + 0.5) * vw, y: (-_v.y * 0.5 + 0.5) * vh });
      }
    }
    if (show !== L.shown) {
      L.shown = show;
      L.el.style.visibility = show ? 'visible' : 'hidden';
      L.onVisible?.(show);
    }
    if (!show) continue;
    const m = homography(L.w, L.h, quad);
    const css = `matrix3d(${m.map((x) => (Math.abs(x) < 1e-10 ? 0 : +x.toFixed(10))).join(',')})`;
    if (css !== L.css) { L.el.style.transform = css; L.css = css; }
    // approximate on-screen scale, handy for callers that want to adapt (e.g. hide tiny text)
    L.scale = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y) / L.w;
  }
}

export const domScreen = {
  attach(el, mesh, { width = 1024, height = 768, visible, onVisible } = {}) {
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    const L = {
      el, mesh, w: width, h: height, visible, onVisible, shown: null, css: '', scale: 1,
      corners: [[bb.min.x, bb.max.y], [bb.max.x, bb.max.y], [bb.min.x, bb.min.y], [bb.max.x, bb.min.y]],
      setSize(w, h) { L.w = w; L.h = h; el.style.width = w + 'px'; el.style.height = h + 'px'; L.css = ''; },
      detach() { links.delete(L); },
    };
    Object.assign(el.style, { position: 'fixed', left: '0', top: '0', transformOrigin: '0 0', width: width + 'px', height: height + 'px', willChange: 'transform' });
    links.add(L);
    if (!hooked) { hooked = true; engine.onUpdate(update); }
    return L;
  },
};
