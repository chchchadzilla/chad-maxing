// HUD + overlays (DOM). Everything here lives under elements marked [data-ui] so the 3D interaction layer ignores it.
//
//   ui.toast('Stapled!')
//   ui.showProject('CK-007')            cartoon dossier card for one work (shared by whiteboard, TV, HUD index)
//   ui.showIndex()                      searchable list of all works
//   ui.panel({ id, title, content })    small floating card for object controls (LED colours, TV remote...) -> { el, body, close() }
//   ui.setHint('text')                  bottom-centre hint line ('' hides)
import { bus, state } from './bus.js';
import { STATIONS } from './layout.js';
import { DB, PROJECTS, CATEGORIES, byId } from '../../data/projects.js';

const $ = (sel, root = document) => root.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; } }   // custom properties need setProperty
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
export { h };

let hud, overlays, toastBox, hintEl, navEl, modal = null, scrollApi = null;
const panels = new Map();
const open = new Set();          // every open ui.panel (with or without an id)
bus.on('station', (s) => { for (const p of [...open]) if (p.station && p.station !== s) p.close(); });
bus.on('os:active', (on) => { if (on) for (const p of [...open]) p.close(); });

function statusClass(s) {
  if (/Production|Live/.test(s)) return 'live';
  if (/Open-Source/.test(s)) return 'oss';
  if (/Prototype|Spec|Sandbox|Staging/.test(s)) return 'proto';
  return 'internal';
}

// --- modal focus: the card is the only thing a keyboard can reach while it is open, and focus goes back where it was
let lastFocus = null;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const setInert = (on) => { for (const el of [hud, $('#os-layer')]) if (el) el.inert = on; };
function trapTab(e) {
  if (e.key !== 'Tab' || !modal) return;
  const f = [...modal.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1], a = document.activeElement;
  if (e.shiftKey && (a === first || !modal.contains(a))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (a === last || !modal.contains(a))) { e.preventDefault(); first.focus(); }
}

function closeModal() {
  if (!modal) return;
  const m = modal; modal = null;
  setInert(false);
  const back = lastFocus; lastFocus = null;
  if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true });
  m.classList.remove('on');
  setTimeout(() => m.remove(), 260);
  bus.emit('scroll:hold', false);
  bus.emit('modal', false);
}

function openModal(content, cls = '') {
  const key = modal ? document.activeElement?.dataset?.focusKey : null;      // "next" stays on Next when the card is rebuilt
  if (!modal) lastFocus = document.activeElement;
  if (modal) { modal.remove(); modal = null; bus.emit('scroll:hold', false); }
  const wrap = h('div', { class: `modal ${cls}`, 'data-ui': true, 'data-lenis-prevent': true, role: 'dialog', 'aria-modal': 'true',
    onpointerdown: (e) => { if (e.target === wrap) closeModal(); }, onkeydown: trapTab }, content);
  overlays.append(wrap);
  modal = wrap;
  const title = wrap.querySelector('h2');
  if (title) { title.id = 'modal-title'; wrap.setAttribute('aria-labelledby', 'modal-title'); }
  setInert(true);
  ((key && wrap.querySelector(`[data-focus-key="${key}"]`)) || wrap.querySelector('.card-x'))?.focus({ preventScroll: true });
  requestAnimationFrame(() => wrap.classList.add('on'));
  bus.emit('scroll:hold', true);
  bus.emit('modal', true);
  return wrap;
}

function projectCard(p) {
  const siblings = PROJECTS.filter((x) => x.category === p.category);
  const i = siblings.indexOf(p);
  const prev = siblings[(i - 1 + siblings.length) % siblings.length], next = siblings[(i + 1) % siblings.length];
  return h('article', { class: 'toon-card project-card', style: { '--accent': p.color } },
    h('button', { class: 'card-x', 'aria-label': 'Close', onclick: closeModal, text: '×' }),
    h('header', {},
      h('div', { class: 'pc-stamp' }, h('span', { text: p.id }), h('i', { class: `st ${statusClass(p.status)}`, text: p.status })),
      h('h2', { text: p.name }),
      h('p', { class: 'pc-meta' }, h('b', { text: p.category }), ' · ', p.type, ' · ', p.origin)),
    h('p', { class: 'pc-desc', text: p.desc }),
    p.metrics && h('p', { class: 'pc-receipt' }, h('span', { text: 'Receipts' }), p.metrics),
    h('ul', { class: 'pc-stack' }, p.stack.map((s) => h('li', { text: s }))),
    h('footer', {},
      h('div', { class: 'pc-links' },
        p.links.map((l) => h('a', { class: 'btn', href: l.url, target: '_blank', rel: 'noopener noreferrer', text: `${l.label} ↗` })),
        h('button', { class: 'btn ghost open-pc', onclick: () => { closeModal(); bus.emit('os:open-project', p.id); scrollApi?.goTo('computer'); }, text: 'Open on the PC' })),
      h('div', { class: 'pc-nav' },
        h('button', { class: 'btn ghost', 'data-focus-key': 'prev', onclick: () => ui.showProject(prev.id), 'aria-label': 'Previous in category', text: '‹' }),
        h('span', { text: `${i + 1} / ${siblings.length}` }),
        h('button', { class: 'btn ghost', 'data-focus-key': 'next', onclick: () => ui.showProject(next.id), 'aria-label': 'Next in category', text: '›' }))));
}

function indexView() {
  const list = h('div', { class: 'ix-list' });
  const count = h('span', { class: 'ix-count' });
  const render = (q = '') => {
    q = q.trim().toLowerCase();
    list.textContent = '';
    let shown = 0;
    for (const c of CATEGORIES) {
      const rows = PROJECTS.filter((p) => p.category === c.name && (!q || `${p.name} ${p.desc} ${p.stack.join(' ')} ${p.type} ${p.status} ${p.id}`.toLowerCase().includes(q)));
      if (!rows.length) continue;
      shown += rows.length;
      list.append(h('section', { style: { '--accent': c.color } },
        h('h3', {}, c.name, h('em', { text: rows.length })),
        h('ul', {}, rows.map((p) => h('li', {},
          h('button', { onclick: () => ui.showProject(p.id) },
            h('b', { text: p.name }), h('span', { text: p.type }), h('i', { class: `st ${statusClass(p.status)}`, text: p.status.split(' / ')[0] })))))));
    }
    count.textContent = `${shown} of ${DB.total}`;
  };
  render();
  const input = h('input', { type: 'search', placeholder: 'Search 105 works…', 'aria-label': 'Search works', oninput: (e) => render(e.target.value) });
  setTimeout(() => input.focus({ preventScroll: true }), 80);
  return h('article', { class: 'toon-card index-card' },
    h('button', { class: 'card-x', 'aria-label': 'Close', onclick: closeModal, text: '×' }),
    h('header', {}, h('h2', { text: 'Everything Chad has built' }), h('div', { class: 'ix-tools' }, input, count, h('a', { class: 'ix-plain', href: './works/', text: 'Plain page' }))),
    list);
}

export const ui = {
  h,
  init({ scroll } = {}) {
    scrollApi = scroll || null;
    hud = $('#hud'); overlays = $('#overlays');
    toastBox = h('div', { class: 'toasts', 'aria-live': 'polite' });
    hintEl = h('div', { class: 'hint' });
    hud.append(toastBox, hintEl);

    // station nav
    navEl = h('nav', { class: 'stations', 'data-ui': true, 'aria-label': 'Stations' },
      STATIONS.map((s) => h('button', { 'data-station': s.id, onclick: () => scrollApi?.goTo(s.id), title: s.label }, h('i'), h('span', { text: s.label }))));
    hud.append(navEl);
    const mark = (id) => navEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.station === id));
    bus.on('station', mark); mark(state.station);

    addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal) { e.stopPropagation(); closeModal(); } }, true);
    return this;
  },

  toast(text, { ms = 2600 } = {}) {
    if (!toastBox) return;
    const t = h('div', { class: 'toast', text });
    toastBox.append(t);
    requestAnimationFrame(() => t.classList.add('on'));
    setTimeout(() => { t.classList.remove('on'); setTimeout(() => t.remove(), 300); }, ms);
  },

  setHint(text) {
    if (!hintEl) return;
    if (hintEl.textContent !== (text || '')) hintEl.textContent = text || '';
    hintEl.classList.toggle('on', !!text);
  },

  showProject(idOrProject) {
    const p = typeof idOrProject === 'string' ? byId[idOrProject] : idOrProject;
    if (!p) return;
    openModal(projectCard(p));
    bus.emit('project:view', p.id);
  },
  showIndex() { openModal(indexView(), 'wide'); },
  closeModal,
  get modalOpen() { return !!modal; },

  /**
   * Floating control card. Reuses the panel if `id` is already open (returns the existing one).
   * opts: { id, title, content: HTMLElement | string, className, x, y (px; default bottom-left corner), onClose,
   *         station: close by itself when the visitor leaves this station (controls that only make sense there) }
   * Every panel closes when the visitor sits down at the PC. A panel opened at the default spot while another is
   * already there lands beside it (above it when there is no room) instead of on top of it.
   */
  panel({ id, title = '', content, className = '', x, y, onClose, station } = {}) {
    if (id && panels.has(id)) return panels.get(id);
    const body = h('div', { class: 'panel-body' });
    if (typeof content === 'string') body.innerHTML = content; else if (content) body.append(content);
    const el = h('section', { class: `toon-card panel ${className}`, 'data-ui': true, 'data-lenis-prevent': true },
      h('header', {}, h('b', { text: title }), h('button', { class: 'card-x', 'aria-label': 'Close', onclick: () => api.close(), text: '×' })), body);
    if (x != null) { el.style.left = `${x}px`; el.style.bottom = 'auto'; el.style.top = `${y ?? 80}px`; }
    const api = {
      el, body,
      close() { if (closed) return; closed = true; open.delete(api); if (id) panels.delete(id); el.classList.remove('on'); setTimeout(() => el.remove(), 220); onClose?.(); },
      station,
    };
    let closed = false;
    // drag by header
    const head = el.firstChild; let drag = null;
    head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; const r = el.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId); });
    head.addEventListener('pointermove', (e) => { if (!drag) return; el.style.left = `${Math.max(0, Math.min(innerWidth - 60, e.clientX - drag.dx))}px`; el.style.top = `${Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.dy))}px`; el.style.bottom = 'auto'; });
    head.addEventListener('pointerup', () => { drag = null; });
    hud.append(el);
    if (x == null && open.size) {           // do not land on a panel that is already at the default spot
      const mine = el.getBoundingClientRect();
      let left = mine.left, top = mine.top;
      for (const o of open) {
        const r = o.el.getBoundingClientRect();
        if (r.right <= left || r.left >= left + mine.width || r.bottom <= top || r.top >= top + mine.height) continue;
        if (r.right + 12 + mine.width <= innerWidth - 8) left = r.right + 12; else top = Math.max(8, r.top - 12 - mine.height);
      }
      if (left !== mine.left || top !== mine.top) { el.style.left = `${Math.round(left)}px`; el.style.top = `${Math.round(top)}px`; el.style.bottom = 'auto'; }
    }
    requestAnimationFrame(() => el.classList.add('on'));
    open.add(api);
    if (id) panels.set(id, api);
    return api;
  },
  closePanel(id) { panels.get(id)?.close(); },
};

if (typeof window !== 'undefined') window.__ui = ui;
