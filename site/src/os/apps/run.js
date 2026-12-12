// Run… — a front end for os.run(cmdline). Anything os.run understands works here: a program (notepad), a program
// with a file (notepad C:\AUTOEXEC.BAT), a folder or file path, a web address, or the name / id of one of Chad's works.
//
//   os.launch('run', { value })          settings: run.history (most recent first, 12 kept)
export default function install(os, ctx) {
  const h = os.h, ui = os.ui, S = os.settings;

  function launch(args = {}) {
    let win = null;
    const history = () => (Array.isArray(S.get('run.history')) ? S.get('run.history') : []);
    const input = h('input', { class: 'w95-input w95-grow', type: 'text', spellcheck: 'false', autocomplete: 'off', value: args.value ?? history()[0] ?? '' });
    const drop = h('button', { class: 'w95-combo-btn', type: 'button', tabindex: '-1', 'aria-label': 'Recent commands' });
    const ok = ui.button('OK', go, { def: true });
    const sync = () => { ok.disabled = !input.value.trim(); };
    function suggestions() {
      const out = history().slice(0, 8);
      for (const s of ['notepad', 'C:\\Projects', 'cmd', (ctx.PROJECTS || [])[0]?.name].filter(Boolean)) if (out.length < 10 && !out.some((x) => x.toLowerCase() === s.toLowerCase()) && (s !== 'notepad' || os.apps.has('notepad')) && (s !== 'cmd' || os.apps.has('terminal')) && (s !== 'C:\\Projects' || os.fs.isDir(s))) out.push(s);
      return out;
    }
    drop.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (os.menu.isOpen) { os.menu.close(); return; }
      const r = os.localRect(input); const list = suggestions();
      os.menu.popup(list.length ? list.map((s) => ({ label: s.replace(/&/g, '&&'), action: () => { input.value = s; sync(); input.focus(); input.select(); } })) : [{ label: '(Nothing yet)', disabled: true }], r.x, r.y + r.h, { owner: drop, className: 'w95-combo-menu' });
      const m = os.layers.menus.querySelector('.w95-combo-menu'); if (m) m.style.minWidth = (r.w + 16) + 'px';
    });
    function go() {
      const cmd = input.value.trim(); if (!cmd) return;
      let ran = false;
      try { ran = os.run(cmd); } catch (e) { console.error('[run]', e); }
      if (!ran) {
        os.dialog.alert({ title: cmd.length > 40 ? 'Run' : cmd, icon: 'error', parent: win,
          text: `Chadows cannot find '${cmd}'.\n\nCheck the spelling and try again. A program (notepad), a folder (C:\\Projects), a web address, or the name of one of Chad's works will all do.` })
          .then(() => { if (!win.closed) { input.focus(); input.select(); } });
        return;
      }
      S.set('run.history', [cmd, ...history().filter((x) => x.toLowerCase() !== cmd.toLowerCase())].slice(0, 12));
      win.close();
    }
    const browse = typeof os.dialog.openFile === 'function' ? ui.button('Browse...', async () => {
      const path = await os.dialog.openFile({ title: 'Browse', dir: 'C:\\', parent: win });
      if (path) { input.value = /\s/.test(path) ? `"${path}"` : path; sync(); input.focus(); }
    }) : null;
    win = os.wm.create({
      title: 'Run', icon: null, appId: 'run', className: 'run-window', resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true,
      width: 348, height: 'auto',
      content: h('div', { class: 'w95-dialog' },
        h('div', { class: 'w95-dialog-main' }, os.icons.img('run', 32), h('div', { class: 'w95-dialog-text', text: 'Type the name of a program, folder, document, or one of Chad\'s works, and Chadows will open it for you.' })),
        h('div', { class: 'w95-field-row' }, h('span', { text: 'Open:' }), h('span', { class: 'w95-combo w95-grow' }, input, drop)),
        h('div', { class: 'w95-dialog-buttons right' }, ok, ui.button('Cancel', () => win.close()), browse)),
    });
    { const wa = os.workArea(); win.move(8, Math.max(0, wa.h - win.bounds.h - 8)); } // bottom-left, where Run… always lives
    input.addEventListener('input', sync);
    input.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !os.menu.isOpen) { e.preventDefault(); drop.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); } });
    sync(); input.focus({ preventScroll: true }); input.select();
    return win;
  }

  os.registerApp({ id: 'run', name: 'Run', icon: 'run', exe: 'RUN.EXE', single: true, launch,
    onRelaunch(args, win) { const i = win.body.querySelector('input'); if (i) { if (args?.value != null) i.value = args.value; i.focus(); i.select(); } } });
}
