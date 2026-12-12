// Control Panel — lists the applets that actually exist on this build:
//   * every registered app that declares  applet: { name?, icon?, tip?, args? }   (Display, Sounds, System…)
//   * the shell's built-ins in os.shell.applets  [{ id, name, icon, tip, open }]   (Taskbar, Date/Time, Find a Work)
//   * "Programs" (below): what is installed, with a Run button
// Other modules can add one either way; the panel re-reads the list whenever an app registers.
export default function install(os, ctx) {
  const h = os.h, ui = os.ui, S = os.settings;

  function programs(parent) {
    const open = os.wm.windows.find((w) => w.opts.className === 'cp-programs'); if (open) { open.focus(); return open; }
    const defs = [...os.apps.values()].filter((d) => d.name).sort((a, b) => a.name.localeCompare(b.name));
    let win = null;
    const run = () => { const id = list.value; if (id) { win.close(); os.launch(id); } };
    const info = h('div', { class: 'dp-blurb' });
    const list = ui.list(defs.map((d) => ({ value: d.id, label: d.name, icon: d.icon || 'file-exe', cells: [d.exe || ''] })), { value: defs[0]?.id, style: { height: '170px', width: '300px' }, onOpen: run,
      onSelect: (it) => { const d = os.apps.get(it.value); info.textContent = d.startMenu ? `Start menu: ${d.startMenu.replace(/\//g, ' › ')}` : 'Not in the Start menu. Run it from here, or from Run…'; } });
    { const d = defs[0]; info.textContent = d?.startMenu ? `Start menu: ${d.startMenu.replace(/\//g, ' › ')}` : ''; }
    win = os.wm.create({
      title: 'Programs Properties', icon: 'programs', className: 'cp-programs', resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true, center: true, parent: parent && !parent.closed ? parent : null,
      width: 'auto', height: 'auto',
      content: h('div', { class: 'w95-dialog' }, ui.tabs([{ label: 'Installed', content: h('div', { class: 'w95-col', style: { gap: '8px' } },
        h('div', { class: 'w95-field-row' }, os.icons.img('programs', 32), h('span', { text: `${defs.length} programs are installed. To remove one, ask Chad nicely. To add one, also ask Chad.` , style: { maxWidth: '250px', lineHeight: '13px' } })),
        list, info) }]),
        h('div', { class: 'w95-dialog-buttons right' }, ui.button('Run', run, { def: true }), ui.button('Close', () => win.close()))),
    });
    return win;
  }

  function collect(win) {
    const out = [];
    for (const d of os.apps.values()) if (d.applet) out.push({ id: 'app:' + d.id, name: d.applet.name || d.name || d.id, icon: d.applet.icon || d.icon || 'settings', tip: d.applet.tip || '', open: () => os.launch(d.id, d.applet.args || {}) });
    for (const a of os.shell.applets || []) if (a && a.id && typeof a.open === 'function') out.push({ ...a, id: 'shell:' + a.id });
    out.push({ id: 'cp:programs', name: 'Programs', icon: 'programs', tip: 'See what is installed on this PC, and run it.', open: () => programs(win()) });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  function launch() {
    let win = null, items = [], cur = -1, els = [];
    const grid = h('div', { class: 'cp-grid w95-scroll', tabindex: '0' });
    const status = () => win?.setStatus(cur >= 0 ? items[cur].tip || items[cur].name : `${items.length} object(s)`);
    const select = (i) => { cur = i; els.forEach((el, k) => el.classList.toggle('sel', k === cur)); if (els[cur]) ui.reveal(els[cur], grid); status(); };
    const openCur = () => { if (items[cur]) { os.sound.play('open'); items[cur].open(); } };
    function render() {
      const keep = items[cur]?.id; items = collect(() => win); grid.textContent = '';
      grid.classList.toggle('list', S.get('controlpanel.view', 'icons') === 'list');
      els = items.map((a, i) => {
        const el = h('div', { class: 'cp-item', 'data-tip': a.tip }, h('span', { class: 'cp-ico' }, h('img', { alt: '', draggable: 'false', src: os.icons.url(a.icon, 32) })), h('span', { text: a.name }), h('em', { text: a.tip }));
        el.style.setProperty('--icon', `url("${os.icons.url(a.icon, 32)}")`);
        el.addEventListener('pointerdown', (e) => { e.stopPropagation(); select(i); });
        el.addEventListener('dblclick', openCur);
        el.addEventListener('contextmenu', (e) => { select(i); os.menu.fromEvent(e, [{ label: '&Open', action: openCur }]); });
        grid.append(el); return el;
      });
      cur = items.findIndex((a) => a.id === keep); select(cur);
    }
    grid.addEventListener('pointerdown', () => select(-1));
    const setView = (v) => { S.set('controlpanel.view', v); render(); win.setMenubar(menubar()); };
    const menubar = () => [
      { label: '&File', items: [{ label: '&Open', disabled: cur < 0, action: openCur }, { separator: true }, { label: '&Close', action: () => win.close() }] },
      { label: '&View', items: [
        { label: 'Lar&ge Icons', radio: true, checked: S.get('controlpanel.view', 'icons') !== 'list', action: () => setView('icons') },
        { label: '&Details', radio: true, checked: S.get('controlpanel.view', 'icons') === 'list', action: () => setView('list') },
        { separator: true }, { label: '&Refresh', shortcut: 'F5', action: render }] },
      { label: '&Help', items: [{ label: '&About Chadows 95', disabled: !os.apps.has('about'), action: () => os.launch('about') }] },
    ];
    win = os.wm.create({ title: 'Control Panel', icon: 'controlpanel', appId: 'controlpanel', className: 'cp-window', width: 420, height: 290, minWidth: 220, minHeight: 160, statusbar: '', content: grid });
    win.setMenubar(menubar());
    render();
    win.on('key', (e) => {
      if (e.target && e.target !== document.body && !grid.contains(e.target) && e.target !== grid) return;
      const cols = Math.max(1, grid.classList.contains('list') ? 1 : Math.floor((grid.clientWidth - 8) / 80));
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (step) { e.preventDefault(); select(Math.max(0, Math.min(items.length - 1, (cur < 0 ? 0 : cur + step)))); }
      else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); openCur(); }
      else if (e.key === 'F5') { e.preventDefault(); render(); }
      else if (e.key === 'Home') { e.preventDefault(); select(0); } else if (e.key === 'End') { e.preventDefault(); select(items.length - 1); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.altKey) { const ch = e.key.toLowerCase(); for (let k = 1; k <= items.length; k++) { const i = (Math.max(0, cur) + k) % items.length; if (items[i].name.toLowerCase().startsWith(ch)) { select(i); break; } } }
    });
    const off = os.on('app:register', () => { clearTimeout(win._rt); win._rt = setTimeout(() => { if (!win.closed) render(); }, 80); });
    win.on('close', off);
    return win;
  }

  os.registerApp({ id: 'controlpanel', name: 'Control Panel', icon: 'controlpanel', exe: 'CONTROL.EXE', single: true, launch });
}
