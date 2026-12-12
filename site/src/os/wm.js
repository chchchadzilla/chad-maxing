// Chadows 95 window manager + popup menus (see docs/OS_API.md — "Window manager" and os.menu).
//
// Extras beyond the contract (all optional):
//   wm.create({ width: 'auto', height: 'auto' })   size the window to its content (dialogs)
//   wm.create({ center: true })                    centre in the work area (default for windows with a parent / modal)
//   wm.create({ escClose: true })                  Escape closes the window (dialogs)
//   wm.create({ dim: true })                       system-modal with the dithered "shut down" veil
//   win.flash()   win.setBounds(x, y, w, h)   win.bounds → { x, y, w, h }   win.parent   win.closed
//   wm.on('add' | 'remove' | 'change' | 'active', fn) → off     (the taskbar listens to these)
//   wm.cascade()  wm.tile('h' | 'v')  wm.minimizeAll()  wm.blur()  wm.reflow()
//   menu items also take: icon (icon name | URL | element), radio: true, items: () => [...] (lazy submenu)
//   os.menu.popup(items, x, y, { onClose, owner, onNav, alignBottom, alignRight, className, banner, iconSize, selectFirst })
//   os.menu.close()   os.menu.isOpen

/** DOM helper (same contract as ctx.ui.h). */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; } }   // custom properties need setProperty
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}

/** '&File' → { nodes: ['', <u>F</u>, 'ile'], key: 'f', text: 'File' } */
export function labelNodes(label) {
  // '&&' is a literal ampersand. Take those out first, or the second '&' of the pair is read as a mnemonic marker.
  const s = String(label ?? '').replace(/&&/g, '\u0001'); const m = /&([^\u0001])/.exec(s); const clean = (t) => t.replace(/\u0001/g, '&');
  if (!m) return { nodes: [clean(s)], key: null, text: clean(s) };
  return { nodes: [clean(s.slice(0, m.index)), h('u', { text: m[1] }), clean(s.slice(m.index + 2))], key: m[1].toLowerCase(), text: clean(s.slice(0, m.index) + s.slice(m.index + 1)) };
}

// =================================================================================================================
// Popup menus
// =================================================================================================================
export function createMenus(os) {
  const layer = os.layers.menus;
  let stack = []; let root = null; let timer = 0;
  const SUB_DELAY = 280;

  const iconEl = (icon, size) => {
    if (!icon) return null;
    if (icon.nodeType) return icon;
    return h('img', { class: 'w95-icon', alt: '', draggable: 'false', width: size, height: size, src: os.icons.url(icon, size) });
  };

  function build(items, level, o = {}) {
    let list = [];
    try { list = (typeof items === 'function' ? items() : items) || []; } catch (e) { console.error('[os.menu] items() threw', e); }
    list = list.filter(Boolean);
    const el = h('div', { class: 'w95-menu' + (o.className ? ' ' + o.className : ''), role: 'menu' });
    const m = { el, list, rows: [], hot: -1, level, x: 0, y: 0, parentIndex: -1 };
    if (list.some((it) => it.icon)) el.classList.add('icons');
    if (o.banner) el.append(o.banner);
    list.forEach((it, i) => {
      if (it.separator) { el.append(h('div', { class: 'w95-menu-sep' })); m.rows.push(null); return; }
      const { nodes, key } = labelNodes(it.label);
      const row = h('div', { class: 'w95-menu-item' + (it.disabled ? ' disabled' : '') + (it.checked ? ' checked' : '') + (it.radio ? ' radio' : ''), role: 'menuitem' },
        h('span', { class: 'w95-menu-gutter' }, iconEl(it.icon, o.iconSize || 16)),
        h('span', { class: 'w95-menu-label' }, nodes),
        it.shortcut ? h('span', { class: 'w95-menu-shortcut', text: it.shortcut }) : null,
        it.items ? h('span', { class: 'w95-menu-arrow' }) : null);
      row._key = key;
      row.addEventListener('pointerenter', () => hover(m, i));
      row.addEventListener('click', (e) => { e.stopPropagation(); activate(m, i); });
      el.append(row); m.rows.push(row);
    });
    if (!list.length) { el.append(h('div', { class: 'w95-menu-item disabled' }, h('span', { class: 'w95-menu-gutter' }), h('span', { class: 'w95-menu-label', text: '(Empty)' }))); }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    return m;
  }

  /** A menu too tall for the screen that cannot wrap without burying its parent: one column that scrolls (hover the arrows, or wheel). */
  function makeScrollable(m, avail, n) {
    const up = h('div', { class: 'w95-menu-scroll up off' }), dn = h('div', { class: 'w95-menu-scroll down' });
    m.el.classList.add('scroll'); m.el.style.maxHeight = avail + 'px'; m.el.style.gridTemplateRows = `repeat(${n + 2}, auto)`;
    m.el.prepend(up); m.el.append(dn);
    let t = 0;
    const sync = () => { up.classList.toggle('off', m.el.scrollTop <= 0); dn.classList.toggle('off', m.el.scrollTop >= m.el.scrollHeight - m.el.clientHeight - 1); };
    const stop = () => { clearInterval(t); t = 0; };
    const run = (d) => { stop(); t = setInterval(() => { m.el.scrollTop += d * 20; sync(); }, 55); };
    up.addEventListener('pointerenter', () => run(-1)); dn.addEventListener('pointerenter', () => run(1));
    up.addEventListener('pointerleave', stop); dn.addEventListener('pointerleave', stop);
    m.el.addEventListener('wheel', (e) => { e.preventDefault(); m.el.scrollTop += Math.sign(e.deltaY) * 60; sync(); }, { passive: false });
    m.el.addEventListener('scroll', sync, { passive: true });
    m.stopScroll = stop;
    m.reveal = (row) => { const top = row.offsetTop - 14, bottom = row.offsetTop + row.offsetHeight + 14; if (top < m.el.scrollTop) m.el.scrollTop = top; else if (bottom > m.el.scrollTop + m.el.clientHeight) m.el.scrollTop = bottom - m.el.clientHeight; sync(); };
  }

  /** Attach, wrap into columns (or scroll) if taller than the screen, and place (clamped to the screen). */
  function show(m, x, y, { alignBottom = false, alignRight = false, flipX = null } = {}) {
    const n = Math.max(1, m.el.children.length - (m.el.querySelector(':scope > .w95-start-banner') ? 1 : 0));
    m.el.style.gridTemplateRows = `repeat(${n}, auto)`;
    m.el.style.visibility = 'hidden';
    layer.append(m.el);
    const avail = os.height - 4;
    if (m.el.offsetHeight > avail) {
      const cols = Math.ceil(m.el.offsetHeight / avail);
      m.el.style.gridTemplateRows = `repeat(${Math.ceil(n / cols)}, auto)`;
      m.el.classList.add('cols');
      const ww = m.el.offsetWidth;
      if (flipX != null && x + ww > os.width && flipX - ww < 0) { m.el.classList.remove('cols'); makeScrollable(m, avail, n); }
    }
    const w = m.el.offsetWidth, hh = m.el.offsetHeight;
    if (alignRight) x -= w;
    if (alignBottom) y -= hh;
    if (x + w > os.width) {
      if (flipX == null) x = os.width - w;
      else if (flipX - w >= 0) x = flipX - w;            // open to the left of the parent instead
      else x = flipX > os.width - x ? 0 : os.width - w;  // no room on either side: hug the roomier edge
    }
    if (y + hh > os.height) y = os.height - hh;
    m.x = Math.max(0, Math.round(x)); m.y = Math.max(0, Math.round(y));
    m.el.style.left = m.x + 'px'; m.el.style.top = m.y + 'px'; m.el.style.visibility = '';
  }

  function setHot(m, i) {
    if (m.hot === i) return;
    if (m.hot >= 0) m.rows[m.hot]?.classList.remove('hot');
    m.hot = i;
    if (i >= 0) { m.rows[i]?.classList.add('hot'); if (m.reveal && m.rows[i] && !m.byPointer) m.reveal(m.rows[i]); }
  }
  const step = (m, from, dir) => {
    const n = m.rows.length; if (!n) return -1;
    for (let k = 1; k <= n; k++) { const i = ((from + dir * k) % n + n) % n; if (m.rows[i] && !m.list[i].disabled) return i; }
    return -1;
  };

  function closeFrom(level) {
    while (stack.length > level) { const m = stack.pop(); m.stopScroll?.(); m.el.remove(); }
  }
  function closeAll() {
    clearTimeout(timer);
    if (!stack.length && !root) return;
    closeFrom(0);
    const r = root; root = null;
    try { r?.onClose?.(); } catch (e) { console.error('[os.menu] onClose threw', e); }
  }

  function openSub(m, i, viaKey = false) {
    const it = m.list[i]; if (!it?.items || it.disabled) return;
    if (stack[m.level + 1]?.parentIndex === i) { if (viaKey) setHot(stack[m.level + 1], step(stack[m.level + 1], -1, 1)); return; }
    closeFrom(m.level + 1);
    const sub = build(it.items, m.level + 1, { iconSize: 16 });
    sub.parentIndex = i;
    const row = m.rows[i];
    show(sub, m.x + row.offsetLeft + row.offsetWidth - 3, m.y + row.offsetTop - 3, { flipX: m.x + row.offsetLeft + 3 });
    stack.push(sub);
    if (viaKey) setHot(sub, step(sub, -1, 1));
  }

  function hover(m, i) {
    if (stack[m.level] !== m) return;
    for (let l = 0; l < m.level; l++) setHot(stack[l], stack[l + 1].parentIndex); // keep the trail lit
    m.byPointer = true; setHot(m, i); m.byPointer = false;
    clearTimeout(timer);
    const open = stack[m.level + 1];
    if (open && open.parentIndex === i) { setHot(open, -1); return; }
    timer = setTimeout(() => { if (stack[m.level] !== m) return; if (m.list[i]?.items && !m.list[i].disabled) openSub(m, i); else closeFrom(m.level + 1); }, SUB_DELAY);
  }

  function activate(m, i) {
    const it = m.list[i]; if (!it || it.disabled || it.separator) return;
    if (it.items) { clearTimeout(timer); openSub(m, i); return; }
    closeAll();
    os.sound?.play('menu');
    try { it.action?.(it); } catch (e) { console.error('[os.menu] action threw', e); }
  }

  document.addEventListener('pointerdown', (e) => {
    if (!stack.length) return;
    const t = e.target;
    if (t?.closest?.('.w95-menu') && layer.contains(t)) return;
    if (root?.owner && root.owner.contains(t)) return;
    closeAll();
  }, true);
  addEventListener('blur', () => closeAll());

  const menu = {
    get isOpen() { return stack.length > 0; },
    close: closeAll,
    popup(items, x, y, opts = {}) {
      closeAll();
      const m = build(items, 0, opts);
      root = opts;
      show(m, x, y, opts);
      stack = [m];
      if (opts.selectFirst) setHot(m, step(m, -1, 1));
      return { el: m.el, close: closeAll };
    },
    fromEvent(e, items, opts = {}) {
      e.preventDefault?.(); e.stopPropagation?.();
      const p = os.toLocal(e);
      return menu.popup(items, p.x, p.y, opts);
    },
    /** Keyboard navigation; the kernel calls this while a menu is open. */
    handleKey(e) {
      if (!stack.length) return false;
      const m = stack[stack.length - 1];
      switch (e.key) {
        case 'ArrowDown': setHot(m, step(m, m.hot, 1)); break;
        case 'ArrowUp': setHot(m, step(m, m.hot < 0 ? 0 : m.hot, -1)); break;
        case 'ArrowRight': if (m.hot >= 0 && m.list[m.hot]?.items) openSub(m, m.hot, true); else root?.onNav?.(1); break;
        case 'ArrowLeft': if (stack.length > 1) closeFrom(stack.length - 1); else root?.onNav?.(-1); break;
        case 'Enter': case ' ': if (m.hot >= 0) { if (m.list[m.hot].items) openSub(m, m.hot, true); else activate(m, m.hot); } break;
        case 'Escape': if (stack.length > 1) closeFrom(stack.length - 1); else closeAll(); break;
        case 'Home': setHot(m, step(m, -1, 1)); break;
        case 'End': setHot(m, step(m, 0, -1)); break;
        default: {
          if (e.key.length !== 1 || e.ctrlKey || e.metaKey) return false;
          const ch = e.key.toLowerCase();
          let i = m.rows.findIndex((r, k) => r && !m.list[k].disabled && r._key === ch);
          if (i < 0) i = m.rows.findIndex((r, k) => r && !m.list[k].disabled && !r._key && labelNodes(m.list[k].label).text.trim().toLowerCase().startsWith(ch));
          if (i < 0) return true;
          setHot(m, i); if (m.list[i].items) openSub(m, i, true); else activate(m, i);
        }
      }
      return true;
    },
  };
  return menu;
}

// =================================================================================================================
// Window manager
// =================================================================================================================
export function createWM(os) {
  const layer = os.layers.windows;
  const wins = []; let active = null; let uid = 0; let cascadeN = 0;
  const subs = new Map();
  const on = (evt, fn) => { if (!subs.has(evt)) subs.set(evt, new Set()); subs.get(evt).add(fn); return () => subs.get(evt)?.delete(fn); };
  const emit = (evt, ...a) => { for (const fn of [...(subs.get(evt) || [])]) { try { fn(...a); } catch (e) { console.error('[os.wm] listener threw', e); } } };
  const snd = (n) => os.sound?.play(n);
  const family = (x) => [x, ...wins.filter((c) => c.parent === x).flatMap(family)];
  const sysModal = () => { for (let i = wins.length - 1; i >= 0; i--) if (wins[i].modal && !wins[i].parent) return wins[i]; return null; };

  function restack() {
    wins.forEach((w, i) => { w.el.style.zIndex = String(10 + i * 2); if (w._shield) w._shield.style.zIndex = String(9 + i * 2); });
    os.layers.screen.classList.toggle('os-dimmed', wins.some((w) => w._dim));
  }

  function setActive(w) {
    if (active === w) return;
    const prev = active; active = w;
    if (prev && !prev.closed) { prev.el.classList.remove('active'); prev._emit('blur'); }
    if (w) { w.el.classList.add('active'); w._emit('focus'); }
    const ae = document.activeElement;
    if (ae && ae !== document.body && os.root.contains(ae) && (!w || !w.el.contains(ae))) ae.blur();
    emit('active', w);
  }

  function activateTop() {
    for (let i = wins.length - 1; i >= 0; i--) if (wins[i].state !== 'minimized' && !wins[i].closed) { focus(wins[i]); return; }
    setActive(null);
  }

  function focus(w, { quiet = false } = {}) {
    if (!w || w.closed) return;
    const sm = sysModal();
    if (sm && !family(sm).includes(w)) { if (!quiet) { sm.flash(); snd('ding'); } w = sm; }
    const blocker = [...wins].reverse().find((c) => c.parent === w && c.modal);
    if (blocker) { if (!quiet) { blocker.flash(); snd('ding'); } focus(blocker, { quiet: true }); return; }
    if (w.state === 'minimized') w._unminimize();
    let top = w; while (top.parent && !top.parent.closed) top = top.parent;
    const branch = family(w); const inBranch = new Set(branch);
    const ordered = [...family(top).filter((x) => !inBranch.has(x)), ...branch];
    for (const x of ordered) { const i = wins.indexOf(x); if (i >= 0) { wins.splice(i, 1); wins.push(x); } }
    restack(); setActive(w);
  }

  function zoom(from, to, w) {
    if (!from || !to) return;
    const z = h('div', { class: 'w95-zoom' }, w.title);
    Object.assign(z.style, { left: from.x + 'px', top: from.y + 'px', width: Math.max(40, from.w) + 'px' });
    layer.append(z);
    void z.offsetWidth; // commit the start rect so the stepped transition runs
    Object.assign(z.style, { left: to.x + 'px', top: to.y + 'px', width: Math.max(40, to.w) + 'px' });
    setTimeout(() => z.remove(), 240);
  }

  function create(o = {}) {
    const w = {
      id: 'win' + (++uid), appId: o.appId || null, state: 'normal', closed: false, parent: o.parent && !o.parent.closed ? o.parent : null,
      modal: !!o.modal, opts: o, title: '', x: 0, y: 0, w: 0, h: 0,
    };
    const lst = new Map();
    w.on = (evt, fn) => { if (!lst.has(evt)) lst.set(evt, new Set()); lst.get(evt).add(fn); return () => lst.get(evt)?.delete(fn); };
    w._emit = (evt, ...a) => { for (const fn of [...(lst.get(evt) || [])]) { try { fn(...a); } catch (e) { console.error(`[os.wm] "${evt}" handler threw`, e); } } };

    const resizable = o.resizable !== false, maximizable = resizable && o.maximizable !== false, minimizable = o.minimizable !== false, closable = o.closable !== false;
    w.taskbar = o.taskbar ?? !(w.modal || w.parent);
    const minW = Math.max(112, o.minWidth ?? 160), minH = Math.max(27, o.minHeight ?? 100);

    // --- DOM ------------------------------------------------------------------------------------------------
    const titleIcon = h('img', { class: 'w95-title-icon', alt: '', draggable: 'false' });
    const titleText = h('span', { class: 'w95-title-text' });
    const bMin = h('button', { class: 'w95-tb w95-tb-min', 'aria-label': 'Minimize', tabindex: '-1', disabled: !minimizable });
    const bMax = h('button', { class: 'w95-tb w95-tb-max', 'aria-label': 'Maximize', tabindex: '-1', disabled: !maximizable });
    const bClose = h('button', { class: 'w95-tb w95-tb-close', 'aria-label': 'Close', tabindex: '-1', disabled: !closable });
    const showMinMax = minimizable || maximizable;
    const titlebar = h('div', { class: 'w95-titlebar' }, titleIcon, titleText, h('div', { class: 'w95-title-btns' }, showMinMax ? [bMin, bMax] : null, bClose));
    const mbar = h('div', { class: 'w95-menubar', hidden: true });
    const body = h('div', { class: 'w95-window-body' });
    const status = h('div', { class: 'w95-statusbar' + (resizable ? ' grip' : ''), hidden: true });
    const el = h('div', { class: 'w95-window' + (resizable ? '' : ' fixed') + (o.className ? ' ' + o.className : ''), 'data-win': w.id, role: 'dialog', 'aria-label': o.title || '' }, titlebar, mbar, body, status);
    if (resizable) for (const d of ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se']) {
      const r = h('div', { class: `w95-rs w95-rs-${d}` });
      r.addEventListener('pointerdown', (e) => startDrag(e, d));
      el.append(r);
    }
    w.el = el; w.body = body;
    if (typeof o.content === 'string') body.innerHTML = o.content; else if (o.content) body.append(o.content);

    // --- geometry -------------------------------------------------------------------------------------------
    const apply = () => { el.style.left = w.x + 'px'; el.style.top = w.y + 'px'; el.style.width = w.w + 'px'; el.style.height = w.h + 'px'; };
    const setGeom = (x, y, ww, hh) => { w.x = Math.round(x); w.y = Math.round(y); w.w = Math.round(ww); w.h = Math.round(hh); apply(); };
    const titleRect = () => (w.state === 'maximized' ? { x: 0, y: 0, w: os.width } : { x: w.x + 4, y: w.y + 4, w: w.w - 8 });

    function startDrag(e, mode) {
      if (e.button !== 0 || w.state === 'maximized') return;
      e.preventDefault();
      focus(w);
      const tgt = e.currentTarget; try { tgt.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
      const p0 = os.toLocal(e); const g0 = { x: w.x, y: w.y, w: w.w, h: w.h }; let g = { ...g0 };
      const live = mode === 'move' && !!os.settings?.get('desktop.fullDrag');
      let outline = null, moved = false;
      const wa = os.workArea();
      const move = (ev) => {
        const p = os.toLocal(ev); let dx = Math.round(p.x - p0.x), dy = Math.round(p.y - p0.y);
        if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
        moved = true; g = { ...g0 };
        if (mode === 'move') {
          g.x = Math.max(-(g0.w - 120), Math.min(os.width - 40, g0.x + dx));   // 120: the three title buttons plus a strip of bar to grab
          g.y = Math.max(0, Math.min(wa.h - 22, g0.y + dy));
        } else {
          if (mode.includes('e')) g.w = Math.max(minW, Math.min(os.width - g0.x + 60, g0.w + dx));
          if (mode.includes('s')) g.h = Math.max(minH, Math.min(os.height - g0.y, g0.h + dy));
          if (mode.includes('w')) { const nw = Math.max(minW, g0.w - dx); g.x = g0.x + g0.w - nw; g.w = nw; }
          if (mode.includes('n')) { const ny = Math.max(0, Math.min(g0.y + g0.h - minH, g0.y + dy)); g.h = g0.h + (g0.y - ny); g.y = ny; }
        }
        if (live) setGeom(g.x, g.y, g.w, g.h);
        else { outline ??= layer.appendChild(h('div', { class: 'w95-outline' })); Object.assign(outline.style, { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px' }); }
      };
      const up = () => {
        tgt.removeEventListener('pointermove', move); tgt.removeEventListener('pointerup', up); tgt.removeEventListener('pointercancel', up);
        outline?.remove();
        if (moved) setGeom(g.x, g.y, g.w, g.h);
      };
      tgt.addEventListener('pointermove', move); tgt.addEventListener('pointerup', up); tgt.addEventListener('pointercancel', up);
    }

    // --- title bar -------------------------------------------------------------------------------------------
    const sysMenu = () => [
      { label: '&Restore', disabled: w.state === 'normal', action: () => w.restore() },
      { label: 'Mi&nimize', disabled: !minimizable || w.state === 'minimized', action: () => w.minimize() },
      { label: 'Ma&ximize', disabled: !maximizable || w.state === 'maximized', action: () => w.maximize() },
      { separator: true },
      { label: '&Close', shortcut: 'Alt+F4', disabled: !closable, action: () => w.close() },
    ];
    w.systemMenu = sysMenu;
    titlebar.addEventListener('pointerdown', (e) => { if (e.target.closest('.w95-tb') || e.target === titleIcon) return; startDrag(e, 'move'); });
    titlebar.addEventListener('dblclick', (e) => { if (e.target.closest('.w95-tb') || e.target === titleIcon) return; if (maximizable) (w.state === 'maximized' ? w.restore() : w.maximize()); });
    titlebar.addEventListener('contextmenu', (e) => { focus(w); os.menu.fromEvent(e, sysMenu()); });
    titleIcon.addEventListener('click', () => { const r = os.localRect(titleIcon); os.menu.popup(sysMenu(), r.x - 2, r.y + r.h + 1); });
    titleIcon.addEventListener('dblclick', () => { os.menu.close(); if (closable) w.close(); });
    for (const b of [bMin, bMax, bClose]) b.addEventListener('pointerdown', (e) => { e.stopPropagation(); focus(w); });
    bMin.addEventListener('click', () => w.minimize());
    bMax.addEventListener('click', () => (w.state === 'maximized' ? w.restore() : w.maximize()));
    bClose.addEventListener('click', () => w.close());
    el.addEventListener('pointerdown', () => { if (!w.closed && active !== w) focus(w); }, true);
    el.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, .w95-selectable')) e.preventDefault(); });

    // --- menubar ---------------------------------------------------------------------------------------------
    w._menus = null; w._mbOpen = null;
    w._openMenu = (i, viaKey = false) => {
      const def = w._menus?.[i]; if (!def) return;
      const it = mbar.children[i]; const r = os.localRect(it);
      const n = w._menus.length;
      os.menu.popup(def.items, r.x, r.y + r.h, {
        owner: mbar, selectFirst: viaKey,
        onClose: () => { if (w._mbOpen === i) w._mbOpen = null; it.classList.remove('open'); },
        onNav: (d) => w._openMenu(((i + d) % n + n) % n, true),
      });
      w._mbOpen = i; it.classList.add('open');
    };
    w.setMenubar = (def) => {
      if (w._mbOpen != null) os.menu.close();
      mbar.textContent = ''; w._menus = def && def.length ? def : null; mbar.hidden = !w._menus;
      (w._menus || []).forEach((mdef, i) => {
        const { nodes, key } = labelNodes(mdef.label);
        const it = h('div', { class: 'w95-menubar-item' }, nodes); it._key = key;
        it.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); focus(w); if (w._mbOpen === i) os.menu.close(); else w._openMenu(i); });
        it.addEventListener('pointerenter', () => { it.classList.add('hot'); if (w._mbOpen != null && w._mbOpen !== i) w._openMenu(i); });
        it.addEventListener('pointerleave', () => it.classList.remove('hot'));
        mbar.append(it);
      });
    };

    // --- public API ------------------------------------------------------------------------------------------
    w.setTitle = (s) => { w.title = String(s ?? ''); titleText.textContent = w.title; el.setAttribute('aria-label', w.title); emit('change', w); };
    w.setIcon = (name) => { w.icon = name || null; titleIcon.hidden = !name; if (name) titleIcon.src = os.icons.url(name, 16); emit('change', w); };
    w.setStatus = (v) => {
      status.textContent = '';
      if (v === false || v == null) { status.hidden = true; return; }
      status.hidden = false;
      for (const cell of Array.isArray(v) ? v : [v]) status.append(h('div', { class: 'w95-status-cell' }, cell));
    };
    w.focus = () => focus(w);
    w.flash = () => { let n = 0; clearInterval(w._flashT); w._flashT = setInterval(() => { el.classList.toggle('flash', n % 2 === 0); if (++n >= 6) { clearInterval(w._flashT); el.classList.remove('flash'); } }, 70); };
    w.move = (x, y) => { if (w.state === 'normal') setGeom(x, y, w.w, w.h); else if (w._restore) { w._restore.x = x; w._restore.y = y; } };
    w.resize = (ww, hh) => { if (w.state === 'normal') setGeom(w.x, w.y, Math.max(minW, ww), Math.max(minH, hh)); else if (w._restore) { w._restore.w = ww; w._restore.h = hh; } };
    w.setBounds = (x, y, ww, hh) => setGeom(x, y, Math.max(minW, ww), Math.max(minH, hh));
    Object.defineProperty(w, 'bounds', { get: () => ({ x: w.x, y: w.y, w: w.w, h: w.h }) });
    Object.defineProperty(w, 'active', { get: () => active === w });
    w.center = () => { const wa = os.workArea(); setGeom(Math.max(0, (wa.w - w.w) / 2), Math.max(0, (wa.h - w.h) / 2), w.w, w.h); };
    w.maximize = () => {
      if (!maximizable || w.closed) return;
      if (w.state === 'minimized') { w._prev = 'maximized'; w._unminimize(); return; }
      if (w.state === 'maximized') return;
      const from = titleRect();
      w._restore = { x: w.x, y: w.y, w: w.w, h: w.h }; w.state = 'maximized'; el.classList.add('maximized'); bMax.classList.add('restore'); bMax.setAttribute('aria-label', 'Restore');
      const wa = os.workArea(); setGeom(wa.x, wa.y, wa.w, wa.h);
      zoom(from, titleRect(), w); snd('maximize'); emit('change', w); focus(w);
    };
    w.restore = () => {
      if (w.closed) return;
      if (w.state === 'minimized') { w._unminimize(); focus(w); return; }
      if (w.state !== 'maximized') return;
      const from = titleRect(); const r = w._restore || { x: 40, y: 30, w: 400, h: 300 };
      w.state = 'normal'; el.classList.remove('maximized'); bMax.classList.remove('restore'); bMax.setAttribute('aria-label', 'Maximize');
      setGeom(r.x, r.y, r.w, r.h); clampInto();
      zoom(from, titleRect(), w); snd('restore'); emit('change', w);
    };
    w.minimize = () => {
      if (!minimizable || w.closed || w.state === 'minimized') return;
      const from = titleRect();
      w._prev = w.state; w.state = 'minimized'; el.classList.add('minimized');
      zoom(from, os.shell?.taskRect?.(w) || { x: 60, y: os.height - 24, w: 150 }, w); snd('minimize');
      emit('change', w);
      if (active === w) { active = null; el.classList.remove('active'); w._emit('blur'); emit('active', null); activateTop(); }
    };
    w._unminimize = () => {
      if (w.state !== 'minimized') return;
      w.state = w._prev || 'normal'; el.classList.remove('minimized');
      if (w.state === 'maximized') { const wa = os.workArea(); setGeom(wa.x, wa.y, wa.w, wa.h); }
      zoom(os.shell?.taskRect?.(w) || { x: 60, y: os.height - 24, w: 150 }, titleRect(), w); snd('restore');
      emit('change', w);
    };
    const clampInto = () => {
      if (w.state !== 'normal') return;
      const wa = os.workArea();
      const ww = Math.min(w.w, Math.max(minW, wa.w)), hh = Math.min(w.h, Math.max(minH, wa.h));
      setGeom(Math.max(Math.min(w.x, wa.w - 60), -(ww - 120)), Math.max(0, Math.min(w.y, wa.h - 22)), ww, hh);   // 120: the three title buttons plus a strip of bar to grab
    };
    w._reflow = () => { if (w.state === 'maximized') { const wa = os.workArea(); setGeom(wa.x, wa.y, wa.w, wa.h); } else if (w.state === 'normal') { clampInto(); const wa = os.workArea(); setGeom(Math.max(0, Math.min(w.x, wa.w - w.w)), Math.max(0, Math.min(w.y, wa.h - w.h)), w.w, w.h); } }; // a smaller screen pulls windows back on

    const finishClose = () => {
      if (w.closed) return true;
      for (const c of wins.filter((c) => c.parent === w)) c.close({ force: true });
      w.closed = true;
      if (w._mbOpen != null) os.menu.close();
      clearInterval(w._flashT);
      w._emit('close');
      ro?.disconnect(); el.remove(); w._shield?.remove();
      const i = wins.indexOf(w); if (i >= 0) wins.splice(i, 1);
      if (w.parent && !w.parent.closed && !wins.some((c) => c.parent === w.parent && c.modal)) { w.parent._block?.remove(); w.parent._block = null; }
      emit('remove', w);
      const wasActive = active === w; if (wasActive) active = null;
      restack();
      if (wasActive) { emit('active', null); if (w.parent && !w.parent.closed) focus(w.parent, { quiet: true }); else activateTop(); }
      return true;
    };
    w.close = ({ force = false } = {}) => {
      if (w.closed) return true;
      // already answering a question (a save prompt, a file dialog): point at it instead of asking a second time
      if (!force) { const asking = [...wins].reverse().find((c) => c.parent === w && c.modal && !c.closed); if (asking) { asking.flash?.(); focus(asking, { quiet: true }); return false; } }
      if (!force && typeof o.onClose === 'function') {
        let r; try { r = o.onClose(); } catch (e) { console.error('[os.wm] onClose threw', e); }
        if (r && typeof r.then === 'function') return r.then((v) => (v === false ? false : finishClose()), () => finishClose());
        if (r === false) return false;
      }
      return finishClose();
    };

    // --- mount -----------------------------------------------------------------------------------------------
    w.setTitle(o.title ?? ''); w.setIcon(o.icon ?? (o.appId && os.apps?.get(o.appId)?.icon) ?? null);
    w.setMenubar(o.menubar || null);
    if (o.statusbar !== undefined && o.statusbar !== false) w.setStatus(o.statusbar);
    layer.append(el);
    const wa = os.workArea();
    let ww = o.width, hh = o.height;
    if (ww === 'auto' || ww == null || hh === 'auto' || hh == null) {
      el.style.width = typeof ww === 'number' ? ww + 'px' : 'max-content'; el.style.height = typeof hh === 'number' ? hh + 'px' : 'auto';
      if (ww === 'auto' || (ww == null && hh === 'auto')) ww = Math.ceil(el.offsetWidth); else if (ww == null) ww = 400;
      el.style.width = ww + 'px';
      if (hh === 'auto') hh = Math.ceil(el.offsetHeight); else if (hh == null) hh = 300;
    }
    ww = Math.min(Math.max(ww, o.width === 'auto' ? 112 : minW), Math.max(wa.w, minW)); hh = Math.min(Math.max(hh, o.height === 'auto' ? 27 : minH), Math.max(wa.h, minH));
    let x = o.x, y = o.y;
    if (x == null || y == null) {
      if (w.parent && w.parent.state !== 'minimized') { x ??= w.parent.x + (w.parent.w - ww) / 2; y ??= w.parent.y + (w.parent.h - hh) / 2; }
      else if (o.center || w.modal || w.parent) { x ??= (wa.w - ww) / 2; y ??= (wa.h - hh) / 2.4; }
      else { const k = cascadeN++ % 8; x ??= 28 + k * 22; y ??= 18 + k * 22; if (x + ww > wa.w) x = Math.max(0, wa.w - ww); if (y + hh > wa.h) y = Math.max(0, wa.h - hh); }
    }
    setGeom(Math.max(-(ww - 120), Math.min(wa.w - 40, x)), Math.max(0, Math.min(Math.max(0, wa.h - 22), y)), ww, hh);
    if (w.parent || w.modal) { // dialogs stay fully on screen
      setGeom(Math.max(0, Math.min(wa.w - ww, w.x)), Math.max(0, Math.min(Math.max(0, wa.h - hh), w.y)), ww, hh);
    }

    if (w.modal && w.parent) {
      if (!w.parent._block) {
        const sh = h('div', { class: 'w95-shield' });
        sh.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
        w.parent.el.append(sh); w.parent._block = sh;
      }
    } else if (w.modal) {
      w._dim = !!o.dim;
      w._shield = h('div', { class: 'w95-sysshield' + (o.dim ? ' dim' : '') });
      w._shield.addEventListener('pointerdown', (e) => { e.preventDefault(); w.flash(); snd('ding'); focus(w, { quiet: true }); });
      w._shield.addEventListener('contextmenu', (e) => e.preventDefault());
      layer.append(w._shield);
    }

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      let lw = -1, lh = -1;
      ro = new ResizeObserver(() => { if (w.closed || w.state === 'minimized') return; const bw = body.clientWidth, bh = body.clientHeight; if (bw === lw && bh === lh) return; lw = bw; lh = bh; w._emit('resize', bw, bh); });
      ro.observe(body);
    }

    wins.push(w);
    emit('add', w);
    focus(w, { quiet: true });
    if (o.maximized && maximizable) w.maximize();
    return w;
  }

  const wm = {
    create, on,
    get windows() { return wins; },
    get active() { return active; },
    byApp: (appId) => wins.filter((w) => w.appId === appId),
    byId: (id) => wins.find((w) => w.id === id) || null,
    closeAll() { for (const w of [...wins].reverse()) if (!w.closed) w.close({ force: true }); },
    blur() { setActive(null); },
    focus,
    reflow() { for (const w of wins) w._reflow(); },
    minimizeAll() { for (const w of [...wins]) if (w.taskbar && w.state !== 'minimized') w.minimize(); },
    cascade() {
      let k = 0;
      for (const w of wins) { if (w.state === 'minimized' || !w.taskbar) continue; if (w.state === 'maximized') w.restore(); w.setBounds(10 + k * 22, 10 + k * 22, Math.min(w.w, os.width - 80), Math.min(w.h, os.workArea().h - 80)); k = (k + 1) % 9; }
    },
    tile(dir = 'v') {
      const list = wins.filter((w) => w.state !== 'minimized' && w.taskbar); if (!list.length) return;
      const wa = os.workArea(); const n = list.length;
      list.forEach((w, i) => { if (w.state === 'maximized') w.restore(); if (dir === 'h') w.setBounds(0, Math.floor((wa.h / n) * i), wa.w, Math.floor(wa.h / n)); else w.setBounds(Math.floor((wa.w / n) * i), 0, Math.floor(wa.w / n), wa.h); });
    },
    /** Alt+Tab */
    cycle(dir = 1) {
      const list = wins.filter((w) => w.taskbar && !w.closed); if (list.length < 1) return;
      if (list.length === 1) { focus(list[0]); return; }
      focus(dir > 0 ? list[0] : list[list.length - 2]);
    },
    /** Keys for the active window; the kernel calls this while the OS owns the keyboard. Returns true if consumed. */
    handleKey(e) {
      const w = active;
      if (e.altKey && e.key === 'F4') { e.preventDefault(); if (w && w.opts.closable !== false) w.close(); return true; }
      if (e.altKey && e.key === 'Tab') { e.preventDefault(); wm.cycle(e.shiftKey ? -1 : 1); return true; }
      if (!w) return false;
      if (w._menus && e.altKey && !e.ctrlKey && e.key.length === 1) {
        const i = [...w.el.querySelectorAll(':scope > .w95-menubar > .w95-menubar-item')].findIndex((it) => it._key === e.key.toLowerCase());
        if (i >= 0) { e.preventDefault(); w._openMenu(i, true); return true; }
      }
      if (w._menus && e.key === 'F10') { e.preventDefault(); w._openMenu(0, true); return true; }
      w._emit('key', e);
      if (e.defaultPrevented) return true;
      const t = e.target; const tag = t?.tagName;
      const inWin = !t || t === document.body || w.el.contains(t);
      if (inWin && e.key === 'Enter' && !e.altKey && !e.ctrlKey && tag !== 'TEXTAREA' && tag !== 'BUTTON' && tag !== 'SELECT' && !t?.isContentEditable) {
        const d = w.el.querySelector('.w95-btn.default:not(:disabled)');
        if (d) { e.preventDefault(); d.click(); return true; }
      }
      if (e.key === 'Escape' && w.opts.escClose) { e.preventDefault(); w.close(); return true; }
      return false;
    },
  };
  return wm;
}
