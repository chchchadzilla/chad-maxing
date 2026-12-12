// Chadows Explorer — the file manager. My Computer, every folder window and "explorer C:\Projects" all end up here.
//
//   os.launch('explorer', { path: 'C:\\Projects' | 'My Computer' | <a file: opens its folder and selects it>, tree: bool, select: path })
//
// One window = toolbar (Up, clipboard, delete, properties, views, tree toggle) + an address bar you can type in (a
// path, "My Computer", a program, a URL or the name of a work) + an optional folder tree + the shared file list
// (filedialogs.js) + status bar. Rename with F2 or a slow second click, Delete goes to the Recycle Bin, drag onto a
// folder (in the list, the tree or another Explorer window) moves, Ctrl+drag copies.
import { fileKit, IMAGE_EXT } from '../filedialogs.js';

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings;
  const MY = kit.MY_COMPUTER, BIN = kit.BIN;
  const lc = (s) => String(s || '').toLowerCase();
  const total = () => (ctx.PROJECTS || []).length;
  const DRIVE_COLUMNS = [{ id: 'name', label: 'Name', width: 190 }, { id: 'type', label: 'Type', width: 130 }, { id: 'total', label: 'Total Size', width: 86, align: 'right' }, { id: 'free', label: 'Free Space', width: 86, align: 'right' }];

  function launch(args = {}) {
    let start = args.path || (args.argv && args.argv[0]) || null, select = args.select || null;
    let twoPane = args.tree ?? !start;
    if (!start) start = 'C:\\';
    try { if (start !== MY && fs.isFile(start)) { select = fs.real(start); start = fs.dirname(select); } } catch { /* fall through */ }
    if (start !== MY && lc(fs.normalize(start)) === lc(BIN) && os.apps.has('recycle')) return os.launch('recycle');

    const st = { path: MY, view: S.get('explorer.view', 'large'), tree: !!twoPane, expanded: new Set(['my']), treeFocus: false };
    let win = null, refreshT = 0;

    // ---- pieces -----------------------------------------------------------------------------------------------------
    const view = kit.createFileView({
      view: st.view, multi: true,
      emptyText: () => (os.works?.fromPath?.(st.path) ? 'Empty. That is unusual for a work.' : `This folder is empty. C:\\Projects is not: it has ${total()} works in it.`),
      onOpen: (it) => openItem(it), onSelect: () => { updateStatus(); updateTools(); },
      onContext: (e, it) => os.menu.fromEvent(e, it ? itemMenu(it) : backgroundMenu()),
      onRename: (it, name) => rename(it, name),
      onDrop: (items, dest, ev) => drop(items.map((i) => i.path), dest, ev),
      onSort: () => updateChecks(),
    });
    const addrIcon = h('img', { class: 'ex-addr-icon', alt: '', width: 16, height: 16, draggable: 'false' });
    const addr = h('input', { class: 'w95-input ex-addr', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Address' });
    const tree = h('ul', { class: 'w95-tree ex-tree', tabindex: '0' });
    const treePane = h('div', { class: 'ex-treepane' }, h('div', { class: 'ex-treehead', text: 'All Folders' }), tree);
    const splitter = h('div', { class: 'w95-splitter' });
    const T = {
      up: kit.tool('tb-up', 'Up One Level', () => goUp()),
      cut: kit.tool('tb-cut', 'Cut', () => clip('cut')), copy: kit.tool('tb-copy', 'Copy', () => clip('copy')), paste: kit.tool('tb-paste', 'Paste', () => paste()),
      del: kit.tool('tb-delete', 'Delete', () => del()), props: kit.tool('tb-props', 'Properties', () => props()),
      large: kit.tool('tb-large', 'Large Icons', () => setView('large')), list: kit.tool('tb-list', 'List', () => setView('list')), details: kit.tool('tb-details', 'Details', () => setView('details')),
      tree: kit.tool('tb-tree', 'Folder Tree', () => setTree(!st.tree)),
    };
    const content = h('div', { class: 'ex-root' },
      h('div', { class: 'w95-toolbar' }, T.up, kit.sep(), T.cut, T.copy, T.paste, kit.sep(), T.del, T.props, kit.sep(), T.large, T.list, T.details, kit.sep(), T.tree),
      h('div', { class: 'ex-addrbar' }, h('span', { text: 'Address' }), h('div', { class: 'ex-addrbox' }, addrIcon, addr)),
      h('div', { class: 'w95-hsplit ex-panes' }, treePane, splitter, view.el));

    // ---- listing ----------------------------------------------------------------------------------------------------
    const isMy = () => st.path === MY;
    function driveItem(d) {
      const empty = d.type === 'floppy' && !os.floppy?.inserted; const pct = d.total ? Math.max(0, Math.min(100, (d.used / d.total) * 100)) : 0;
      return {
        key: 'drive:' + lc(d.letter), name: kit.driveName(d), sortName: d.letter, path: d.letter + '\\', isDir: true, drive: d, wide: true, rank: 0,
        icon: os.icons.url(kit.driveIcon(d), 16), icon32: os.icons.url(kit.driveIcon(d), 32), dropPath: d.type === 'hd' ? d.letter + '\\' : null,
        cells: { type: kit.driveType(d), total: empty ? '' : kit.fmtBytes(d.total), free: empty ? '' : kit.fmtBytes(d.free) }, sortKeys: { total: d.total, free: d.free },
        tip: empty ? 'No disk in the drive' : `${kit.fmtBytes(d.free)} free of ${kit.fmtBytes(d.total)}`,
        extra: () => h('div', { class: 'ex-cap' + (empty ? ' empty' : '') }, h('div', { class: 'ex-capbar' }, h('i', { class: pct > 90 ? 'full' : '', style: { width: pct.toFixed(1) + '%' } })),
          h('span', { text: empty ? 'No disk' : d.type === 'cd' ? `${kit.fmtBytes(d.total)}, read-only` : `${kit.fmtBytes(d.free)} free` })),
      };
    }
    function listing() {
      if (isMy()) {
        const out = fs.drives().map(driveItem);
        if (fs.isDir('C:\\Projects')) out.push({ key: 'go:projects', name: "Chad's Works", icon: os.icons.url('works', 16), icon32: os.icons.url('works', 32), isDir: true, wide: true, rank: 1, go: 'C:\\Projects',
          cells: { type: 'The point of the PC', total: `${total()} works`, free: '' }, tip: `All ${total()} works, one folder each`, extra: () => h('div', { class: 'ex-cap text' }, h('span', { text: `${total()} works inside` })) });
        if (os.apps.has('controlpanel')) out.push({ key: 'app:controlpanel', name: 'Control Panel', icon: os.icons.url('controlpanel', 16), icon32: os.icons.url('controlpanel', 32), isDir: true, wide: true, rank: 2, run: 'controlpanel',
          cells: { type: 'System Folder', total: '', free: '' }, tip: 'Display, sounds, date and time', extra: () => h('div', { class: 'ex-cap text' }, h('span', { text: 'Settings live here' })) });
        return out;
      }
      const cutSet = (() => { const c = os.clipboard.get(); return c?.type === 'files' && c.op === 'cut' ? new Set(c.paths.map(lc)) : null; })();
      let list = []; try { list = fs.list(st.path); } catch { list = []; }
      return list.filter((e) => !e.attrs?.hidden).map((e) => { const it = kit.entryItem(e); if (cutSet?.has(lc(e.path))) it.cut = true; return it; });
    }
    function refresh({ keep = true } = {}) {
      clearTimeout(refreshT);
      if (!isMy() && !fs.isDir(st.path)) { let p = st.path; while (!kit.isRoot(p) && !fs.isDir(p)) p = fs.dirname(p); st.path = fs.isDir(p) ? fs.real(p) : MY; keep = false; }
      const cols = isMy() ? DRIVE_COLUMNS : kit.FILE_COLUMNS;
      if (view.columns !== cols) { if (!cols.some((c) => c.id === view.sort.col)) { view.sort.col = 'name'; view.sort.dir = 1; } view.setColumns(cols); }
      view.setItems(listing(), { keep });
      view.el.dataset.drop = isMy() ? '' : st.path; if (isMy()) delete view.el.dataset.drop;
      const en = isMy() ? null : fs.stat(st.path);
      const name = isMy() ? MY : kit.isRoot(st.path) ? kit.driveName(fs.drives().find((d) => lc(d.letter) === lc(st.path.slice(0, 2))) || { letter: st.path.slice(0, 2), label: '' }) : en.name;
      win?.setTitle(st.tree ? `Exploring - ${name}` : name);
      const icon = isMy() ? 'computer' : kit.isRoot(st.path) ? kit.driveIcon(fs.drives().find((d) => lc(d.letter) === lc(st.path.slice(0, 2)))) : en.meta?.icon || 'folder-open';
      win?.setIcon(icon); addrIcon.src = os.icons.url(icon, 16);
      if (document.activeElement !== addr) addr.value = st.path;
      renderTree(); updateStatus(); updateTools(); updateChecks();
    }
    const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(() => { if (win.closed) return; if (view.renaming) { refreshSoon(); return; } refresh(); }, 50); };

    async function navigate(path, { sel = null } = {}) {
      if (path !== MY) {
        let real = null; try { real = fs.isDir(path) ? fs.real(path) : null; } catch { real = null; }
        if (!real) { os.dialog.alert({ title: 'Chadows Explorer', icon: 'error', parent: win, text: `Cannot find '${path}'.\n\nIt may have been moved, renamed, or recycled.` }); return false; }
        if (lc(real) === lc(BIN) && os.apps.has('recycle')) { os.launch('recycle'); return false; }
        if (!(await kit.ready(real, win))) return false;
        path = real;
        for (let p = path; ; p = fs.dirname(p)) { st.expanded.add(lc(p)); if (kit.isRoot(p)) break; }
      }
      st.path = path; refresh({ keep: false });
      if (sel) view.select([sel]);
      if (!st.treeFocus) view.focus();
      return true;
    }
    const goUp = () => { if (isMy()) return; navigate(kit.isRoot(st.path) ? MY : fs.dirname(st.path), { sel: kit.isRoot(st.path) ? 'drive:' + lc(st.path.slice(0, 2)) : st.path }); };
    function openItem(it) {
      if (it.run) { os.launch(it.run); return; }
      if (it.go) { navigate(it.go); return; }
      if (it.isDir) { navigate(it.path); return; }
      os.open(it.path);
    }

    // ---- status + toolbar state ---------------------------------------------------------------------------------------
    function updateStatus() {
      if (!win) return;
      const sel = view.selected(), all = view.items;
      if (isMy()) { win.setStatus(sel.length === 1 && sel[0].tip ? [sel[0].tip.replace(/\n/g, ' · ')] : [`${all.length} object(s)`, `${total()} works on board`]); return; }
      const sum = (list) => list.reduce((s, i) => s + (i.isDir ? 0 : kit.sizeOf(i.entry)), 0);
      const d = fs.drives().find((x) => lc(x.letter) === lc(st.path.slice(0, 2)));
      if (sel.length) {
        const proj = sel.length === 1 && sel[0].entry?.meta?.projectId ? kit.projectOf(sel[0].entry.meta.projectId) : null;
        win.setStatus([proj && sel[0].isDir ? `${proj.name}: ${proj.type}, ${proj.status}` : `${sel.length} object(s) selected`, kit.fmtBytes(sum(sel))]);
      } else win.setStatus([`${all.length} object(s)`, `${kit.fmtBytes(sum(all))}${d ? ` (Disk free space: ${kit.fmtBytes(d.free)})` : ''}`]);
    }
    function updateTools() {
      const sel = view.selected().filter((i) => i.path && !i.drive);
      T.up.disabled = isMy(); T.cut.disabled = T.copy.disabled = T.del.disabled = !sel.length; T.props.disabled = false;
      T.paste.disabled = isMy() || !kit.canPaste();
    }
    function updateChecks() {
      for (const v of ['large', 'list', 'details']) T[v].classList.toggle('on', view.view === v);
      T.tree.classList.toggle('on', st.tree);
    }
    function setView(v) { st.view = v; S.set('explorer.view', v); view.setView(v); updateChecks(); }
    function setTree(on) { st.tree = !!on; treePane.hidden = splitter.hidden = !st.tree; const b = win.bounds; if (st.tree && b && b.w < 600 && win.state === 'normal') win.resize(Math.min(640, os.workArea().w - 8), b.h); refresh(); }

    // ---- file operations ----------------------------------------------------------------------------------------------
    const selPaths = () => view.selected().filter((i) => i.path && !i.drive).map((i) => i.path);
    function clip(op) { const paths = selPaths(); if (!paths.length) return; os.clipboard.set({ type: 'files', paths, op }); }
    async function paste(dest = st.path) { if (isMy() || !kit.canPaste()) { os.sound.play('ding'); return; } await kit.paste(dest, win); refresh(); }
    async function del(permanent = false) { const paths = selPaths(); if (!paths.length) return; await kit.recycle(paths, { parent: win, permanent }); refresh(); view.focus(); }
    function props() {
      const sel = view.selected();
      if (sel.length === 1) { if (sel[0].run) { os.launch(sel[0].run); return; } kit.properties(sel[0].go || sel[0].path, win); return; }
      if (sel.length > 1) { const bytes = sel.reduce((s, i) => s + (i.isDir ? 0 : kit.sizeOf(i.entry)), 0); os.dialog.alert({ title: 'Properties', icon: 'info', parent: win, text: `${sel.length} items selected.\n\n${sel.filter((i) => !i.isDir).length} Files, ${sel.filter((i) => i.isDir).length} Folders\n${kit.fmtBytes(bytes)} in the files` }); return; }
      if (isMy()) { if (os.apps.has('about')) os.launch('about'); return; }
      kit.properties(st.path, win);
    }
    function rename(it, name) {
      try { const out = fs.rename(it.path, name); refresh(); view.select([out]); }
      catch (e) {
        const about = kit.explain(e, e.code === 'EEXIST' ? e.path : it.path);
        os.dialog.alert({ title: 'Error Renaming File', icon: 'error', parent: win, text: /^(EINVAL|ENAMETOOLONG)$/.test(e.code) ? about : `Cannot rename ${about}` }); refresh();
      }
    }
    function create(kind) {
      if (isMy()) { os.dialog.alert({ title: 'Chadows Explorer', icon: 'info', parent: win, text: 'You cannot make new things directly in My Computer. Open a drive first; C: has room.' }); return; }
      try {
        const name = kind === 'folder' ? kit.uniqueName(st.path, 'New Folder') : kit.uniqueName(st.path, 'New Text Document', '.txt');
        const p = fs.join(st.path, name);
        if (kind === 'folder') fs.mkdir(p); else fs.write(p, '');
        refresh(); view.select([p]); view.focus(); view.startRename(lc(p)); os.sound.play('click');
      } catch (e) { os.dialog.alert({ title: 'New', icon: 'error', parent: win, text: `Cannot create ${kit.explain(e, st.path)}` }); }
    }
    async function drop(paths, dest, ev) {
      const sameDrive = paths.every((p) => lc(p.slice(0, 2)) === lc(dest.slice(0, 2)));
      await kit.transfer(paths, dest, ev?.ctrlKey || !sameDrive ? 'copy' : 'move', win);
      refresh();
    }

    // ---- menus --------------------------------------------------------------------------------------------------------
    const newMenu = () => [{ label: '&Folder', icon: 'folder', action: () => create('folder') }, { label: '&Text Document', icon: 'file-text', action: () => create('text') }];
    const viewMenu = () => [
      { label: 'Lar&ge Icons', radio: true, checked: view.view === 'large', action: () => setView('large') }, { label: '&List', radio: true, checked: view.view === 'list', action: () => setView('list') },
      { label: '&Details', radio: true, checked: view.view === 'details', action: () => setView('details') }];
    const arrangeMenu = () => view.columns.map((c) => ({ label: `by ${c.label}`, radio: true, checked: view.sort.col === c.id, action: () => { view.sortBy(c.id, 1); } }));
    function itemMenu(it) {
      const sel = view.selected(); const en = it.entry; const one = sel.length === 1; const real = !!it.path && !it.drive;
      const proj = en?.meta?.projectId ? kit.projectOf(en.meta.projectId) : null;
      const withItems = one && en ? kit.openWith(en) : [];
      return [
        { label: '&Open', action: () => sel.slice(0, 6).forEach(openItem) },
        proj && { label: 'Open &Project', icon: os.icons.project(proj, 16), action: () => os.openProject(proj.id) },
        it.isDir && it.path && { label: '&Explore', action: () => os.launch('explorer', { path: it.path, tree: true }) },
        withItems.length > 0 && { label: 'Open Wit&h', items: withItems },
        one && en && IMAGE_EXT.includes(en.ext) && en.meta?.url && { label: 'Set as &Wallpaper', action: () => kit.setWallpaper(en) },
        { separator: true },
        real && { label: 'Cu&t', action: () => clip('cut') }, real && { label: '&Copy', action: () => clip('copy') },
        it.isDir && real && { label: '&Paste', disabled: !kit.canPaste(), action: () => paste(it.path) },
        real && { separator: true },
        real && { label: '&Delete', action: () => del() }, real && { label: 'Rena&me', disabled: !one, action: () => view.startRename(it.key) },
        real && { separator: true },
        { label: 'P&roperties', action: () => props() },
      ].filter(Boolean);
    }
    const backgroundMenu = () => [
      { label: '&View', items: viewMenu }, { label: 'Arrange &Icons', items: arrangeMenu }, { label: 'R&efresh', action: () => refresh() },
      { separator: true }, { label: '&Paste', disabled: isMy() || !kit.canPaste(), action: () => paste() },
      { separator: true }, { label: 'Ne&w', disabled: isMy(), items: newMenu },
      { separator: true }, { label: 'P&roperties', action: () => { view.select([]); props(); } },
    ];
    const go = (label, path, icon) => ({ label, icon, disabled: path !== MY && !fs.isDir(path), action: () => navigate(path) });
    const menubar = [
      { label: '&File', items: () => { const sel = view.selected(); const real = sel.some((i) => i.path && !i.drive); return [
        { label: '&Open', disabled: !sel.length, action: () => sel.slice(0, 6).forEach(openItem) },
        { label: 'Ne&w', disabled: isMy(), items: newMenu }, { separator: true },
        { label: '&Delete', shortcut: 'Del', disabled: !real, action: () => del() }, { label: 'Rena&me', shortcut: 'F2', disabled: !(real && sel.length === 1), action: () => view.startRename(sel[0].key) },
        { label: 'P&roperties', shortcut: 'Alt+Enter', action: () => props() }, { separator: true }, { label: '&Close', action: () => win.close() }]; } },
      { label: '&Edit', items: () => { const real = selPaths().length > 0; return [
        { label: 'Cu&t', shortcut: 'Ctrl+X', disabled: !real, action: () => clip('cut') }, { label: '&Copy', shortcut: 'Ctrl+C', disabled: !real, action: () => clip('copy') },
        { label: '&Paste', shortcut: 'Ctrl+V', disabled: isMy() || !kit.canPaste(), action: () => paste() }, { separator: true },
        { label: 'Select &All', shortcut: 'Ctrl+A', action: () => { view.selectAll(); view.focus(); } },
        { label: '&Invert Selection', action: () => { const cur = new Set(view.selected().map((i) => i.key)); view.select(view.items.filter((i) => !cur.has(i.key)).map((i) => i.key)); } }]; } },
      { label: '&View', items: () => [{ label: 'Folder &Tree', checked: st.tree, action: () => setTree(!st.tree) }, { separator: true }, ...viewMenu(), { separator: true },
        { label: 'Arrange &Icons', items: arrangeMenu }, { label: '&Refresh', shortcut: 'F5', action: () => refresh() }] },
      { label: '&Go', items: () => [{ label: '&Up One Level', shortcut: 'Backspace', disabled: isMy(), action: goUp }, { separator: true },
        go('My &Computer', MY, 'computer'), go('My &Projects', 'C:\\Projects', 'works'), go('My &Documents', 'C:\\My Documents', 'documents'), go('The &CD (D:)', 'D:\\', 'drive-cd'), { separator: true },
        { label: '&Recycle Bin', icon: 'recycle-empty', disabled: !os.apps.has('recycle'), action: () => os.launch('recycle') },
        { label: '&Find Files or Folders...', icon: 'find', disabled: !os.apps.has('find'), action: () => os.launch('find', { dir: isMy() ? 'C:\\' : st.path }) }] },
      { label: '&Help', items: () => [
        { label: '&Where are the works?', action: () => navigate('C:\\Projects') },
        { label: '&Help Topics', disabled: !os.apps.has('welcome'), action: () => os.launch('welcome') }, { separator: true },
        { label: '&About Chadows Explorer', action: () => os.dialog.box({ title: 'About Chadows Explorer', icon: 'explorer', parent: win, buttons: ['OK', 'Show Me the Works'],
          text: `Chadows Explorer\nVersion ${os.version || '4.00'}\n\nA file manager with exactly one agenda: getting you into C:\\Projects, where ${total()} works are filed one folder each.\n\nF2 renames. Delete recycles. Dragging onto a folder moves. Typing a work's name in the Address bar opens it.` }).then((r) => { if (r === 'Show Me the Works') navigate('C:\\Projects'); }) }] },
    ];

    // ---- folder tree --------------------------------------------------------------------------------------------------
    const hasSubdirs = (p) => { try { return fs.list(p).some((e) => e.type === 'dir' && !e.attrs?.hidden); } catch { return false; } };
    function renderTree() {
      if (!st.tree) return;
      const keepScroll = tree.scrollTop; tree.textContent = '';
      const node = (label, path, icon, kids, key = lc(path)) => {
        const open = st.expanded.has(key); const expandable = typeof kids === 'function';
        const twist = expandable ? h('span', { class: 'w95-twist' + (open ? '' : ' closed') }) : h('span', { class: 'ex-notwist' });
        const row = h('div', { class: 'w95-row' + (lc(st.path) === key || (path === MY && isMy()) ? ' sel' : ''), 'data-path': path, 'data-key': key, 'data-drop': path !== MY && lc(path) !== lc(BIN) && /^c:/i.test(path) ? path : null },
          twist, h('img', { alt: '', draggable: 'false', width: 16, height: 16, src: os.icons.url(open && icon === 'folder' ? 'folder-open' : icon, 16) }), h('span', { text: label }));
        const li = h('li', {}, row);
        if (expandable && open) { const list = kids(); if (list.length) li.append(h('ul', {}, list)); }
        return li;
      };
      const dirNodes = (p) => { let list = []; try { list = fs.list(p).filter((e) => e.type === 'dir' && !e.attrs?.hidden); } catch { list = []; }
        return list.map((e) => node(e.name, e.path, lc(e.path) === lc(BIN) ? (kit.bin.count() ? 'recycle-full' : 'recycle-empty') : e.meta?.icon || 'folder', lc(e.path) !== lc(BIN) && hasSubdirs(e.path) ? () => dirNodes(e.path) : null)); };
      tree.append(node(MY, MY, 'computer', () => fs.drives().map((d) => node(kit.driveName(d), d.letter + '\\', kit.driveIcon(d), (d.type !== 'floppy' || os.floppy?.inserted) && hasSubdirs(d.letter + '\\') ? () => dirNodes(d.letter + '\\') : null)), 'my'));
      tree.scrollTop = keepScroll;
      const cur = tree.querySelector('.w95-row.sel'); if (cur) { const top = cur.offsetTop, bottom = top + cur.offsetHeight; if (top < tree.scrollTop) tree.scrollTop = Math.max(0, top - 4); else if (bottom > tree.scrollTop + tree.clientHeight) tree.scrollTop = bottom - tree.clientHeight + 4; }
    }
    tree.addEventListener('pointerdown', (e) => {
      const row = e.target.closest('.w95-row'); if (!row || e.button !== 0) return;
      st.treeFocus = true;
      const key = row.dataset.key;
      if (e.target.closest('.w95-twist')) { if (st.expanded.has(key)) st.expanded.delete(key); else st.expanded.add(key); os.sound.play('click'); renderTree(); return; }
      os.sound.play('click'); st.expanded.add(key); navigate(row.dataset.path);
    });
    tree.addEventListener('dblclick', (e) => { const row = e.target.closest('.w95-row'); if (!row || e.target.closest('.w95-twist')) return; const key = row.dataset.key; if (st.expanded.has(key) && lc(st.path) !== key) st.expanded.delete(key); renderTree(); });
    tree.addEventListener('contextmenu', (e) => { const row = e.target.closest('.w95-row'); if (!row) return; const p = row.dataset.path;
      os.menu.fromEvent(e, [{ label: '&Open', action: () => navigate(p) }, { label: '&Explore in New Window', action: () => os.launch('explorer', { path: p, tree: true }) }, { separator: true },
        { label: '&Paste', disabled: p === MY || !kit.canPaste(), action: () => paste(p) }, { separator: true }, { label: 'P&roperties', disabled: p === MY && !os.apps.has('about'), action: () => (p === MY ? os.launch('about') : kit.properties(p, win)) }]); });
    view.el.addEventListener('pointerdown', () => { st.treeFocus = false; }, true);
    function treeKey(e) {
      const rows = [...tree.querySelectorAll('.w95-row')]; const i = rows.findIndex((r) => r.classList.contains('sel')); if (i < 0) return false;
      const row = rows[i], key = row.dataset.key;
      if (e.key === 'ArrowDown' && rows[i + 1]) { navigate(rows[i + 1].dataset.path); return true; }
      if (e.key === 'ArrowUp' && rows[i - 1]) { navigate(rows[i - 1].dataset.path); return true; }
      if (e.key === 'ArrowRight') { if (!st.expanded.has(key)) { st.expanded.add(key); renderTree(); } else if (rows[i + 1]) navigate(rows[i + 1].dataset.path); return true; }
      if (e.key === 'ArrowLeft') { if (st.expanded.has(key) && row.querySelector('.w95-twist')) { st.expanded.delete(key); renderTree(); } else goUp(); return true; }
      return false;
    }

    // ---- address bar ----------------------------------------------------------------------------------------------------
    addr.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { addr.value = st.path; view.focus(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault(); e.stopPropagation();
      const text = addr.value.trim().replace(/^"|"$/g, ''); if (!text) { addr.value = st.path; return; }
      os.sound.play('click');
      if (/^my computer$/i.test(text)) { navigate(MY); return; }
      let p = null; try { p = fs.normalize(text, isMy() ? 'C:\\' : st.path); } catch { p = null; }
      if (p && /^[a-z]:|^\\|^\.|^[^:]+$/i.test(text) && fs.isDir(p)) { navigate(p).then((ok) => { if (!ok) addr.value = st.path; }); return; }
      if (p && fs.isFile(p)) { os.open(fs.real(p)); addr.value = st.path; return; }
      if (os.run(text)) { addr.value = st.path; return; }
      os.dialog.alert({ title: 'Chadows Explorer', icon: 'error', parent: win, text: `Cannot find '${text}'.\n\nType a path (C:\\Projects), a program (notepad), a web address, or the name of one of Chad's works.` });
      addr.value = st.path;
    });
    addr.addEventListener('focus', () => addr.select());

    // ---- window ---------------------------------------------------------------------------------------------------------
    win = os.wm.create({
      title: 'Chadows Explorer', icon: 'explorer', appId: 'explorer', className: 'ex-window', width: st.tree ? 640 : 500, height: st.tree ? 400 : 344, minWidth: 300, minHeight: 200,
      menubar, statusbar: ['', ''], content,
    });
    win.navigate = navigate; win.view = view; Object.defineProperty(win, 'path', { get: () => st.path });
    treePane.hidden = splitter.hidden = !st.tree;
    win.on('key', (e) => {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const k = e.key, ctrl = e.ctrlKey;
      if (k === 'Backspace') { e.preventDefault(); goUp(); os.sound.play('click'); return; }
      if (k === 'F5') { e.preventDefault(); refresh(); return; }
      if (k === 'Delete') { e.preventDefault(); del(e.shiftKey); return; }
      if (ctrl && (k === 'c' || k === 'C')) { e.preventDefault(); clip('copy'); return; }
      if (ctrl && (k === 'x' || k === 'X')) { e.preventDefault(); clip('cut'); return; }
      if (ctrl && (k === 'v' || k === 'V')) { e.preventDefault(); paste(); return; }
      if (e.altKey && k === 'Enter') { e.preventDefault(); props(); return; }
      if (k === 'F4' && !e.altKey) { e.preventDefault(); addr.focus(); return; }
      if (st.tree && st.treeFocus && treeKey(e)) { e.preventDefault(); return; }
      if (view.handleKey(e)) e.preventDefault();
    });
    const offs = [fs.on(refreshSoon), os.on('clipboard', refreshSoon), os.on('floppy', refreshSoon), S.on('recycle.index', refreshSoon)];
    win.on('close', () => { clearTimeout(refreshT); for (const off of offs) off(); });
    navigate(start, { sel: select }).then((ok) => { if (!ok && !win.closed) navigate(MY); });
    return win;
  }

  os.registerApp({
    id: 'explorer', name: 'Chadows Explorer', icon: 'explorer', exe: 'EXPLORER.EXE', startMenu: 'Programs',
    desktop: { label: 'My Computer', icon: 'computer', order: 10, args: { path: MY } },
    launch,
  });
}
