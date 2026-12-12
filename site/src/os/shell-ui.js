// Chadows 95 shell: desktop (wallpaper, icons), taskbar (Start, task buttons, tray), Start menu, tooltips, plus
// the small built-in dialogs that belong to the shell (Shut Down, Taskbar Properties, Find a Work, Date/Time).
//
//   os.shell.refresh()                         rebuild the desktop icons
//   os.shell.toggleStart() / closePopups()
//   os.shell.tray.add({ id, icon, tip, onClick, onDblClick, menu }) → { remove(), setIcon(name), setTip(text) }
//   os.shell.wallpapers() / wallpaperUrl(id) / patterns() / patternUrl(id)      (used by Display Properties)
//   os.shell.applets                            built-in Control Panel applets [{ id, name, icon, tip, open }]
//   os.shell.shutdownDialog() / taskbarProperties() / findWorks(query?) / dateTime()
//   os.ui                                       tiny control kit: button, check, radio, select, slider, spin, tabs, group
//
// Any element with data-tip="text" gets a Chadows tooltip. `.w95-tabs` switch pages on click without app code, and a
// `.w95-splitter` inside `.w95-hsplit` is draggable.
import { wallpaperArt } from './icons.js';

const DESK_DIR = 'C:\\Chadows\\Desktop';
const CELL_W = 76, CELL_H = 74, ORG_X = 1, ORG_Y = 3, TASKBAR_H = 28;
const PATTERNS = {
  bricks: [0xff, 0x80, 0x80, 0x80, 0xff, 0x08, 0x08, 0x08], checker: [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55],
  dots: [0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00, 0x80], diagonal: [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80],
  pinstripe: [0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88, 0x88], waffle: [0xff, 0x88, 0x88, 0x88, 0xff, 0x88, 0x88, 0x88],
  scales: [0x80, 0x80, 0x41, 0x3e, 0x08, 0x08, 0x14, 0xe3], 'tiny pawns': [0x18, 0x3c, 0x18, 0x3c, 0x18, 0x3c, 0x7e, 0x00],
};
const cap = (s) => s.replace(/(^|\s)\S/g, (c) => c.toUpperCase());

export function createShell(os, ctx) {
  const h = os.h, S = os.settings, L = os.layers, fs = os.fs;
  const click = () => os.sound.play('click');

  // ===============================================================================================================
  // control kit (os.ui)
  // ===============================================================================================================
  const ui = {
    button(label, onclick, { def = false, cls = '', tip = null, disabled = false } = {}) {
      return h('button', { class: `w95-btn${def ? ' default' : ''}${cls ? ' ' + cls : ''}`, type: 'button', onclick, 'data-tip': tip, disabled }, label);
    },
    check(label, checked, onchange) {
      const input = h('input', { type: 'checkbox' }); input.checked = !!checked;
      if (onchange) input.addEventListener('change', () => { click(); onchange(input.checked); });
      const el = h('label', { class: 'w95-check' }, input, h('span', { text: label })); el.input = input; return el;
    },
    radio(name, value, label, checked, onchange) {
      const input = h('input', { type: 'radio', name, value }); input.checked = !!checked;
      if (onchange) input.addEventListener('change', () => { if (input.checked) { click(); onchange(value); } });
      const el = h('label', { class: 'w95-radio' }, input, h('span', { text: label })); el.input = input; return el;
    },
    select(options, value, onchange, attrs = {}) {
      const el = h('select', { class: 'w95-select', ...attrs }, options.map((o) => { const v = typeof o === 'string' ? { value: o, label: o } : o; return h('option', { value: v.value, text: v.label }); }));
      el.value = value; if (onchange) el.addEventListener('change', () => onchange(el.value)); return el;
    },
    slider({ min = 0, max = 100, step = 1, value = 0, vertical = false, oninput, onchange, style } = {}) {
      const el = h('input', { type: 'range', class: 'w95-slider' + (vertical ? ' vertical' : ''), min, max, step, style });
      el.value = value;
      if (oninput) el.addEventListener('input', () => oninput(Number(el.value)));
      if (onchange) el.addEventListener('change', () => onchange(Number(el.value)));
      return el;
    },
    spin({ min = 0, max = 99, value = 0, onchange } = {}) {
      const input = h('input', { class: 'w95-input', type: 'text', inputmode: 'numeric', value: String(value) });
      const set = (v, fire = true) => { v = Math.max(min, Math.min(max, Math.round(Number(v)) || min)); input.value = String(v); if (fire) onchange?.(v); };
      input.addEventListener('change', () => set(input.value));
      const el = h('span', { class: 'w95-spin' }, input, h('span', {},
        h('button', { type: 'button', tabindex: '-1', onclick: () => { click(); set(Number(input.value) + 1); } }),
        h('button', { type: 'button', tabindex: '-1', onclick: () => { click(); set(Number(input.value) - 1); } })));
      el.input = input; el.set = (v) => set(v, false); return el;
    },
    group(legend, ...kids) { return h('fieldset', { class: 'w95-group' }, h('legend', { text: legend }), kids); },
    /** Scroll `box` (never the page) so `row` is visible. Use this instead of scrollIntoView(), which can drag the whole site along. */
    reveal(row, box = row?.parentElement) {
      if (!row || !box) return;
      const top = row.offsetTop - box.clientTop, bottom = top + row.offsetHeight;
      if (top < box.scrollTop) box.scrollTop = Math.max(0, top - 2); else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + 2;
    },
    /**
     * Single-select list box. items: [{ value, label, icon?, tip?, cells?: [text…] }]
     * list(items, { value, onSelect(item, i), onOpen(item, i), style, cls }) → .w95-list element with
     *   .items   .index   .value   .select(value, fire?)   .setItems(items, keepValue?)
     */
    list(items, { value = null, onSelect, onOpen, style, cls = '' } = {}) {
      const el = h('div', { class: 'w95-list' + (cls ? ' ' + cls : ''), tabindex: '0', style });
      let rows = [], cur = -1;
      const setCur = (i, fire = true) => {
        if (!rows.length) { cur = -1; return; }
        const n = Math.max(0, Math.min(rows.length - 1, i));
        if (n === cur) return;
        rows[cur]?.classList.remove('sel'); cur = n; rows[cur].classList.add('sel'); ui.reveal(rows[cur], el);
        if (fire) onSelect?.(el.items[cur], cur);
      };
      el.setItems = (list, keep = el.value) => {
        el.items = list || []; el.textContent = ''; cur = -1;
        rows = el.items.map((it, i) => {
          const row = h('div', { class: 'w95-row', 'data-tip': it.tip },
            it.icon ? h('img', { alt: '', draggable: 'false', width: 16, height: 16, src: os.icons.url(it.icon, 16) }) : null,
            h('span', { class: it.cells ? 'w95-cell-main' : '', text: it.label }), (it.cells || []).map((c) => h('span', { class: 'w95-cell', text: c })));
          row.addEventListener('pointerdown', () => setCur(i));
          row.addEventListener('dblclick', () => onOpen?.(el.items[i], i));
          el.append(row); return row;
        });
        const k = el.items.findIndex((it) => it.value === keep); if (k >= 0) setCur(k, false);
      };
      el.select = (v, fire = false) => { const k = el.items.findIndex((it) => it.value === v); if (k >= 0) setCur(k, fire); };
      Object.defineProperty(el, 'value', { get: () => (cur >= 0 ? el.items[cur]?.value : null) });
      Object.defineProperty(el, 'index', { get: () => cur });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); setCur(cur + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); setCur(cur - 1); }
        else if (e.key === 'Home') { e.preventDefault(); setCur(0); } else if (e.key === 'End') { e.preventDefault(); setCur(rows.length - 1); }
        else if (e.key === 'PageDown') { e.preventDefault(); setCur(cur + 6); } else if (e.key === 'PageUp') { e.preventDefault(); setCur(cur - 6); }
        else if (e.key === 'Enter' && cur >= 0 && onOpen) { e.preventDefault(); e.stopPropagation(); onOpen(el.items[cur], cur); }
        else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          const ch = e.key.toLowerCase();
          for (let k = 1; k <= rows.length; k++) { const i = (cur + k) % rows.length; if (String(el.items[i].label).toLowerCase().startsWith(ch)) { setCur(i); break; } }
        }
      });
      el.setItems(items, value);
      return el;
    },
    /** tabs([{ label, content }], { index, onChange }) → .w95-tabs element (also has .select(i)) */
    tabs(defs, { index = 0, onChange, pageStyle } = {}) {
      const tabs = defs.map((d, i) => h('button', { class: 'w95-tab' + (i === index ? ' sel' : ''), type: 'button', text: d.label }));
      const pages = defs.map((d, i) => h('div', { class: 'w95-tabpage', hidden: i !== index, style: pageStyle }, d.content));
      const el = h('div', { class: 'w95-tabs' }, tabs, pages);
      if (onChange) el.addEventListener('w95-tabchange', (e) => onChange(e.detail.index));
      el.select = (i) => selectTab(tabs[i]);
      return el;
    },
  };

  function selectTab(tab, quiet = false) {
    const box = tab?.parentElement; if (!box || !box.classList.contains('w95-tabs') || tab.classList.contains('sel')) return;
    const tabs = [...box.children].filter((c) => c.classList.contains('w95-tab')), pages = [...box.children].filter((c) => c.classList.contains('w95-tabpage'));
    const idx = tabs.indexOf(tab);
    tabs.forEach((t, i) => t.classList.toggle('sel', i === idx)); pages.forEach((p, i) => { p.hidden = i !== idx; });
    if (!quiet) click();
    box.dispatchEvent(new CustomEvent('w95-tabchange', { detail: { index: idx }, bubbles: true }));
  }
  os.root.addEventListener('click', (e) => { const tab = e.target.closest?.('.w95-tab'); if (tab && !tab.dataset.manual) selectTab(tab); });
  os.root.addEventListener('keydown', (e) => {
    const tab = e.target.closest?.('.w95-tab'); if (!tab || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    const tabs = [...tab.parentElement.children].filter((c) => c.classList.contains('w95-tab')); const n = tabs[(tabs.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    e.preventDefault(); selectTab(n); n.focus();
  });
  os.root.addEventListener('pointerdown', (e) => { // draggable splitters
    const sp = e.target.closest?.('.w95-splitter'); const pane = sp?.previousElementSibling; if (!sp || !pane || e.button !== 0) return;
    e.preventDefault(); try { sp.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const x0 = os.toLocal(e).x, w0 = pane.offsetWidth; const max = sp.parentElement.clientWidth - 60;
    const move = (ev) => { const w = Math.max(40, Math.min(max, w0 + os.toLocal(ev).x - x0)); pane.style.flex = `0 0 ${w}px`; pane.style.width = w + 'px'; };
    const up = () => { sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up);
  });

  // ===============================================================================================================
  // tooltips
  // ===============================================================================================================
  let tipEl = null, tipTimer = 0, tipFor = null, lastPtr = { x: 0, y: 0 };
  const hideTip = () => { clearTimeout(tipTimer); tipEl?.remove(); tipEl = null; tipFor = null; };
  os.root.addEventListener('pointermove', (e) => { lastPtr = e; }, { passive: true });
  os.root.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el === tipFor) return;
    hideTip(); if (!el || !el.dataset.tip) return;
    tipFor = el;
    tipTimer = setTimeout(() => {
      if (!el.isConnected || !el.dataset.tip) return;
      tipEl = h('div', { class: 'w95-tooltip', text: el.dataset.tip }); L.menus.append(tipEl);
      const p = os.toLocal(lastPtr); const w = tipEl.offsetWidth, hh = tipEl.offsetHeight;
      let x = p.x + 2, y = p.y + 20; if (x + w > os.width - 2) x = os.width - w - 2; if (y + hh > os.height - 2) y = p.y - hh - 6;
      tipEl.style.left = Math.max(0, Math.round(x)) + 'px'; tipEl.style.top = Math.max(0, Math.round(y)) + 'px';
    }, 600);
  });
  os.root.addEventListener('pointerout', (e) => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); });
  os.root.addEventListener('pointerdown', hideTip, true);

  // ===============================================================================================================
  // wallpaper + patterns
  // ===============================================================================================================
  const pattern = h('div', { class: 'os-pattern' }), wallpaper = h('div', { class: 'os-wallpaper' }), iconLayer = h('div', { class: 'os-icons' });
  L.desktop.append(pattern, wallpaper, iconLayer);
  const artCache = new Map();
  const BUILTIN_WALLPAPERS = [
    { id: 'none', name: '(None)' },
    { id: 'chadows', name: 'Chadows 95', art: true, mode: 'center' },
    { id: 'office', name: 'The Office', url: 'assets/img/fortuity-office.jpg', mode: 'stretch' },
    { id: 'film', name: 'Tuity Film Still', url: 'assets/video/tuity-poster.jpg', mode: 'stretch' },
    { id: 'pawns', name: 'Golden Pawns', art: true, mode: 'tile' },
    { id: 'blueprint', name: 'Blueprint', art: true, mode: 'tile' },
    { id: 'boardroom', name: 'Boardroom Floor', art: true, mode: 'tile' },
  ];
  function wallpapers() {
    const out = [...BUILTIN_WALLPAPERS];
    for (const dir of ['C:\\Chadows\\Wallpaper', 'D:\\Wallpaper', 'D:\\Wallpapers']) {
      try { if (!fs.isDir(dir)) continue; for (const en of fs.list(dir)) if (en.type === 'file' && en.meta?.url && /^(jpe?g|png|bmp|gif|webp)$/.test(en.ext)) out.push({ id: 'fs:' + en.path, name: en.name.replace(/\.[^.]+$/, ''), url: en.meta.url, mode: 'stretch' }); } catch { /* drive not there */ }
    }
    return out;
  }
  function wallpaperUrl(id) {
    if (!id || id === 'none') return null;
    const def = wallpapers().find((w) => w.id === id);
    if (!def && /^fs:/.test(id)) { // any picture on the virtual drives (Display Properties > Browse…)
      try { const st = fs.stat(id.slice(3)); return st?.type === 'file' && st.meta?.url ? os.assetUrl(st.meta.url) : null; } catch { return null; }
    }
    if (!def) return /[./]/.test(id) ? os.assetUrl(id) : null;
    if (def.art) { if (!artCache.has(id)) artCache.set(id, wallpaperArt(id, { works: (ctx.PROJECTS || []).length }).toDataURL()); return artCache.get(id); }
    return os.assetUrl(def.url);
  }
  function patternUrl(id, color = '#000000') {
    const bits = PATTERNS[id]; if (!bits) return null;
    const key = `pat:${id}:${color}`;
    if (!artCache.has(key)) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 8; const c = cv.getContext('2d'); c.fillStyle = color;
      bits.forEach((row, y) => { for (let x = 0; x < 8; x++) if (row & (0x80 >> x)) c.fillRect(x, y, 1, 1); });
      artCache.set(key, cv.toDataURL());
    }
    return artCache.get(key);
  }
  function applyWallpaper() {
    const id = S.get('display.wallpaper'), mode = S.get('display.wallpaperMode'), pat = S.get('display.pattern');
    const url = wallpaperUrl(id); const def = wallpapers().find((w) => w.id === id);
    Object.assign(wallpaper.style, {
      backgroundImage: url ? `url("${url}")` : 'none', backgroundRepeat: mode === 'tile' ? 'repeat' : 'no-repeat',
      backgroundSize: mode === 'stretch' ? '100% 100%' : 'auto', backgroundPosition: mode === 'tile' ? '0 0' : 'center', imageRendering: def?.art ? 'pixelated' : 'auto',
    });
    const pu = pat && pat !== 'none' ? patternUrl(pat) : null;
    pattern.style.backgroundImage = pu ? `url(${pu})` : 'none';
  }
  for (const k of ['display.wallpaper', 'display.wallpaperMode', 'display.pattern']) S.on(k, applyWallpaper);

  // ===============================================================================================================
  // desktop icons
  // ===============================================================================================================
  let items = []; const selected = new Set(); let focusKey = null, refreshT = 0;
  const areaH = () => os.height - TASKBAR_H;
  const savePos = (pos) => S.set('desktop.iconPositions', { ...pos });

  function collect() {
    const out = [];
    for (const def of os.apps.values()) {
      if (!def.desktop) continue;
      out.push({ key: 'app:' + def.id, label: def.desktop.label || def.name || def.id, iconUrl: os.icons.url(def.desktop.icon || def.icon || 'file-exe', 32), order: def.desktop.order ?? 500, appId: def.id, type: '0', open: () => os.launch(def.id, def.desktop.args || {}) });
    }
    try {
      if (fs.isDir(DESK_DIR)) for (const en of fs.list(DESK_DIR)) {
        if (en.attrs?.hidden) continue;
        const link = /\.(lnk|url)$/i.test(en.name); const proj = en.meta?.projectId ? ctx.byId?.[en.meta.projectId] : null;
        out.push({ key: 'fs:' + en.path.toLowerCase(), label: en.meta?.label || (link ? en.name.replace(/\.(lnk|url)$/i, '') : en.name),
          iconUrl: en.meta?.icon ? os.icons.url(en.meta.icon, 32) : proj && link ? os.icons.project(proj, 32) : os.icons.url(os.icons.forEntry(en), 32),
          order: en.meta?.order ?? 600, path: en.path, entry: en, link, proj, type: en.type === 'dir' ? '1' : '2' + en.ext, open: () => os.open(en.path) });
      }
    } catch (e) { console.warn('[os.shell] desktop folder unreadable', e); }
    const sort = S.get('desktop.sort', null);
    out.sort((a, b) => (sort === 'name' ? 0 : sort === 'type' ? a.type.localeCompare(b.type) : a.order - b.order) || a.label.localeCompare(b.label, undefined, { sensitivity: 'base', numeric: true }));
    return out;
  }

  function layout() {
    const pos = S.get('desktop.iconPositions') || {}; const auto = S.get('desktop.autoArrange');
    const rows = Math.max(1, Math.floor((areaH() - ORG_Y) / CELL_H)); const taken = new Set();
    for (const it of items) {
      const p = !auto && pos[it.key];
      it.fixed = !!(p && p[0] <= os.width - 40 && p[1] <= areaH() - 40);
      if (it.fixed) { it.x = p[0]; it.y = p[1]; taken.add(`${Math.round((it.x - ORG_X) / CELL_W)}:${Math.round((it.y - ORG_Y) / CELL_H)}`); }
    }
    let n = 0;
    for (const it of items) {
      if (it.fixed) continue;
      let c, r; do { c = Math.floor(n / rows); r = n % rows; n++; } while (taken.has(`${c}:${r}`));
      it.x = ORG_X + c * CELL_W; it.y = ORG_Y + r * CELL_H;
    }
  }

  const paintSel = () => { for (const it of items) { it.el?.classList.toggle('sel', selected.has(it.key)); it.el?.classList.toggle('focus', it.key === focusKey); } };
  const select = (keys, focus = keys[keys.length - 1] ?? null) => { selected.clear(); for (const k of keys) selected.add(k); focusKey = focus; paintSel(); };

  function render() {
    iconLayer.textContent = '';
    for (const it of items) {
      const el = h('div', { class: 'os-icon', style: { left: it.x + 'px', top: it.y + 'px' } },
        h('div', { class: 'os-icon-img', style: { '--icon': `url("${it.iconUrl}")` } }, h('img', { alt: '', draggable: 'false', src: it.iconUrl }),
          it.link ? h('img', { alt: '', draggable: 'false', src: os.icons.url('shortcut', 32), style: { position: 'absolute', left: '0', top: '0' } }) : null),
        h('div', { class: 'os-icon-label', text: it.label }));
      el.style.setProperty('--icon', `url("${it.iconUrl}")`);
      el.addEventListener('pointerdown', (e) => iconDown(e, it));
      el.addEventListener('dblclick', (e) => { e.stopPropagation(); openItem(it); });
      el.addEventListener('contextmenu', (e) => { if (!selected.has(it.key)) select([it.key]); os.menu.fromEvent(e, itemMenu(it)); });
      it.el = el; iconLayer.append(el);
    }
    for (const k of [...selected]) if (!items.some((i) => i.key === k)) selected.delete(k);
    paintSel();
  }
  function refresh() { clearTimeout(refreshT); items = collect(); layout(); render(); }
  const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(refresh, 60); };
  const openItem = (it) => { os.sound.play('open'); try { it.open(); } catch (e) { console.error('[os.shell] open failed', e); } };

  function iconDown(e, it) {
    if (e.target.tagName === 'INPUT') return;
    os.menu.close();
    if (e.button !== 0) return;
    os.wm.blur();
    if (e.ctrlKey) { if (selected.has(it.key)) selected.delete(it.key); else selected.add(it.key); focusKey = it.key; paintSel(); }
    else if (!selected.has(it.key)) select([it.key]); else { focusKey = it.key; paintSel(); }
    const p0 = os.toLocal(e); const group = items.filter((i) => selected.has(i.key)).map((i) => ({ it: i, x: i.x, y: i.y })); let moved = false;
    const tgt = it.el; try { tgt.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const move = (ev) => {
      const p = os.toLocal(ev); const dx = Math.round(p.x - p0.x), dy = Math.round(p.y - p0.y);
      if (!moved && Math.abs(dx) + Math.abs(dy) < 5) return;
      moved = true;
      for (const g of group) { g.it.x = Math.max(0, Math.min(os.width - 74, g.x + dx)); g.it.y = Math.max(0, Math.min(areaH() - 44, g.y + dy)); g.it.el.style.left = g.it.x + 'px'; g.it.el.style.top = g.it.y + 'px'; }
    };
    const up = (ev) => {
      tgt.removeEventListener('pointermove', move); tgt.removeEventListener('pointerup', up); tgt.removeEventListener('pointercancel', up);
      if (moved) {
        if (S.get('desktop.autoArrange')) { refresh(); return; }
        const pos = { ...(S.get('desktop.iconPositions') || {}) }; for (const g of group) pos[g.it.key] = [g.it.x, g.it.y]; savePos(pos);
      } else if (!ev.ctrlKey && selected.size > 1) select([it.key]);
    };
    tgt.addEventListener('pointermove', move); tgt.addEventListener('pointerup', up); tgt.addEventListener('pointercancel', up);
  }

  iconLayer.addEventListener('pointerdown', (e) => {
    if (e.target !== iconLayer) return;
    os.menu.close(); closePopups();
    if (e.button !== 0) { os.wm.blur(); return; }
    os.wm.blur();
    const keep = e.ctrlKey ? new Set(selected) : new Set(); if (!e.ctrlKey) select([]);
    const p0 = os.toLocal(e); let box = null;
    try { iconLayer.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    const move = (ev) => {
      const p = os.toLocal(ev); const x = Math.min(p0.x, p.x), y = Math.min(p0.y, p.y), w = Math.abs(p.x - p0.x), hh = Math.abs(p.y - p0.y);
      if (!box && w + hh < 4) return;
      box ??= iconLayer.appendChild(h('div', { class: 'os-marquee' }));
      Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
      const hit = items.filter((i) => i.x + 58 > x && i.x + 16 < x + w && i.y + 60 > y && i.y + 2 < y + hh).map((i) => i.key);
      select([...new Set([...keep, ...hit])], hit[hit.length - 1] ?? null);
    };
    const up = () => { iconLayer.removeEventListener('pointermove', move); iconLayer.removeEventListener('pointerup', up); iconLayer.removeEventListener('pointercancel', up); box?.remove(); };
    iconLayer.addEventListener('pointermove', move); iconLayer.addEventListener('pointerup', up); iconLayer.addEventListener('pointercancel', up);
  });
  iconLayer.addEventListener('contextmenu', (e) => { if (e.target === iconLayer) os.menu.fromEvent(e, desktopMenu()); });

  const uniqueName = (base, ext = '') => { let n = base + ext, i = 2; while (fs.exists(fs.join(DESK_DIR, n))) n = `${base} (${i++})${ext}`; return n; };
  function createNew(kind) {
    try {
      if (!fs.isDir(DESK_DIR)) fs.mkdir(DESK_DIR, { recursive: true });
      const name = kind === 'folder' ? uniqueName('New Folder') : uniqueName('New Text Document', '.txt');
      const path = fs.join(DESK_DIR, name);
      if (kind === 'folder') fs.mkdir(path); else fs.write(path, '');
      refresh();
      const it = items.find((i) => i.path && i.path.toLowerCase() === path.toLowerCase());
      if (it) { select([it.key]); startRename(it); }
    } catch (e) { os.dialog.alert({ title: 'New', icon: 'error', text: e.message, parent: null }); }
  }
  function startRename(it) {
    if (!it?.path || !it.el) return;
    const label = it.el.querySelector('.os-icon-label'); if (!label) return;
    const input = h('input', { class: 'w95-input', type: 'text', value: it.entry.name, spellcheck: 'false' });
    label.replaceWith(input); input.focus(); input.setSelectionRange(0, it.entry.name.replace(/\.[^.]+$/, '').length || it.entry.name.length);
    let finished = false;
    const done = (commit) => {
      if (finished) return; finished = true;
      const name = input.value.trim();
      if (commit && name && name !== it.entry.name) {
        try {
          const dest = fs.rename(it.path, name);              // a name, not a path: never moves the file, never overwrites one
          const pos = { ...(S.get('desktop.iconPositions') || {}) }; if (pos[it.key]) { pos['fs:' + dest.toLowerCase()] = pos[it.key]; delete pos[it.key]; savePos(pos); }
        } catch (e) { os.dialog.alert({ title: 'Rename', icon: 'error', text: os.files ? os.files.explain(e, e.code === 'EEXIST' ? e.path : it.path) : e.message, parent: null }); }
      }
      refresh();
    };
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); });
    input.addEventListener('blur', () => done(true));
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
    input.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  async function deleteItems(list) {
    const files = list.filter((i) => i.path);
    if (!files.length) { if (list.length) os.dialog.alert({ title: 'Chadows 95', icon: 'warning', text: 'That one is bolted to the desktop. Programs can\'t be deleted from here.', parent: null }); return; }
    const what = files.length === 1 ? `'${files[0].label}'` : `these ${files.length} items`;
    const bin = fs.isDir('C:\\Recycled');
    const ok = await os.dialog.confirm({ title: files.length === 1 ? 'Confirm File Delete' : 'Confirm Multiple File Delete', icon: bin ? 'recycle-full' : 'warning', parent: null,
      text: bin ? `Are you sure you want to send ${what} to the Recycle Bin?` : `Are you sure you want to delete ${what}?` });
    if (ok !== 'Yes') return;
    // the file kit's bin gives each item a unique name and remembers where it came from; a bare move would overwrite
    // an earlier deleted file of the same name and could not be restored
    if (os.files) { await os.files.recycle(files.map((i) => i.path), { ask: false, parent: null }); refresh(); return; }
    for (const it of files) {
      try { fs.rm(it.path, { recursive: true }); } catch (e) { os.dialog.alert({ title: 'Error Deleting File', icon: 'error', text: e.message, parent: null }); }
    }
    os.sound.play('recycle'); refresh();
  }
  function itemProps(it) {
    let text;
    if (it.appId) { const d = os.apps.get(it.appId); text = `${d.name || d.id}\n\nType:\t\tApplication\nRuns:\t\t${d.exe || d.id}`; }
    else {
      const en = it.entry;
      text = `${en.name}\n\nType:\t\t${en.type === 'dir' ? 'File Folder' : it.link ? 'Shortcut' : en.ext ? en.ext.toUpperCase() + ' File' : 'File'}\nLocation:\t${fs.dirname(en.path)}\nSize:\t\t${en.size.toLocaleString('en-US')} bytes\nModified:\t${en.mtime.toLocaleString('en-US')}`;
      if (it.proj) text += `\nWork:\t\t${it.proj.name} (${it.proj.id})`;
    }
    os.dialog.box({ title: `${it.label} Properties`, icon: it.iconUrl, text, buttons: it.proj ? ['OK', 'Open &Work'] : ['OK'], parent: null }).then((r) => { if (r === 'Open Work') os.openProject(it.proj.id); });
  }
  const itemMenu = (it) => {
    const sel = items.filter((i) => selected.has(i.key));
    return [
      { label: '&Open', action: () => sel.forEach(openItem) },
      { separator: true },
      ...(it.path ? [{ label: 'Rena&me', disabled: sel.length !== 1, action: () => startRename(it) }, { label: '&Delete', action: () => deleteItems(sel) }, { separator: true }] : []),
      { label: 'P&roperties', action: () => itemProps(it) },
    ];
  };
  function arrange(by) { S.set('desktop.sort', by); savePos({}); refresh(); click(); }
  function lineUp() {
    const pos = {}; const taken = new Set(); const rows = Math.max(1, Math.floor((areaH() - ORG_Y) / CELL_H)); const cols = Math.max(1, Math.floor(os.width / CELL_W));
    for (const it of items) {
      let c = Math.max(0, Math.min(cols - 1, Math.round((it.x - ORG_X) / CELL_W))), r = Math.max(0, Math.min(rows - 1, Math.round((it.y - ORG_Y) / CELL_H)));
      let guard2 = 0; while (taken.has(`${c}:${r}`) && guard2++ < 500) { r++; if (r >= rows) { r = 0; c = (c + 1) % cols; } }
      taken.add(`${c}:${r}`); pos[it.key] = [ORG_X + c * CELL_W, ORG_Y + r * CELL_H];
    }
    savePos(pos); refresh(); click();
  }
  const desktopMenu = () => [
    { label: 'Arrange &Icons', items: [
      { label: 'by &Name', action: () => arrange('name') }, { label: 'by &Type', action: () => arrange('type') }, { separator: true },
      { label: '&Auto Arrange', checked: !!S.get('desktop.autoArrange'), action: () => { S.set('desktop.autoArrange', !S.get('desktop.autoArrange')); refresh(); } }] },
    { label: 'Lin&e up Icons', action: lineUp },
    { separator: true },
    { label: 'R&efresh', action: () => { refresh(); applyWallpaper(); click(); } },
    { separator: true },
    { label: 'Ne&w', items: [{ label: '&Folder', icon: 'folder', action: () => createNew('folder') }, { label: '&Text Document', icon: 'file-text', action: () => createNew('text') }] },
    { separator: true },
    { label: 'P&roperties', disabled: !os.apps.has('display'), action: () => os.launch('display') },
  ];

  function handleKey(e) { // the desktop has the keyboard (no active window)
    const cur = items.find((i) => i.key === focusKey) || null; const sel = items.filter((i) => selected.has(i.key));
    if (e.key === 'Enter' && sel.length) { e.preventDefault(); sel.forEach(openItem); return true; }
    if (e.key === 'Delete' && sel.length) { e.preventDefault(); deleteItems(sel); return true; }
    if (e.key === 'F2' && cur) { e.preventDefault(); startRename(cur); return true; }
    if (e.key === 'F5') { e.preventDefault(); refresh(); return true; }
    if ((e.key === 'a' || e.key === 'A') && e.ctrlKey) { e.preventDefault(); select(items.map((i) => i.key)); return true; }
    if (e.key === 'Escape') { select([]); return true; }
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir && items.length) {
      e.preventDefault();
      if (!cur) { select([items[0].key]); return true; }
      let best = null, bd = 1e9;
      for (const i of items) { if (i === cur) continue; const dx = i.x - cur.x, dy = i.y - cur.y; const along = dx * dir[0] + dy * dir[1], across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]); if (along <= 4) continue; const d = along + across * 2.5; if (d < bd) { bd = d; best = i; } }
      if (best) select([best.key]);
      return true;
    }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const ch = e.key.toLowerCase(); const start = cur ? items.indexOf(cur) + 1 : 0;
      for (let k = 0; k < items.length; k++) { const i = items[(start + k) % items.length]; if (i.label.toLowerCase().startsWith(ch)) { select([i.key]); return true; } }
    }
    return false;
  }

  // ===============================================================================================================
  // taskbar
  // ===============================================================================================================
  const startBtn = h('button', { class: 'w95-start', type: 'button', tabindex: '-1', 'data-tip': 'Click here to see what Chad built' }, os.icons.img('start', 16), h('span', { text: 'Start' }));
  const tasks = h('div', { class: 'w95-tasks' });
  const speaker = h('img', { class: 'w95-tray-icon', alt: 'Volume', draggable: 'false', 'data-tip': 'Volume' });
  const clock = h('span', { class: 'w95-clock' });
  const trayExtra = h('span', { style: { display: 'contents' } });
  const trayBox = h('div', { class: 'w95-tray' }, trayExtra, speaker, clock);
  L.taskbar.append(startBtn, tasks, trayBox);

  const taskBtns = new Map();
  const paintTask = (w) => { const b = taskBtns.get(w); if (!b) return; b.firstChild.hidden = !w.icon; if (w.icon) b.firstChild.src = os.icons.url(w.icon, 16); b.lastChild.textContent = w.title; b.dataset.tip = w.title; b.classList.toggle('active', os.wm.active === w && w.state !== 'minimized'); };
  os.wm.on('add', (w) => {
    if (!w.taskbar) return;
    const b = h('button', { class: 'w95-task', type: 'button', tabindex: '-1' }, h('img', { alt: '', draggable: 'false' }), h('span'));
    b.addEventListener('click', () => { if (os.wm.active === w && w.state !== 'minimized') w.minimize(); else w.focus(); });
    b.addEventListener('contextmenu', (e) => os.menu.fromEvent(e, w.systemMenu()));
    taskBtns.set(w, b); tasks.append(b); paintTask(w);
  });
  os.wm.on('remove', (w) => { taskBtns.get(w)?.remove(); taskBtns.delete(w); });
  os.wm.on('change', paintTask);
  os.wm.on('active', () => { for (const w of taskBtns.keys()) paintTask(w); });

  L.taskbar.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.w95-task, .w95-start, .w95-tray')) return;
    os.menu.fromEvent(e, [
      { label: '&Cascade', action: () => os.wm.cascade() }, { label: 'Tile &Horizontally', action: () => os.wm.tile('h') }, { label: 'Tile &Vertically', action: () => os.wm.tile('v') },
      { separator: true }, { label: '&Minimize All Windows', action: () => os.wm.minimizeAll() }, { separator: true }, { label: 'P&roperties', action: taskbarProperties },
    ]);
  });
  L.taskbar.addEventListener('pointerenter', () => L.taskbar.classList.add('peek'));
  L.taskbar.addEventListener('pointerleave', () => setTimeout(() => { if (!startOpen && !L.taskbar.matches(':hover')) L.taskbar.classList.remove('peek'); }, 350));
  const applyTaskbar = () => { L.taskbar.classList.toggle('autohide', !!S.get('taskbar.autoHide')); clock.hidden = !S.get('taskbar.clock'); os.wm.reflow(); };
  S.on('taskbar.autoHide', applyTaskbar); S.on('taskbar.clock', applyTaskbar);

  // clock
  function tick() {
    const d = new Date(); const s = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (clock.textContent !== s) { clock.textContent = s; clock.dataset.tip = d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }); }
  }
  tick(); setInterval(tick, 1000);
  clock.addEventListener('dblclick', () => dateTime());

  // tray + volume popup
  const paintSpeaker = () => { speaker.src = os.icons.url(os.sound.muted || os.sound.volume === 0 ? 'sound-mute' : 'sound', 16); speaker.dataset.tip = os.sound.muted ? 'Volume (muted)' : `Volume: ${os.sound.volume}%`; };
  let volPop = null;
  function closeVol() { if (!volPop) return; volPop.el.remove(); volPop.off(); document.removeEventListener('pointerdown', volPop.out, true); volPop = null; }
  function openVol() {
    closePopups(); os.menu.close();
    const slider = ui.slider({ min: 0, max: 100, value: os.sound.volume, vertical: true, oninput: (v) => os.sound.setVolume(v), onchange: () => os.sound.play('ding') });
    const mute = ui.check('Mute', os.sound.muted, (b) => os.sound.setMuted(b));
    const el = h('div', { class: 'w95-volpop' }, h('span', { text: 'Volume' }), h('div', { class: 'w95-volwrap' }, h('div', { class: 'w95-volscale' }), slider), mute);
    L.menus.append(el);
    const r = os.localRect(speaker);
    el.style.left = Math.max(0, Math.min(os.width - el.offsetWidth - 2, r.x + r.w / 2 - el.offsetWidth / 2)) + 'px'; el.style.top = (os.height - os.workAreaInset() - el.offsetHeight + 2) + 'px';
    const off = os.sound.on((ev) => { if (ev.type !== 'volume') return; if (Number(slider.value) !== os.sound.volume) slider.value = os.sound.volume; mute.input.checked = os.sound.muted; });
    const out = (e) => { if (!el.contains(e.target) && e.target !== speaker) closeVol(); };
    document.addEventListener('pointerdown', out, true);
    volPop = { el, off, out };
  }
  os.workAreaInset = () => taskbarInset();
  speaker.addEventListener('click', () => { if (volPop) closeVol(); else { click(); openVol(); } });
  speaker.addEventListener('dblclick', () => { closeVol(); if (os.apps.has('sound')) os.launch('sound'); });
  speaker.addEventListener('contextmenu', (e) => os.menu.fromEvent(e, [
    { label: '&Open Volume Controls', disabled: !os.apps.has('sound'), action: () => os.launch('sound') },
    { label: '&Mute', checked: os.sound.muted, action: () => os.sound.toggleMuted() }]));
  os.sound.on((ev) => { if (ev.type === 'volume') paintSpeaker(); });

  const tray = {
    add({ id, icon, tip = '', onClick, onDblClick, menu } = {}) {
      const el = h('img', { class: 'w95-tray-icon', alt: tip, draggable: 'false', 'data-tip': tip, 'data-tray': id, src: os.icons.url(icon, 16) });
      if (onClick) el.addEventListener('click', onClick);
      if (onDblClick) el.addEventListener('dblclick', onDblClick);
      if (menu) el.addEventListener('contextmenu', (e) => os.menu.fromEvent(e, typeof menu === 'function' ? menu() : menu));
      trayExtra.append(el);
      return { el, remove: () => el.remove(), setIcon: (n) => { el.src = os.icons.url(n, 16); }, setTip: (t) => { el.dataset.tip = t; } };
    },
  };

  // ===============================================================================================================
  // Start menu
  // ===============================================================================================================
  let startOpen = false;
  const works = () => ctx.PROJECTS || []; const cats = () => ctx.CATEGORIES || [];
  const workItem = (p) => ({ label: p.name.replace(/&/g, '&&'), icon: os.icons.project(p, 16), action: () => os.openProject(p.id) });

  function programsMenu() {
    const tree = { folders: new Map(), apps: [] };
    for (const def of os.apps.values()) {
      if (!def.startMenu) continue;
      const parts = String(def.startMenu).split('/').map((s) => s.trim()).filter(Boolean); if (parts[0] === 'Programs') parts.shift();
      let node = tree; for (const p of parts) { if (!node.folders.has(p)) node.folders.set(p, { folders: new Map(), apps: [] }); node = node.folders.get(p); }
      node.apps.push(def);
    }
    const toItems = (node) => [
      ...[...node.folders.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, sub]) => ({ label: name.replace(/&/g, '&&'), icon: 'programs', items: () => toItems(sub) })),
      ...node.apps.map((d) => ({ label: (d.menuLabel || d.name || d.id).replace(/&/g, '&&'), icon: d.icon || 'file-exe', action: () => os.launch(d.id) })),
    ];
    const worksFolder = { label: "Chad's Works", icon: 'works', items: () => [
      ...cats().map((c) => ({ label: `${c.name} (${c.count})`.replace(/&/g, '&&'), icon: 'folder', items: () => works().filter((p) => p.category === c.name).map(workItem) })),
      { separator: true },
      { label: `Find a Work... (all ${works().length})`, icon: 'find', action: () => findWorks() },
    ] };
    const rest = toItems(tree);
    return works().length ? [worksFolder, ...(rest.length ? [{ separator: true }] : []), ...rest] : rest;
  }
  function documentsMenu() {
    const out = [];
    try { if (fs.isDir('C:\\My Documents')) for (const en of fs.list('C:\\My Documents').filter((e) => e.type === 'file').slice(0, 10)) out.push({ label: en.name.replace(/&/g, '&&'), icon: os.icons.forEntry(en), action: () => os.open(en.path) }); } catch { /* no such folder on this build */ }
    const live = works().filter((p) => (p.links || []).length).slice(0, 8);
    if (out.length && live.length) out.push({ separator: true });
    return [...out, ...live.map(workItem)];
  }
  function startItems() {
    const has = (id) => os.apps.has(id);
    return [
      { label: '&Programs', icon: 'programs', items: programsMenu },
      { label: '&Documents', icon: 'documents', items: documentsMenu },
      { label: '&Settings', icon: 'settings', items: [
        has('controlpanel') && { label: '&Control Panel', icon: 'controlpanel', action: () => os.launch('controlpanel') },
        { label: '&Taskbar...', icon: 'taskbar', action: taskbarProperties },
        has('display') && { label: '&Display', icon: 'display', action: () => os.launch('display') }] },
      { label: '&Find', icon: 'find', items: [
        has('find') && { label: '&Files or Folders...', icon: 'explorer', action: () => os.launch('find') },
        { label: 'A &Work by Chad...', icon: 'works', action: () => findWorks() }] },
      { label: '&Help', icon: 'help', action: () => (has('welcome') ? os.launch('welcome') : has('about') ? os.launch('about') : findWorks()) },
      has('run') && { label: '&Run...', icon: 'run', action: () => os.launch('run') },
      { separator: true },
      { label: 'Sh&ut Down...', icon: 'shutdown', action: shutdownDialog },
    ];
  }
  function openStart(viaKey = false) {
    if (os.state !== 'desktop') return;
    closePopups();
    const small = !!S.get('taskbar.smallIcons');
    const banner = h('div', { class: 'w95-start-banner' }, h('span', {}, h('b', { text: 'Chadows' }), h('i', { text: '95' })));
    L.taskbar.classList.add('peek');
    os.menu.popup(startItems(), 2, os.height - taskbarInsetVisible() + 1, {
      className: 'w95-startmenu ' + (small ? 'small' : 'large'), banner, iconSize: small ? 16 : 32, alignBottom: true, owner: startBtn, selectFirst: viaKey,
      onClose: () => { startOpen = false; startBtn.classList.remove('active'); if (!L.taskbar.matches(':hover')) L.taskbar.classList.remove('peek'); },
    });
    startOpen = true; startBtn.classList.add('active'); click();
  }
  const toggleStart = () => { if (startOpen) os.menu.close(); else openStart(true); };
  startBtn.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); if (startOpen) os.menu.close(); else openStart(false); });
  startBtn.addEventListener('contextmenu', (e) => os.menu.fromEvent(e, [
    { label: '&Open', action: () => openStart(false) }, { label: '&Find a Work...', action: () => findWorks() }, { separator: true }, { label: 'P&roperties', action: taskbarProperties }]));

  const taskbarInsetVisible = () => TASKBAR_H;
  const taskbarInset = () => (S.get('taskbar.autoHide') ? 3 : TASKBAR_H);
  function closePopups() { closeVol(); hideTip(); }

  // ===============================================================================================================
  // built-in dialogs
  // ===============================================================================================================
  function shutdownDialog() {
    const open = os.wm.windows.find((w) => w.opts.className === 'w95-shutdown'); if (open) { open.focus(); return open; }
    const name = 'sd' + Date.now();
    const choices = [ui.radio(name, 'off', 'Shut down the computer?', true), ui.radio(name, 'restart', 'Restart the computer?')];
    if (os.apps.has('terminal')) choices.push(ui.radio(name, 'dos', 'Restart the computer in Chad-DOS mode?'));
    let win = null;
    const go = () => { const v = win.body.querySelector('input:checked')?.value || 'off'; win.close({ force: true }); if (v === 'off') os.shutdown(); else os.restart({ dos: v === 'dos' }); };
    win = os.wm.create({
      title: 'Shut Down Chadows', icon: null, modal: true, parent: null, dim: true, resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true,
      width: 'auto', height: 'auto', className: 'w95-shutdown',
      content: h('div', { class: 'w95-dialog' },
        h('div', { class: 'w95-dialog-main' }, os.icons.img('shutdown', 32), h('div', { class: 'w95-col', style: { gap: '8px', paddingRight: '18px' } }, h('div', { text: 'Are you sure you want to:', style: { marginBottom: '2px' } }), choices)),
        h('div', { class: 'w95-dialog-buttons right' }, ui.button('Yes', go, { def: true }), ui.button('No', () => win.close()))),
    });
    win.body.querySelector('.w95-btn.default')?.focus();
    os.sound.play('question');
    return win;
  }

  function taskbarProperties() {
    const open = os.wm.windows.find((w) => w.opts.className === 'w95-tbprops'); if (open) { open.focus(); return open; }
    const draft = { 'taskbar.autoHide': !!S.get('taskbar.autoHide'), 'taskbar.clock': !!S.get('taskbar.clock'), 'taskbar.smallIcons': !!S.get('taskbar.smallIcons') };
    let win = null; let applyBtn = null;
    const dirty = () => { applyBtn.disabled = false; };
    const apply = () => { for (const [k, v] of Object.entries(draft)) S.set(k, v); applyBtn.disabled = true; };
    applyBtn = ui.button('Apply', apply, { disabled: true });
    const page = h('div', { class: 'w95-col', style: { gap: '9px', minWidth: '250px' } },
      h('div', { class: 'w95-field-row', style: { marginBottom: '6px' } }, os.icons.img('taskbar', 32), h('span', { text: 'Bend the taskbar to your will.' })),
      ui.check('Auto hide', draft['taskbar.autoHide'], (b) => { draft['taskbar.autoHide'] = b; dirty(); }),
      ui.check('Show small icons in Start menu', draft['taskbar.smallIcons'], (b) => { draft['taskbar.smallIcons'] = b; dirty(); }),
      ui.check('Show Clock', draft['taskbar.clock'], (b) => { draft['taskbar.clock'] = b; dirty(); }));
    win = os.wm.create({
      title: 'Taskbar Properties', icon: 'taskbar', resizable: false, minimizable: false, maximizable: false, taskbar: false, center: true, escClose: true, width: 'auto', height: 'auto', className: 'w95-tbprops',
      content: h('div', { class: 'w95-dialog' }, ui.tabs([{ label: 'Taskbar Options', content: page }]),
        h('div', { class: 'w95-dialog-buttons right' }, ui.button('OK', () => { apply(); win.close(); }, { def: true }), ui.button('Cancel', () => win.close()), applyBtn)),
    });
    return win;
  }

  function findWorks(query = '') {
    const open = os.wm.windows.find((w) => w.opts.className === 'w95-findworks');
    if (open) { open.focus(); if (query) { open._search(query); } return open; }
    const input = h('input', { class: 'w95-input w95-grow', type: 'text', spellcheck: 'false', autocomplete: 'off', value: query });
    const list = h('div', { class: 'w95-list w95-grow', tabindex: '0' });
    let rows = [], cur = -1, win = null;
    const setCur = (i) => { cur = Math.max(-1, Math.min(rows.length - 1, i)); rows.forEach((r, k) => r.el.classList.toggle('sel', k === cur)); if (rows[cur]) ui.reveal(rows[cur].el, list); };
    const openCur = () => { if (rows[cur]) os.openProject(rows[cur].p.id); };
    const search = (q = input.value) => {
      input.value = q; const s = q.trim().toLowerCase();
      const found = works().filter((p) => !s || `${p.name} ${p.id} ${p.category} ${p.type} ${p.status} ${p.desc} ${(p.stack || []).join(' ')} ${p.metrics || ''}`.toLowerCase().includes(s));
      list.textContent = '';
      rows = found.map((p, i) => {
        const el = h('div', { class: 'w95-row', 'data-tip': p.desc.length > 110 ? p.desc.slice(0, 108) + '…' : p.desc },
          h('img', { alt: '', width: 16, height: 16, src: os.icons.project(p, 16) }), h('span', { style: { flex: '0 0 190px' }, text: p.name }), h('span', { style: { flex: '0 0 150px' }, text: p.type }), h('span', { text: p.status }));
        el.addEventListener('pointerdown', () => setCur(i)); el.addEventListener('dblclick', openCur);
        list.append(el); return { el, p };
      });
      cur = -1;
      win?.setStatus(found.length ? `${found.length} work${found.length === 1 ? '' : 's'} found${s ? ` for "${q.trim()}"` : ''}` : 'Nothing. Chad has apparently not built that yet.');
      if (found.length) setCur(0);
    };
    win = os.wm.create({
      title: 'Find: Works by Chad', icon: 'find', width: 520, height: 330, minWidth: 320, minHeight: 200, className: 'w95-findworks', statusbar: '',
      content: h('div', { class: 'w95-col', style: { height: '100%', padding: '8px', gap: '8px' } },
        h('div', { class: 'w95-field-row' }, h('span', { text: 'Named or about:' }), input, ui.button('F&ind Now'.replace('&', ''), () => { click(); search(); }, { def: true })), list),
    });
    win._search = search;
    input.addEventListener('input', () => search());
    win.on('key', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setCur(cur + 1); } else if (e.key === 'ArrowUp') { e.preventDefault(); setCur(cur - 1); }
      else if (e.key === 'Enter' && rows[cur]) { e.preventDefault(); openCur(); }
      else if (e.key === 'Escape') { e.preventDefault(); win.close(); }
    });
    search(query); input.focus(); input.select();
    return win;
  }

  function dateTime() {
    const open = os.wm.windows.find((w) => w.opts.className === 'w95-datetime'); if (open) { open.focus(); return open; }
    const cv = h('canvas', { width: 130, height: 130, class: 'w95-clockface' }); const digital = h('div', { class: 'w95-inset', style: { textAlign: 'center', padding: '3px' } });
    const cal = h('div', { class: 'w95-cal' }); const monthLabel = h('b');
    const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
    monthLabel.textContent = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    for (const d of 'SMTWTFS') cal.append(h('b', { text: d }));
    const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
    for (let i = 0; i < first; i++) cal.append(h('i'));
    for (let d = 1; d <= days; d++) cal.append(h('i', { class: d === now.getDate() ? 'today' : '', text: d }));
    const cs = getComputedStyle(os.root); const col = (n) => cs.getPropertyValue(n).trim() || '#000';
    const draw = () => {
      const c = cv.getContext('2d'); const t = new Date(); c.clearRect(0, 0, 130, 130); c.save(); c.translate(65, 65);
      for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; const big = i % 5 === 0; c.fillStyle = big ? col('--w95-title') : col('--w95-shadow'); const r = 56; const s = big ? 3 : 1; c.fillRect(Math.round(Math.sin(a) * r - s / 2), Math.round(-Math.cos(a) * r - s / 2), s, s); }
      const hand = (a, len, w, color) => { c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'butt'; c.beginPath(); c.moveTo(-Math.sin(a) * 8, Math.cos(a) * 8); c.lineTo(Math.sin(a) * len, -Math.cos(a) * len); c.stroke(); };
      const sec = t.getSeconds(), min = t.getMinutes() + sec / 60, hr = (t.getHours() % 12) + min / 60;
      hand((hr / 12) * Math.PI * 2, 30, 4, col('--w95-text')); hand((min / 60) * Math.PI * 2, 46, 3, col('--w95-text')); hand((sec / 60) * Math.PI * 2, 50, 1, '#c00000');
      c.fillStyle = col('--w95-text'); c.fillRect(-2, -2, 4, 4); c.restore();
      digital.textContent = t.toLocaleTimeString('en-US');
    };
    draw(); const timer = setInterval(draw, 1000);
    let tz = 'your time zone'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' '); } catch { /* keep default */ }
    const win = os.wm.create({
      title: 'Date/Time Properties', icon: 'clock', resizable: false, minimizable: false, maximizable: false, taskbar: false, center: true, escClose: true, width: 'auto', height: 'auto', className: 'w95-datetime',
      content: h('div', { class: 'w95-dialog' },
        h('div', { style: { display: 'flex', gap: '10px' } },
          ui.group('Date', h('div', { class: 'w95-col', style: { width: '160px' } }, monthLabel, cal)),
          ui.group('Time', h('div', { class: 'w95-col', style: { alignItems: 'stretch' } }, cv, digital))),
        h('div', { text: `Current time zone: ${tz}. Chad time: probably still at the desk.` }),
        h('div', { class: 'w95-dialog-buttons right' }, ui.button('OK', () => win.close(), { def: true }))),
    });
    win.on('close', () => clearInterval(timer));
    return win;
  }

  const applets = [
    { id: 'taskbar', name: 'Taskbar', icon: 'taskbar', tip: 'Auto hide, clock, Start menu icon size.', open: taskbarProperties },
    { id: 'datetime', name: 'Date/Time', icon: 'clock', tip: 'A calendar and a clock. Both correct.', open: dateTime },
    { id: 'findworks', name: 'Find a Work', icon: 'works', tip: 'Search everything Chad has built.', open: () => findWorks() },
  ];

  // refresh hooks
  os.on('app:register', refreshSoon);
  fs.on(({ path }) => { if (String(path || '').toLowerCase().startsWith(DESK_DIR.toLowerCase())) refreshSoon(); });
  os.on('scheme', () => { /* colours are custom properties; nothing to rebuild */ });

  return {
    ui, tray, applets, refresh, toggleStart, closePopups, handleKey, wallpapers, wallpaperUrl, applyWallpaper,
    patterns: () => ['none', ...Object.keys(PATTERNS)].map((id) => ({ id, name: id === 'none' ? '(None)' : cap(id) })), patternUrl,
    shutdownDialog, taskbarProperties, findWorks, dateTime,
    taskbarInset, taskRect: (w) => { const b = taskBtns.get(w); return b && b.isConnected ? os.localRect(b) : null; },
    ready() { applyWallpaper(); applyTaskbar(); paintSpeaker(); refresh(); },
    onDesktop() { applyWallpaper(); refresh(); tick(); paintSpeaker(); },
    reflow() { os.menu.close(); closePopups(); refresh(); },
  };
}
