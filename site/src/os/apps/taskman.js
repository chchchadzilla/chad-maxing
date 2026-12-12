// Close Program — Ctrl+Alt+Del. Lists every running window; End Task closes one without asking it first.
// Pressing Ctrl+Alt+Del again while it is open restarts the computer, exactly as the dialog warns.
export default function install(os, ctx) {
  const h = os.h, ui = os.ui;

  function launch() {
    let win = null;
    const tasks = () => os.wm.windows.filter((w) => w !== win && !w.closed && w.taskbar).reverse();
    const list = ui.list([], { style: { height: '112px' }, cls: 'tm-list', onOpen: (it) => { const w = os.wm.byId(it.value); win.close(); w?.focus(); } });
    const endBtn = ui.button('End Task', async () => {
      const w = os.wm.byId(list.value); if (!w) return;
      w.close({ force: true }); os.sound.play('recycle');
    });
    const refresh = () => {
      if (!win || win.closed) return;
      const keep = list.value; const ts = tasks();
      list.setItems(ts.map((w) => ({ value: w.id, label: w.title || '(untitled)', icon: w.icon || 'file-exe' })), keep);
      if (list.index < 0 && ts.length) list.select(ts[0].id);
      endBtn.disabled = !ts.length;
      empty.hidden = !!ts.length;
    };
    const empty = h('div', { class: 'tm-empty', text: 'Nothing is running. Suspiciously tidy.' });
    win = os.wm.create({
      title: 'Close Program', icon: null, appId: 'taskman', className: 'tm-window', modal: true, parent: null, resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true, center: true,
      width: 356, height: 'auto',
      content: h('div', { class: 'w95-dialog', style: { gap: '9px' } },
        h('div', { style: { position: 'relative' } }, list, empty),
        h('div', { class: 'tm-warn' },
          h('p', {}, h('b', { text: 'WARNING:' }), ' Pressing CTRL+ALT+DEL again will restart your computer. You will lose unsaved information in all programs that are running.'),
          h('p', { text: 'End Task does not ask the program how it feels about it.' })),
        h('div', { class: 'w95-dialog-buttons' }, endBtn, ui.button('Shut Down', () => { win.close(); os.shell.shutdownDialog(); }), ui.button('Cancel', () => win.close(), { def: true }))),
    });
    const offs = [os.wm.on('add', refresh), os.wm.on('remove', refresh), os.wm.on('change', refresh)];
    win.on('close', () => offs.forEach((off) => off()));
    refresh(); list.focus({ preventScroll: true });
    return win;
  }

  os.registerApp({
    id: 'taskman', name: 'Close Program', icon: 'taskman', exe: 'TASKMAN.EXE', single: true, launch,
    onRelaunch(args, win) { win.close({ force: true }); os.restart(); },
  });
}
