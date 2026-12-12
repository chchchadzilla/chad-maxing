// Interaction registry: make any Object3D hoverable / clickable / draggable.
//
//   interact.add(object3D, {
//     id: 'stapler',                 // unique, used for debugging + tests (window.__interact.click('stapler'))
//     label: 'Stapler',              // tooltip title
//     hint: 'Click to staple',       // tooltip second line (optional; may be a function returning a string)
//     cursor: 'pointer',             // css cursor while hovered
//     onClick(e) {},                 // e = { object, point, uv, hit, event }
//     onHover(isOver, e) {},
//     onDown(e) {}, onDrag(e) {}, onUp(e) {},   // drag: e also has { dx, dy (px since last), hitting (bool) }; uv/point valid when hitting
//     enabled: () => true,           // optional gate
//     always: false,                 // true = usable even before the visitor has entered the room
//     touchScroll: false,            // true = a finger starting here still scrolls the page (for big look-drag surfaces)
//     highlight: [meshes] | false,   // what gets the gold hover outline (default: the object itself)
//   })
//   -> returns a handle { remove(), spec }
//
// Rules: anything the visitor can plausibly touch should be registered. Keep handlers short and delegate to your own API.
import * as THREE from 'three';
import { engine } from './engine.js';
import { bus, state } from './bus.js';

const items = new Map(); // root Object3D -> spec
const roots = [];
const raycaster = new THREE.Raycaster();
raycaster.layers.enableAll();
const ndc = new THREE.Vector2();
let hovered = null;      // spec
let dragging = null;     // { spec, lastX, lastY, moved }
let downAt = null;
let pointer = { x: 0, y: 0, inside: false, dirty: false, event: null };
let tooltipEl = null;
let lookDrag = null;
let enabled = true;

function isUiTarget(t) {
  return !!(t && t.closest && t.closest('[data-ui]'));
}

function findSpec(obj) {
  for (let o = obj; o; o = o.parent) { const s = items.get(o); if (s) return s; }
  return null;
}

function pick(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, engine.camera);
  const hits = raycaster.intersectObjects(roots, true);
  for (const hit of hits) {
    if (!hit.object.visible) continue;
    let vis = true;
    for (let o = hit.object; o; o = o.parent) if (!o.visible) { vis = false; break; }
    if (!vis) continue;
    const spec = findSpec(hit.object);
    if (!spec) continue;
    if (!state.entered && !spec.always) continue;
    if (spec.enabled && !spec.enabled()) continue;
    return { spec, hit };
  }
  return null;
}

function evt(spec, hit, event, extra) {
  return { object: spec.object, point: hit ? hit.point.clone() : null, uv: hit && hit.uv ? hit.uv.clone() : null, hit, event, ...extra };
}

function setHovered(next, hit, event) {
  if (hovered === next) return;
  if (hovered) { try { hovered.onHover?.(false, evt(hovered, null, event)); } catch (e) { console.error(e); } }
  hovered = next;
  if (next) {
    try { next.onHover?.(true, evt(next, hit, event)); } catch (e) { console.error(e); }
    const hl = next.highlight === false ? [] : (next.highlight || [next.object]);
    engine.setHover(hl);
    document.body.style.cursor = next.cursor || 'pointer';
  } else {
    engine.setHover([]);
    document.body.style.cursor = '';
  }
  updateTooltip();
  bus.emit('hover', next ? next.id : null);
}

function updateTooltip() {
  if (!tooltipEl) return;
  if (hovered && hovered.label && !dragging) {
    const hint = typeof hovered.hint === 'function' ? hovered.hint() : hovered.hint;
    tooltipEl.innerHTML = `<b></b>${hint ? '<span></span>' : ''}`;
    tooltipEl.firstChild.textContent = hovered.label;
    if (hint) tooltipEl.lastChild.textContent = hint;
    tooltipEl.classList.add('on');
  } else tooltipEl.classList.remove('on');
}

function moveTooltip() {
  if (!tooltipEl) return;
  const pad = 18, w = tooltipEl.offsetWidth, h = tooltipEl.offsetHeight;
  let x = pointer.x + pad, y = pointer.y + pad;
  if (x + w > innerWidth - 8) x = pointer.x - w - pad;
  if (y + h > innerHeight - 8) y = pointer.y - h - pad;
  tooltipEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function onMove(e) {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.event = e;
  pointer.inside = !isUiTarget(e.target);
  pointer.dirty = true;
  bus.emit('pointer', e.clientX / innerWidth, e.clientY / innerHeight, e);
  if (dragging) {
    const dx = e.clientX - dragging.lastX, dy = e.clientY - dragging.lastY;
    dragging.lastX = e.clientX; dragging.lastY = e.clientY;
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) dragging.moved = true;
    if (dragging.spec.onDrag) {
      const res = pick(e.clientX, e.clientY);
      const hitting = !!(res && res.spec === dragging.spec);
      try { dragging.spec.onDrag(evt(dragging.spec, hitting ? res.hit : null, e, { dx, dy, hitting })); } catch (err) { console.error(err); }
    }
  } else if (lookDrag) {
    const dx = e.clientX - lookDrag.x, dy = e.clientY - lookDrag.y;
    lookDrag.x = e.clientX; lookDrag.y = e.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 0) bus.emit('lookdrag', dx, dy);
  }
}

function onDown(e) {
  if (!enabled || isUiTarget(e.target) || e.button !== 0) return;
  downAt = { x: e.clientX, y: e.clientY };
  const res = pick(e.clientX, e.clientY);
  if (res) {
    // A finger that lands on a press-only prop, or on one that opts out (touchScroll), may still scroll the page:
    // only a real drag target stops the scroll under a touch.
    const hold = e.pointerType === 'touch' ? !!(res.spec.onDrag && !res.spec.touchScroll) : !!(res.spec.onDrag || res.spec.onDown);
    dragging = { spec: res.spec, lastX: e.clientX, lastY: e.clientY, moved: false, hold };
    if (hold) bus.emit('scroll:hold', true);
    try { res.spec.onDown?.(evt(res.spec, res.hit, e)); } catch (err) { console.error(err); }
    updateTooltip();
  } else if (e.pointerType === 'mouse') {
    lookDrag = { x: e.clientX, y: e.clientY };
    document.body.classList.add('is-looking');
  }
}

function onUp(e) {
  if (dragging) {
    const { spec, moved, hold } = dragging;
    dragging = null;
    if (hold) bus.emit('scroll:hold', false);
    const res = pick(e.clientX, e.clientY);
    const hit = res && res.spec === spec ? res.hit : null;
    try { spec.onUp?.(evt(spec, hit, e)); } catch (err) { console.error(err); }
    if (e.type !== 'pointercancel' && !moved && hit && !isUiTarget(e.target)) {     // a press the browser took over for scrolling is not a click
      try { spec.onClick?.(evt(spec, hit, e)); } catch (err) { console.error(err); }
      bus.emit('interact', spec.id);
    }
    updateTooltip();
  }
  if (lookDrag) { lookDrag = null; document.body.classList.remove('is-looking'); bus.emit('lookdrag:end'); }
  downAt = null;
  // a finger that has lifted is not hovering anything: drop the outline and the tooltip it left behind
  if (e.pointerType && e.pointerType !== 'mouse') { pointer.inside = false; if (hovered) setHovered(null, null, e); }
}

export const interact = {
  init({ tooltip } = {}) {
    tooltipEl = tooltip || null;
    addEventListener('pointermove', onMove, { passive: true });
    // a card that opens under a still mouse covers the room: drop the hover and its tooltip until the pointer moves again
    bus.on('modal', (on) => { if (on) { pointer.inside = false; if (hovered) setHovered(null, null, pointer.event); } });
    addEventListener('pointerdown', onDown);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
    addEventListener('blur', () => {       // alt-tab mid-drag: let go of the prop and of the scroll hold
      if (dragging) { const d = dragging; dragging = null; if (d.hold) bus.emit('scroll:hold', false); try { d.spec.onUp?.(evt(d.spec, null, pointer.event)); } catch (err) { console.error(err); } }
      if (lookDrag) { lookDrag = null; document.body.classList.remove('is-looking'); bus.emit('lookdrag:end'); }
    });
    engine.onUpdate(() => {
      // re-pick every frame the pointer is over the scene: the camera moves under a still mouse while scrolling
      if (dragging) return;
      if (!enabled || !pointer.inside || lookDrag) { if (hovered) setHovered(null, null, pointer.event); return; }
      const res = pick(pointer.x, pointer.y);
      setHovered(res ? res.spec : null, res ? res.hit : null, pointer.event);
      if (hovered) moveTooltip();
    });
    return this;
  },

  add(object, spec = {}) {
    const s = { cursor: 'pointer', ...spec, object };
    if (!s.id) s.id = object.name || `obj${items.size}`;
    items.set(object, s);
    roots.push(object);
    return { spec: s, remove: () => interact.remove(object) };
  },

  remove(object) {
    const s = items.get(object);
    if (!s) return;
    items.delete(object);
    const i = roots.indexOf(object);
    if (i >= 0) roots.splice(i, 1);
    if (hovered === s) setHovered(null);
  },

  setEnabled(v) { enabled = v; if (!v) setHovered(null); },
  get hoveredId() { return hovered ? hovered.id : null; },
  ids() { return [...items.values()].map((s) => s.id); },
  get(id) { return [...items.values()].find((s) => s.id === id) || null; },
  /** Every registered object plus every explicit highlight mesh (core/bake.js never folds these away). */
  objects() { const out = []; for (const s of items.values()) { out.push(s.object); if (Array.isArray(s.highlight)) out.push(...s.highlight); } return out; },

  /** Test hook: trigger an item's onClick without a pointer (uv/point are null unless provided). */
  click(id, extra = {}) {
    const s = interact.get(id);
    if (!s) return false;
    s.onClick?.({ object: s.object, point: null, uv: null, hit: null, event: null, ...extra });
    bus.emit('interact', s.id);
    return true;
  },
};

if (typeof window !== 'undefined') window.__interact = interact;
