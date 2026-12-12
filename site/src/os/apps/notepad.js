// Notepad — plain text, nothing else. Default handler for txt ini log bat sys (and friends); anything else can be
// forced through it with Open With, including .url shortcuts (shown as the little INI file they are).
//
//   os.launch('notepad', { path })                 open a file
//   os.launch('notepad', { text, title })          a scratch document that starts with text in it
import { fileKit, IMAGE_EXT, MEDIA_EXT } from '../filedialogs.js';

const FILTERS = [{ name: 'Text Documents', ext: ['txt'] }, { name: 'Settings and Logs', ext: ['ini', 'log', 'bat', 'sys', 'inf'] }, { name: 'Markdown', ext: ['md'] }, { name: 'All Files', ext: ['*'] }];

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings, ui = os.ui;
  const P = ctx.PROJECTS || [];
  const pick = () => P[Math.floor(Math.random() * P.length)] || null;

  function launch(args = {}) {
    let path = args.path || (args.argv && args.argv[0]) || null;
    try { if (path && fs.isFile(path)) path = fs.real(path); else if (path && !fs.exists(path)) path = fs.normalize(path, 'C:\\My Documents'); } catch { path = null; }

    // pictures and films have no text in them: send them where they belong instead of showing an empty page
    if (path && fs.isFile(path)) {
      const st = fs.stat(path); const m = st.meta || {};
      const app = (IMAGE_EXT.includes(st.ext) && m.url && os.apps.has('imageview')) ? 'imageview' : ((MEDIA_EXT.includes(st.ext) && (m.url || m.sound)) && os.apps.has('media')) ? 'media' : null;
      if (app && !fs.read(path)) {
        const name = os.apps.get(app).name;
        os.dialog.confirm({ title: 'Notepad', icon: 'question', text: `${st.name} is not text. Notepad would show you ${kit.fmtBytes(kit.sizeOf(st))} of nothing.\n\nOpen it in ${name} instead?`, buttons: ['Yes', 'No'] }).then((r) => { if (r === 'Yes') os.launch(app, { path }); });
        return null;
      }
    }

    const st = { path: null, saved: '', wrap: !!S.get('notepad.wrap', false), big: !!S.get('notepad.big', false), find: '', matchCase: false, down: true };
    let win = null, findWin = null;
    const ta = h('textarea', { class: 'w95-textarea np-text', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', wrap: 'off' });
    const content = h('div', { class: 'np-root' }, ta);
    const dirty = () => ta.value !== st.saved;
    const name = () => (st.path ? fs.basename(st.path) : 'Untitled');
    const proj = () => (st.path ? os.works?.fromPath?.(st.path) || null : null);

    function applyLook() { ta.wrap = st.wrap ? 'soft' : 'off'; ta.classList.toggle('wrap', st.wrap); ta.classList.toggle('big', st.big); }
    function status() {
      if (!win) return;
      const pos = ta.selectionStart, before = ta.value.slice(0, pos); const ln = before.split('\n').length, col = pos - before.lastIndexOf('\n');
      const p = proj();
      win.setStatus([p ? `Part of ${p.name} (${p.id})` : st.path ? fs.dirname(st.path) : 'Not saved yet', `Ln ${ln}, Col ${col}`, `${ta.value.length.toLocaleString('en-US')} ${ta.value.length === 1 ? 'char' : 'chars'}`]);
    }
    function title() { win?.setTitle(`${name()} - Notepad`); }
    function setDoc(text, p) { ta.value = String(text ?? '').replace(/\r\n?/g, '\n'); st.saved = ta.value; st.path = p || null; ta.setSelectionRange(0, 0); ta.scrollTop = 0; ta.scrollLeft = 0; title(); status(); }

    function load(p) {
      try {
        const en = fs.stat(p); if (!en || en.type !== 'file') throw Object.assign(new Error('not a file'), { code: 'ENOENT' });
        setDoc(fs.read(p), en.path);
        return true;
      } catch (e) { os.dialog.alert({ title: 'Notepad', icon: 'warning', parent: win, text: `Cannot open ${kit.explain(e, p)}` }); return false; }
    }
    function write(p) {
      try { fs.write(p, ta.value.replace(/\n/g, '\r\n')); st.path = fs.real(p); st.saved = ta.value; title(); status(); os.sound.play('click'); return true; }
      catch (e) { os.dialog.alert({ title: 'Notepad', icon: 'error', parent: win, text: `Cannot save ${kit.explain(e, p)}${e?.code === 'EACCES' ? '\n\nUse Save As and put your copy in My Documents.' : ''}` }); return false; }
    }
    async function saveAs() {
      const [base] = kit.splitName(name());
      const readonly = st.path && (fs.stat(st.path)?.attrs?.readonly || /^d:/i.test(st.path));
      const p = await os.dialog.saveFile({ title: 'Save As', parent: win, dir: st.path && !readonly ? fs.dirname(st.path) : 'C:\\My Documents', name: st.path ? name() : `${base}.txt`, filters: FILTERS });
      return p ? write(p) : false;
    }
    async function save() {
      if (!st.path) return saveAs();
      if (fs.stat(st.path)?.attrs?.readonly || /^d:/i.test(st.path)) {
        const r = await os.dialog.confirm({ title: 'Notepad', icon: 'warning', parent: win, text: `${name()} is read-only.\n\nSave your version under a different name?`, buttons: ['Yes', 'No'] });
        return r === 'Yes' ? saveAs() : false;
      }
      return write(st.path);
    }
    /** → true when it is fine to throw the current text away. */
    async function settle() {
      if (!dirty()) return true;
      const r = await os.dialog.confirm({ title: 'Notepad', icon: 'warning', parent: win, text: `The text in ${st.path || 'the Untitled file'} has changed.\n\nDo you want to save the changes?`, buttons: ['Yes', 'No', 'Cancel'] });
      if (r === 'Yes') return save();
      return r === 'No';
    }
    async function fileNew() { if (await settle()) { setDoc('', null); ta.focus(); } }
    async function fileOpen() {
      if (!(await settle())) return;
      const p = await os.dialog.openFile({ title: 'Open', parent: win, dir: st.path ? fs.dirname(st.path) : 'C:\\My Documents', filters: FILTERS });
      if (p) load(p);
      ta.focus();
    }

    // ---- editing ----------------------------------------------------------------------------------------------------
    function insert(text) {
      ta.focus();
      let ok = false; try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
      if (!ok) { ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); }
      status();
    }
    const selection = () => ta.value.slice(ta.selectionStart, ta.selectionEnd);
    const copy = () => { const s = selection(); if (s) os.clipboard.set(s); };
    const cut = () => { const s = selection(); if (s) { os.clipboard.set(s); insert(''); } };
    // os.clipboard.text is a getter on the kernel (a string); tolerate a function too in case that ever changes
    const clipText = () => { const t = os.clipboard?.text; return String((typeof t === 'function' ? t.call(os.clipboard) : t) || ''); };
    const paste = () => { const t = clipText(); if (t) insert(t.replace(/\r\n?/g, '\n')); else os.sound.play('ding'); };
    const undo = () => { ta.focus(); try { document.execCommand('undo'); } catch { /* nothing to undo */ } status(); };
    function stamp() { const d = new Date(); insert(`${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} ${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`); }
    function reveal(i, len) {
      ta.focus(); ta.setSelectionRange(i, i + len);
      const line = ta.value.slice(0, i).split('\n').length - 1; const lh = st.big ? 20 : 16;
      const top = line * lh; if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - lh * 2) ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
      status();
    }
    function findNext(dir = st.down) {
      if (!st.find) { openFind(); return false; }
      const hay = st.matchCase ? ta.value : ta.value.toLowerCase(), needle = st.matchCase ? st.find : st.find.toLowerCase();
      let i = dir ? hay.indexOf(needle, ta.selectionEnd) : (ta.selectionStart === 0 ? -1 : hay.lastIndexOf(needle, ta.selectionStart - 1));
      if (i < 0) i = dir ? hay.indexOf(needle) : hay.lastIndexOf(needle);   // wrap around once; real Notepad made you scroll back yourself
      if (i < 0) { os.dialog.alert({ title: 'Notepad', icon: 'info', parent: findWin && !findWin.closed ? findWin : win, text: `Cannot find "${st.find}".\n\nIt is not in this file. Start > Find > Files or Folders can look in all the others.` }); return false; }
      reveal(i, needle.length); return true;
    }
    function openFind() {
      if (findWin && !findWin.closed) { findWin.focus(); return; }
      const input = h('input', { class: 'w95-input', type: 'text', spellcheck: 'false', value: selection().split('\n')[0] || st.find, style: { width: '190px' } });
      const mc = ui.check('Match case', st.matchCase, (v) => { st.matchCase = v; });
      const up = ui.radio('np-dir', 'up', 'Up', !st.down, () => { st.down = false; }), down = ui.radio('np-dir', 'down', 'Down', st.down, () => { st.down = true; });
      const go = () => { st.find = input.value; if (!st.find) { os.sound.play('ding'); return; } findNext(); if (findWin && !findWin.closed && !os.wm.active?.modal) input.focus(); };
      const next = ui.button('Find Next', go, { def: true });
      findWin = os.wm.create({
        title: 'Find', icon: null, parent: win, taskbar: false, resizable: false, minimizable: false, maximizable: false, escClose: true, width: 'auto', height: 'auto', className: 'np-find',
        content: h('div', { class: 'np-findgrid' },
          h('div', { class: 'w95-field-row' }, h('span', { text: 'Find what:' }), input),
          h('div', { class: 'w95-col np-findbtns' }, next, ui.button('Cancel', () => findWin.close())),
          h('div', { class: 'w95-field-row np-findopts' }, mc, ui.group('Direction', h('div', { class: 'w95-field-row' }, up, down)))),
      });
      const b = win.bounds; if (b) findWin.move(b.x + 40, b.y + 60);
      input.focus(); input.select();
      findWin.on('close', () => { if (!win.closed) ta.focus(); });
    }
    function goToLine() {
      os.dialog.prompt({ title: 'Go To Line', text: 'Line number:', value: String(ta.value.slice(0, ta.selectionStart).split('\n').length), parent: win }).then((v) => {
        const n = parseInt(v, 10); if (!n || n < 1) return;
        const lines = ta.value.split('\n'); let i = 0; for (let k = 0; k < Math.min(n, lines.length) - 1; k++) i += lines[k].length + 1;
        reveal(i, 0);
      });
    }

    // ---- menus --------------------------------------------------------------------------------------------------------
    const menubar = [
      { label: '&File', items: () => { const p = proj(); return [
        { label: '&New', shortcut: 'Ctrl+N', action: fileNew }, { label: '&Open...', shortcut: 'Ctrl+O', action: fileOpen },
        { label: '&Save', shortcut: 'Ctrl+S', action: save }, { label: 'Save &As...', action: saveAs }, { separator: true },
        p && { label: `Open &Project: ${p.name}`, icon: os.icons.project(p, 16), action: () => os.openProject(p.id) },
        { label: 'Show in &Folder', disabled: !st.path || !os.apps.has('explorer'), action: () => os.launch('explorer', { path: st.path }) }, { separator: true },
        { label: 'E&xit', action: () => win.close() }].filter(Boolean); } },
      { label: '&Edit', items: () => { const sel = ta.selectionStart !== ta.selectionEnd; return [
        { label: '&Undo', shortcut: 'Ctrl+Z', action: undo }, { separator: true },
        { label: 'Cu&t', shortcut: 'Ctrl+X', disabled: !sel, action: cut }, { label: '&Copy', shortcut: 'Ctrl+C', disabled: !sel, action: copy },
        { label: '&Paste', shortcut: 'Ctrl+V', disabled: !clipText(), action: paste }, { label: 'De&lete', shortcut: 'Del', disabled: !sel, action: () => insert('') }, { separator: true },
        { label: 'Select &All', shortcut: 'Ctrl+A', action: () => { ta.focus(); ta.select(); status(); } }, { label: 'Time/&Date', shortcut: 'F5', action: stamp }, { separator: true },
        { label: '&Word Wrap', checked: st.wrap, action: () => { st.wrap = !st.wrap; S.set('notepad.wrap', st.wrap); applyLook(); } },
        { label: '&Big Type', checked: st.big, action: () => { st.big = !st.big; S.set('notepad.big', st.big); applyLook(); } }]; } },
      { label: '&Search', items: () => [{ label: '&Find...', shortcut: 'Ctrl+F', action: openFind }, { label: 'Find &Next', shortcut: 'F3', action: () => findNext() }, { separator: true }, { label: '&Go To Line...', shortcut: 'Ctrl+G', action: goToLine }] },
      { label: '&Help', items: () => { const p = pick(); return [
        { label: '&Help Topics', action: () => os.dialog.alert({ title: 'Notepad Help', icon: 'info', parent: win, text: 'Type. Save. That is the whole program.\n\nCtrl+F finds, F3 finds again, F5 stamps the time and date, Edit > Word Wrap stops the sideways scrolling.\n\nThe works in C:\\Projects are read-only. Save As puts your copy in My Documents.' }) },
        { label: 'Read the &index of all works', disabled: !fs.isFile('C:\\Projects\\INDEX.txt'), action: async () => { if (await settle()) load('C:\\Projects\\INDEX.txt'); } },
        p && { label: `&Surprise me: ${p.name}`, icon: os.icons.project(p, 16), action: () => os.openProject(p.id) }, { separator: true },
        { label: '&About Notepad', action: () => os.dialog.alert({ title: 'About Notepad', icon: 'notepad', parent: win, text: `Notepad\nChadows 95\n\nNo formatting, no autosave, no opinions.\n\nEvery one of the ${P.length} works has an INFO.txt and a STACK.txt that open here. The README.md files open in the Works Viewer, which is prettier and knows it.` }) }].filter(Boolean); } },
    ];

    win = os.wm.create({
      title: 'Untitled - Notepad', icon: 'notepad', appId: 'notepad', className: 'np-window', width: 500, height: 360, minWidth: 220, minHeight: 140,
      menubar, statusbar: ['', '', ''], content,
      onClose: () => settle(),
    });
    applyLook();
    ta.addEventListener('input', status); ta.addEventListener('keyup', status); ta.addEventListener('pointerup', status); ta.addEventListener('select', status);
    ta.addEventListener('copy', () => { const s = selection(); if (s) os.clipboard.set(s); }); ta.addEventListener('cut', () => { const s = selection(); if (s) os.clipboard.set(s); });
    ta.addEventListener('keydown', (e) => { if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) { e.preventDefault(); insert('\t'); } });
    win.on('focus', () => { if (!findWin || findWin.closed) ta.focus({ preventScroll: true }); });
    win.on('close', () => { if (findWin && !findWin.closed) findWin.close({ force: true }); });
    win.on('key', (e) => {
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey && !e.altKey;
      if (ctrl && k === 's') { e.preventDefault(); save(); } else if (ctrl && k === 'o') { e.preventDefault(); fileOpen(); } else if (ctrl && k === 'n') { e.preventDefault(); fileNew(); }
      else if (ctrl && k === 'f') { e.preventDefault(); openFind(); } else if (ctrl && k === 'g') { e.preventDefault(); goToLine(); }
      else if (e.key === 'F3') { e.preventDefault(); findNext(); } else if (e.key === 'F5') { e.preventDefault(); stamp(); }
    });

    if (path && fs.isFile(path)) load(path);
    else if (path) { setDoc('', null); st.path = null; os.dialog.confirm({ title: 'Notepad', icon: 'question', parent: win, text: `Cannot find the file ${path}.\n\nDo you want to create it?`, buttons: ['Yes', 'No'] }).then((r) => { if (r === 'Yes') { try { fs.write(path, ''); load(path); } catch (e) { os.dialog.alert({ title: 'Notepad', icon: 'error', parent: win, text: `Cannot create ${kit.explain(e, path)}` }); } } }); }
    else setDoc(args.text || '', null);
    if (args.title && !st.path) win.setTitle(`${args.title} - Notepad`);
    ta.focus({ preventScroll: true });
    return win;
  }

  os.registerApp({
    id: 'notepad', name: 'Notepad', icon: 'notepad', exe: 'NOTEPAD.EXE', startMenu: 'Programs/Accessories',
    fileTypes: ['txt', 'ini', 'log', 'bat', 'sys', 'inf', 'cfg', 'nfo', 'diz', 'dat'],
    launch,
  });
}
