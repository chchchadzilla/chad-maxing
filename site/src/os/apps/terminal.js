// Chadows 95 - the Chad-DOS Prompt (CMD.EXE / COMMAND.COM).
//
//   os.launch('terminal')                          a prompt in C:\
//   os.launch('terminal', { cwd: 'C:\\Projects' }) a prompt somewhere else
//   os.launch('terminal', { command: 'python' })   a prompt that types a command first (os.run('terminal git log') does this)
//   os.launch('terminal', { dos: true })           full screen ("Restart in Chad-DOS mode")
//
// The window is a toolbar plus an 80-column console (shell/console.js). The interpreter is shell/shell.js; commands
// are registered by shell/cmd-dos.js, cmd-admin.js, pytools.js, git.js, chode.js and sqlite.js. shell/tools.js puts the
// tool folders on the disk and remembers `pip install chode`.
//
// Keys: Up/Down history, Tab completes (Shift+Tab backwards), Ctrl+C interrupts (or copies when text is selected),
// Ctrl+V / Shift+Insert paste, Alt+Enter full screen, F7 history list, F3 repeat, PageUp/PageDown scroll,
// Ctrl+Z or Ctrl+D then Enter = end of input (leaves python, copy con, sqlite3).
import { createConsole } from '../shell/console.js';
import { createShell } from '../shell/shell.js';
import { installDos } from '../shell/cmd-dos.js';
import { installAdmin } from '../shell/cmd-admin.js';
import { installPython } from '../shell/pytools.js';
import { installGit } from '../shell/git.js';
import { installChode } from '../shell/chode.js';
import { installSqlite } from '../shell/sqlite.js';
import { setupTools } from '../shell/tools.js';

const FONTS = [['0', 'Auto'], ['12', '5 x 12'], ['14', '6 x 14'], ['16', '6 x 16'], ['18', '7 x 18'], ['20', '8 x 20'], ['22', '9 x 22'], ['24', '10 x 24']];
const CHROME_W = 10 + 16 + 8;   // console padding + scrollbar + the sunken frame around it
const TOOL_ICONS = {
  'term-copy': (c, k) => { const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * k, y * k, w * k, h * k); }; r(2, 1, 8, 10, '#000'); r(3, 2, 6, 8, '#fff'); r(6, 5, 8, 10, '#000'); r(7, 6, 6, 8, '#fff'); r(8, 8, 4, 1, '#000080'); r(8, 10, 4, 1, '#000080'); r(8, 12, 3, 1, '#000080'); },
  'term-paste': (c, k) => { const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * k, y * k, w * k, h * k); }; r(2, 2, 10, 12, '#000'); r(3, 3, 8, 10, '#b08040'); r(5, 1, 4, 3, '#000'); r(6, 2, 2, 1, '#c0c0c0'); r(7, 6, 8, 9, '#000'); r(8, 7, 6, 7, '#fff'); r(9, 9, 4, 1, '#000080'); r(9, 11, 4, 1, '#000080'); },
  'term-full': (c, k) => { const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * k, y * k, w * k, h * k); }; r(1, 2, 14, 12, '#000'); r(2, 3, 12, 10, '#000080'); r(3, 4, 4, 1, '#fff'); r(3, 4, 1, 4, '#fff'); r(9, 11, 4, 1, '#fff'); r(12, 8, 1, 4, '#fff'); r(5, 6, 1, 1, '#fff'); r(6, 7, 1, 1, '#fff'); r(10, 9, 1, 1, '#fff'); r(9, 8, 1, 1, '#fff'); },
  'term-help': (c, k) => { const r = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x * k, y * k, w * k, h * k); }; r(5, 2, 6, 2, '#000080'); r(4, 3, 2, 3, '#000080'); r(10, 3, 2, 4, '#000080'); r(8, 6, 3, 2, '#000080'); r(7, 8, 2, 2, '#000080'); r(7, 12, 2, 2, '#000080'); },
};

export default function install(os, ctx) {
  const h = os.h;
  for (const [name, draw] of Object.entries(TOOL_ICONS)) if (!os.icons.has?.(name)) os.icons.register(name, (c, size) => draw(c, size / 16));
  let tools = null;
  const getTools = () => tools || (tools = setupTools(os, ctx));
  let fsLayer = null;
  const layer = () => { if (!fsLayer || !fsLayer.isConnected) { fsLayer = h('div', { class: 'term-fs', hidden: true }); (os.layers?.screen || os.root).append(fsLayer); } return fsLayer; };
  const S = (k, d) => { try { const v = os.settings.get(k); return v == null ? d : v; } catch { return d; } };
  const save = (k, v) => { try { os.settings.set(k, v); } catch { /* storage unavailable */ } };

  function launch(args = {}) {
    const con = createConsole(os, { cols: 80, onBell: () => { try { os.sound.play('beep'); } catch { /* muted */ } } });
    const look = S('terminal.color', null); if (Array.isArray(look) && look.length === 2 && look[0] !== look[1]) con.setColor(look[0] & 15, look[1] & 15);
    const fontSel = os.ui.select(FONTS.map(([value, label]) => ({ value, label })), String(S('terminal.font', 0)), (v) => { con.setFont(Number(v) || 0); save('terminal.font', Number(v) || 0); fitWindow(); con.focus(); }, { class: 'w95-select term-font', title: 'Font size', 'aria-label': 'Font size' });
    const tool = (icon, tip, fn) => h('button', { class: 'w95-tool', type: 'button', title: tip, 'aria-label': tip, 'data-tip': tip, onclick: () => { fn(); con.focus(); } }, h('img', { src: os.icons.url(icon, 16), width: 16, height: 16, alt: '', draggable: 'false' }));
    const bFull = tool('term-full', 'Full screen (Alt+Enter)', () => toggleFull());
    const toolbar = h('div', { class: 'w95-toolbar term-toolbar' }, fontSel, h('span', { class: 'w95-sep' }),
      tool('term-copy', 'Copy (select text first)', () => { if (!con.copy()) os.sound.play('beep'); }), tool('term-paste', 'Paste', () => con.pasteClipboard()), h('span', { class: 'w95-sep' }), bFull, h('span', { class: 'w95-sep' }),
      tool('term-help', 'Type HELP', () => { if (!con.busy) con.type('help\n'); else os.sound.play('beep'); }));
    const holder = h('div', { class: 'term-holder' }, con.el);
    const root = h('div', { class: 'term-app' }, toolbar, holder);

    const fs0 = Number(S('terminal.font', 0)) || 0; con.fontPx = fs0;
    const sizeFor = (px) => { const wa = os.workArea(); const w = Math.min(wa.w, Math.ceil(80 * 0.4 * px) + CHROME_W + 8); const rows = Math.max(10, Math.min(25, Math.floor((wa.h - 86) / px))); return { w, h: Math.min(wa.h, rows * px + 4 + 30 + 28 + 8) }; };
    const startPx = fs0 || (os.workArea().w >= 760 ? 20 : 16); const sz = sizeFor(startPx);
    const win = os.wm.create({ title: 'Chad-DOS Prompt', icon: 'terminal', appId: 'terminal', width: sz.w, height: sz.h, minWidth: 300, minHeight: 160, content: root, className: 'term-win' });
    function fitWindow() { if (win.state !== 'normal' || full) return; if (con.fontPx) { const t = sizeFor(con.fontPx); win.resize(t.w, t.h); } requestAnimationFrame(() => snapRows()); }

    const sh = createShell(os, ctx, con, { win, dos: !!args.dos });
    sh.tools = getTools();
    installDos(sh); installAdmin(sh); installPython(sh); installGit(sh); installChode(sh); installSqlite(sh);
    sh.saveLook = () => save('terminal.color', con.color);
    const baseTitle = () => sh.title || 'Chad-DOS Prompt';
    sh.onTitle = () => { if (!win.closed) win.setTitle(baseTitle() + (sh.running ? ' - ' + sh.running : '')); };
    sh.onBusy = (line) => { const w = line ? (/^\s*@?([^\s/]+)/.exec(line)?.[1] || '') : ''; sh.running = w && !/^(cd|dir|cls|echo|set|type)$/i.test(w) ? w.toUpperCase().slice(0, 24) : null; sh.onTitle(); };

    // working directory / first command
    try {
      const start = args.cwd || (args.path && os.fs.isDir(args.path) ? args.path : null);
      if (start && os.fs.isDir(start)) sh.cwd = start; else sh.cwd = 'C:\\';
    } catch { sh.cwd = 'C:\\'; }
    let first = args.command || null;
    if (!first && args.path && os.fs.isFile(args.path)) { sh.cwd = os.fs.dirname(args.path); first = `"${os.fs.basename(args.path)}"`; }

    // full screen: the console moves to a layer over the whole CRT; the window stays where it was
    let full = false;
    function toggleFull(on = !full) {
      if (win.closed || on === full) return;
      full = on; const L = layer();
      if (full) { L.textContent = ''; L.append(con.el, h('div', { class: 'term-fs-hint', text: 'Alt+Enter returns to the window' })); L.hidden = false; L._owner = win; os.root.classList.add('term-fullscreen'); }
      else { holder.append(con.el); L.hidden = true; L.textContent = ''; L._owner = null; os.root.classList.remove('term-fullscreen'); }
      bFull.classList.toggle('on', full);
      requestAnimationFrame(() => { con.fit(); con.focus(); });
      setTimeout(() => { const hint = L.querySelector('.term-fs-hint'); if (hint) hint.classList.add('gone'); }, 2600);
    }
    sh.toggleFull = toggleFull;

    win.on('key', (e) => {
      if (e.altKey && e.key === 'Enter') { e.preventDefault(); toggleFull(); return; }
      if (e.target === fontSel) return;
      const r = con.key(e);
      if (r === true) e.preventDefault();
    });
    win.on('focus', () => { con.setActive(true); con.focus(); });
    win.on('blur', () => { con.setActive(false); if (full) toggleFull(false); });
    win.on('resize', () => con.fit());
    win.on('close', () => { if (full) toggleFull(false); con.dispose(); });
    const menu = (e) => {
      e.preventDefault();
      const sel = !!con.selectionText();
      os.menu.fromEvent(e, [
        { label: '&Copy', shortcut: 'Ctrl+C', disabled: !sel, action: () => { con.copy(); con.focus(); } },
        { label: '&Paste', shortcut: 'Ctrl+V', action: () => { con.pasteClipboard(); con.focus(); } },
        { label: 'Select &All', action: () => con.selectAll() }, { separator: true },
        { label: 'C&lear Screen', disabled: con.busy, action: () => { con.type('cls\n'); con.focus(); } },
        { label: full ? 'Back to &Window' : '&Full Screen', shortcut: 'Alt+Enter', action: () => toggleFull() }, { separator: true },
        { label: '&Help', disabled: con.busy, action: () => { con.type('help\n'); con.focus(); } },
      ]);
    };
    con.el.addEventListener('contextmenu', menu);

    // trim the window to whole rows, so there is no black band under the last line
    const snapRows = () => { if (win.closed || win.state !== 'normal' || full) return; con.fit(); const extra = Math.round(con.slack || 0); if (extra > 0) { win.resize(win.w, win.h - extra); con.fit(); } };
    requestAnimationFrame(() => { if (win.closed) return; snapRows(); con.setActive(os.wm.active === win); con.focus(); if (args.dos) toggleFull(true); });
    sh.main(first).then(() => { if (!win.closed) { if (full) toggleFull(false); win.close({ force: true }); } }).catch((e) => { if (e?.why !== 'closed') console.error('[terminal] session ended badly', e); });
    win.shell = sh; win.console = con;
    if (args.dos) { const max = win.maximize; win.maximize = (...a) => (full ? undefined : max?.apply(win, a)); }
    return win;
  }

  os.registerApp({
    id: 'terminal', name: 'Chad-DOS Prompt', icon: 'terminal', exe: 'CMD.EXE', startMenu: 'Programs',
    desktop: { label: 'Chad-DOS Prompt', order: 60 },
    launch,
  });
  getTools();
}
