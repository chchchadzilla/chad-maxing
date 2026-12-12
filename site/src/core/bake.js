// Draw-call diet. Every mesh costs one draw call in the colour pass, one in the ink pass and one in the shadow pass,
// so a prop built from forty little boxes costs over a hundred calls a frame. bake() folds the static parts together
// after a module has finished building, without changing how anything looks.
//
//   bake(root, { keep, vc, interact })  ->  { before, after, vcMats }
//
// Rule it relies on: a Group is a rigid cluster. Groups may move, spin and hide as much as they like; a *Mesh* that is
// moved, hidden, re-materialed or given children on its own must be protected: pass it in `keep`, or set
// `userData.keep = true` on it or on any Group above it (the whole subtree is then left alone).
//
//   keep      Set of Object3D to leave exactly as they are (meshes, or groups whose whole subtree is left alone).
//   interact  the interact registry: every registered object and every highlight mesh is kept automatically.
//   vc        fold plain single-colour toon materials of a cluster into ONE vertex-coloured material (so a gnome made
//             of nine colours is one draw call). Only for materials whose colour never changes at runtime; flag a
//             material `userData.noVc = true` to opt it out. Pass a Map to own the shared materials (to tint them).
//   fold      Groups flagged `userData.fold = true` belong to their parent's cluster (they never move).
//
// Left alone always: transparent / invisible / colour-masked materials, instanced, skinned and morphing meshes, meshes
// with children, geometry with attributes other than position / normal / uv / color.
import * as THREE from 'three';
import { ramp } from './toon.js';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _n3 = new THREE.Matrix3(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color();
const KNOWN = new Set(['position', 'normal', 'uv', 'color']);
const sharedVc = new Map();

function vcSignature(mat) {
  if (!mat.isMeshToonMaterial || mat.userData.noVc) return null;
  if (mat.map || mat.emissiveMap || mat.alphaMap || mat.normalMap || mat.bumpMap || mat.lightMap || mat.aoMap) return null;
  if (mat.vertexColors || mat.transparent || mat.alphaTest > 0 || mat.opacity < 1 || !mat.depthWrite || !mat.depthTest) return null;
  if (mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0 && mat.emissiveIntensity > 0) return null;
  if (mat.polygonOffset || mat.wireframe || mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  return `${mat.gradientMap ? mat.gradientMap.uuid : 'none'}|${mat.side}|${mat.fog ? 1 : 0}`;
}

function vcMaterial(store, sig, like) {
  let m = store.get(sig);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: like.gradientMap || ramp(3), side: like.side });
    m.name = 'baked-vc';
    store.set(sig, m);
  }
  return m;
}

function mergeParts(container, parts, mode) {
  // mode: 'vc' (colour = material colour x geometry colour), 'color' (copy geometry colour), 'plain'
  let vCount = 0, iCount = 0, anyUv = false;
  const preps = parts.map((p) => {
    const g = p.mesh.geometry, idx = g.index, total = idx ? idx.count : g.attributes.position.count;
    const start = p.start, end = Math.min(total, p.start + p.count);
    const remap = new Int32Array(g.attributes.position.count).fill(-1), order = [];
    for (let i = start; i < end; i++) { const v = idx ? idx.getX(i) : i; if (remap[v] < 0) { remap[v] = order.length; order.push(v); } }
    vCount += order.length; iCount += end - start;
    if (g.attributes.uv) anyUv = true;
    return { p, g, idx, start, end, remap, order };
  });
  const P = new Float32Array(vCount * 3), N = new Float32Array(vCount * 3);
  const U = anyUv && mode !== 'vc' ? new Float32Array(vCount * 2) : null;
  const K = mode !== 'plain' ? new Float32Array(vCount * 3) : null;
  const I = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
  let vo = 0, io = 0;
  _inv.copy(container.matrixWorld).invert();
  for (const q of preps) {
    const mesh = q.p.mesh, pos = q.g.attributes.position, nor = q.g.attributes.normal, uv = q.g.attributes.uv, gc = q.g.attributes.color;
    _m.multiplyMatrices(_inv, mesh.matrixWorld); _n3.getNormalMatrix(_m);
    const flip = _m.determinant() < 0;
    for (let k = 0; k < q.order.length; k++) {
      const v = q.order[k], o = (vo + k) * 3;
      _v.fromBufferAttribute(pos, v).applyMatrix4(_m); P[o] = _v.x; P[o + 1] = _v.y; P[o + 2] = _v.z;
      if (nor) { _v.fromBufferAttribute(nor, v).applyMatrix3(_n3).normalize(); N[o] = _v.x; N[o + 1] = _v.y; N[o + 2] = _v.z; }
      if (K) {
        if (mode === 'vc') { _c.copy(q.p.mat.color); if (gc && q.p.mat.vertexColors) { _c.r *= gc.getX(v); _c.g *= gc.getY(v); _c.b *= gc.getZ(v); } }
        else if (gc) _c.setRGB(gc.getX(v), gc.getY(v), gc.getZ(v)); else _c.setRGB(1, 1, 1);
        K[o] = _c.r; K[o + 1] = _c.g; K[o + 2] = _c.b;
      }
      if (U && uv) { U[(vo + k) * 2] = uv.getX(v); U[(vo + k) * 2 + 1] = uv.getY(v); }
    }
    for (let i = q.start; i + 2 < q.end; i += 3) {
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
  geo.setIndex(new THREE.BufferAttribute(io === iCount ? I : I.slice(0, io), 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}

function countMeshes(root) { let n = 0; root.traverse((o) => { if (o.isMesh) n++; }); return n; }

export function bake(root, { keep = new Set(), vc = false, interact = null, minCaster = 0.024 } = {}) {
  root.updateMatrixWorld(true);
  const before = countMeshes(root);
  const vcStore = vc instanceof Map ? vc : sharedVc;
  const touch = new Set();
  if (interact?.objects) for (const o of interact.objects()) touch.add(o);
  const isKept = (m) => {
    if (touch.has(m)) return true;
    for (let a = m; a && a !== root.parent; a = a.parent) if (a.userData.keep || keep.has(a)) return true;
    return false;
  };

  const clusters = new Map(), meshParts = new Map(), vcSources = new Set();
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || m.isBatchedMesh || m.children.length || !m.visible) return;
    if (isKept(m)) return;
    const g = m.geometry;
    if (!g || !g.attributes.position || !g.attributes.normal || g.morphAttributes.position) return;
    for (const name in g.attributes) if (!KNOWN.has(name)) return;
    if (g.attributes.position.isInterleavedBufferAttribute) return;
    const multi = Array.isArray(m.material);
    if (multi && !g.groups.length) return;
    const ranges = multi ? g.groups.map((q) => ({ mat: m.material[q.materialIndex], start: q.start, count: q.count })) : [{ mat: m.material, start: 0, count: Infinity }];
    for (const r of ranges) if (!r.mat || r.mat.transparent || r.mat.colorWrite === false || !r.mat.visible || r.mat.isShaderMaterial) return;
    let c = m.parent;
    while (c !== root && c.userData.fold) c = c.parent;
    let buckets = clusters.get(c);
    if (!buckets) clusters.set(c, (buckets = new Map()));
    const mine = [];
    for (const r of ranges) {
      const sig = vc ? vcSignature(r.mat) : null;
      const key = `${sig ? 'vc:' + sig : r.mat.uuid}|${m.layers.mask}|${m.receiveShadow ? 1 : 0}|${m.renderOrder}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { sig, mat: r.mat, layers: m.layers.mask, receive: m.receiveShadow, order: m.renderOrder, parts: [], meshes: new Set() }));
      b.parts.push({ mesh: m, mat: r.mat, start: r.start, count: r.count });
      b.meshes.add(m);
      mine.push(b);
    }
    meshParts.set(m, mine);
  });
  // a mesh is only worth rebuilding if at least one of its buckets is shared with another mesh of its cluster
  const drop = [];
  for (const [m, mine] of meshParts) {
    if (mine.some((b) => b.meshes.size > 1)) drop.push(m);
    else for (const b of mine) { b.parts = b.parts.filter((p) => p.mesh !== m); b.meshes.delete(m); }
  }
  // tiny parts stay out of the shadow map (decided per source part, before they are folded together)
  const casts = (mesh) => {
    if (!mesh.castShadow) return false;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    return mesh.geometry.boundingSphere.radius * mesh.getWorldScale(_s).length() / Math.sqrt(3) >= minCaster;
  };
  for (const [c, buckets] of clusters) {
    for (const b of buckets.values()) {
      if (!b.parts.length) continue;
      const mode = b.sig ? 'vc' : b.mat.vertexColors ? 'color' : 'plain';
      const mesh = new THREE.Mesh(mergeParts(c, b.parts, mode), b.sig ? vcMaterial(vcStore, b.sig, b.mat) : b.mat);
      if (b.sig) for (const p of b.parts) vcSources.add(p.mat);
      mesh.name = 'baked';
      mesh.layers.mask = b.layers;
      mesh.renderOrder = b.order;
      mesh.castShadow = b.parts.some((p) => casts(p.mesh));
      mesh.receiveShadow = b.receive;
      c.add(mesh);
    }
  }
  // dev probe (devtools/qa/lead-probe.mjs sets this): folded meshes and vc source materials must never change again
  globalThis.__bakeLog?.push({ root: root.name, dropped: drop.map((m) => ({ mesh: m, parent: m.parent })), vcSources: [...vcSources] });
  const live = new Set();
  for (const m of drop) m.removeFromParent();
  root.traverse((m) => { if (m.isMesh) live.add(m.geometry); });
  for (const m of drop) if (!live.has(m.geometry)) m.geometry.dispose();
  root.updateMatrixWorld(true);
  root.traverse((m) => { if (m.isMesh && m.castShadow && m.name !== 'baked' && !casts(m)) m.castShadow = false; });
  return { before, after: countMeshes(root), vcMats: vcStore };
}
