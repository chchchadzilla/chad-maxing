// Recycle Bin — C:\Recycled with a memory. Deleting anything on C: (Explorer, the desktop, Find) moves it here;
// this window lists what is in the bin with where it came from, puts things back, and empties it for good.
// The desktop icon and the window icon switch between empty and full, and emptying plays the recycle sound.
//
//   os.launch('recycle')            single window; relaunching focuses it
import { fileKit } from '../filedialogs.js';

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings;
  const lc = (s) => String(s || '').toLowerCase();
  const total = () => (ctx.PROJECTS || []).length;
  const COLUMNS = [{ id: 'name', label: 'Name', width: 146 }, { id: 'from', label: 'Original Location', width: 160 }, { id: 'when', label: 'Date Deleted', width: 104 }, { id: 'type', label: 'Type', width: 96 }, { id: 'size', label: 'Size', width: 48, align: 'right' }];
  const iconName = () => (kit.bin.count() ? 'recycle-full' : 'recycle-empty');

  function launch() {
    let win = null, refreshT = 0;
    const view = kit.createFileView({
      view: S.get('recycle.view', 'details'), columns: COLUMNS, multi: true, canDrag: false, mixed: true,
      emptyText: () => `The Recycle Bin is empty. Nothing from C:\\Projects is ever in here: the ${total()} works are write-protected, and so is Chad's opinion of them.`,
      onOpen: (it) => kit.properties(it.path, win),
      onSelect: () => update(),
      onContext: (e, it) => os.menu.fromEvent(e, it ? itemMenu() : backgroundMenu()),
    });
    const T = {
      restore: kit.tool('tb-undo', 'Restore the selected items to where they came from', () => restore(), { label: 'Restore' }),
      empty: kit.tool('tb-delete', 'Empty the Recycle Bin', () => empty(), { label: 'Empty Bin' }),
      props: kit.tool('tb-props', 'Properties', () => props()),
      large: kit.tool('tb-large', 'Large Icons', () => setView('large')), list: kit.tool('tb-list', 'List', () => setView('list')), details: kit.tool('tb-details', 'Details', () => setView('details')),
    };
    const content = h('div', { class: 'ex-root' }, h('div', { class: 'w95-toolbar' }, T.restore, T.empty, kit.sep(), T.props, kit.sep(), T.large, T.list, T.details), h('div', { class: 'ex-panes' }, view.el));

    function refresh() {
      clearTimeout(refreshT);
      const items = kit.bin.items().map(({ entry, from, when }) => {
        const it = kit.entryItem(entry);
        it.cells = { ...it.cells, from: fs.dirname(from), when: kit.fmtDate(when) }; it.sortKeys = { ...it.sortKeys, from: lc(from), when: +when };
        it.dropPath = null; it.from = from;
        return it;
      });
      view.setItems(items);
      win?.setIcon(iconName());
      update();
    }
    const refreshSoon = () => { clearTimeout(refreshT); refreshT = setTimeout(() => { if (!win.closed) refresh(); }, 40); };
    function update() {
      if (!win) return;
      const sel = view.selected(), all = view.items;
      const bytes = (list) => list.reduce((s, i) => { let b = kit.sizeOf(i.entry); if (i.isDir) fs.walk(i.path, (x) => { b += kit.sizeOf(x); }); return s + b; }, 0);
      win.setStatus(sel.length ? [`${sel.length} object(s) selected`, kit.fmtBytes(bytes(sel))] : [`${all.length} object(s)`, all.length ? kit.fmtBytes(bytes(all)) : 'Clean']);
      T.restore.disabled = !sel.length; T.empty.disabled = !all.length; T.props.disabled = sel.length !== 1;
      for (const v of ['large', 'list', 'details']) T[v].classList.toggle('on', view.view === v);
    }
    function setView(v) { S.set('recycle.view', v); view.setView(v); update(); }
    function restore() {
      const sel = view.selected(); if (!sel.length) return;
      const n = kit.bin.restore(sel.map((i) => i.entry.name));
      refresh(); view.focus();
      if (n === 1 && sel.length === 1) win.setStatus([`Put back: ${sel[0].from}`, '']);
    }
    async function empty() { await kit.bin.empty(win); refresh(); view.focus(); }
    async function del() { const sel = view.selected(); if (!sel.length) return; await kit.recycle(sel.map((i) => i.path), { parent: win, permanent: true }); refresh(); view.focus(); }
    function props() { const sel = view.selected(); if (sel.length === 1) kit.properties(sel[0].path, win); }
    const itemMenu = () => [{ label: 'R&estore', action: restore }, { separator: true }, { label: '&Delete', action: del }, { separator: true }, { label: 'P&roperties', disabled: view.selected().length !== 1, action: props }];
    const viewMenu = () => ['large', 'list', 'details'].map((v) => ({ label: { large: 'Lar&ge Icons', list: '&List', details: '&Details' }[v], radio: true, checked: view.view === v, action: () => setView(v) }));
    const backgroundMenu = () => [{ label: '&View', items: viewMenu }, { label: 'R&efresh', action: refresh }, { separator: true }, { label: 'Empty Recycle &Bin', disabled: !view.items.length, action: empty }];
    const menubar = [
      { label: '&File', items: () => { const n = view.selected().length; return [
        { label: 'R&estore', disabled: !n, action: restore }, { label: 'Empty Recycle &Bin', disabled: !view.items.length, action: empty }, { separator: true },
        { label: '&Delete', shortcut: 'Del', disabled: !n, action: del }, { label: 'P&roperties', shortcut: 'Alt+Enter', disabled: n !== 1, action: props }, { separator: true }, { label: '&Close', action: () => win.close() }]; } },
      { label: '&Edit', items: () => [{ label: 'Select &All', shortcut: 'Ctrl+A', action: () => { view.selectAll(); view.focus(); } }] },
      { label: '&View', items: () => [...viewMenu(), { separator: true }, { label: '&Refresh', shortcut: 'F5', action: refresh }] },
      { label: '&Help', items: () => [
        { label: '&Go somewhere better (C:\\Projects)', disabled: !os.apps.has('explorer'), action: () => os.launch('explorer', { path: 'C:\\Projects' }) }, { separator: true },
        { label: '&About Recycle Bin', action: () => os.dialog.alert({ title: 'About Recycle Bin', icon: iconName(), parent: win,
          text: `Recycle Bin\n\nDeleted things wait here until you empty it. Restore puts them back where they were.\n\nCapacity: generous. Contents: never any of the ${total()} works. Those are read-only for a reason.` }) }] },
    ];
    win = os.wm.create({ title: 'Recycle Bin', icon: iconName(), appId: 'recycle', className: 'ex-window', width: 600, height: 300, minWidth: 300, minHeight: 180, menubar, statusbar: ['', ''], content });
    win.view = view;
    win.on('key', (e) => {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Delete') { e.preventDefault(); del(); return; }
      if (e.key === 'F5') { e.preventDefault(); refresh(); return; }
      if (e.altKey && e.key === 'Enter') { e.preventDefault(); props(); return; }
      if (view.handleKey(e)) e.preventDefault();
    });
    const offs = [fs.on(({ path }) => { if (lc(path || '').startsWith(lc(kit.BIN))) refreshSoon(); }), S.on('recycle.index', refreshSoon)];
    win.on('close', () => { clearTimeout(refreshT); for (const off of offs) off(); });
    refresh(); view.focus();
    return win;
  }

  const def = {
    id: 'recycle', name: 'Recycle Bin', icon: iconName(), exe: 'RECYCLE.EXE', single: true,
    desktop: { label: 'Recycle Bin', icon: iconName(), order: 30 },
    launch,
  };
  os.registerApp(def);

  // keep the desktop / taskbar icon honest
  let last = iconName(), t = 0;
  const sync = () => { clearTimeout(t); t = setTimeout(() => { const now = iconName(); if (now === last) return; last = now; def.icon = now; def.desktop.icon = now; os.shell?.refresh?.(); }, 60); };
  fs.on(sync); S.on('recycle.index', sync); os.on('state', sync);
}
