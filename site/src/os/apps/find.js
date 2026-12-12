// Find — searches the filesystem by name and by text inside files, and the works database at the same time.
//
//   os.launch('find', { query, text, dir, works: true })      everything optional; a query starts the search at once
//
// Names accept * and ? wildcards. Text search reads every text file under "Look in" (in small batches, so Stop works
// and nothing stutters). Works that match come first; double-click opens them in the Works Viewer. Files open with
// whatever opens them.
import { fileKit } from '../filedialogs.js';

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, ui = os.ui;
  const P = ctx.PROJECTS || [];
  const lc = (s) => String(s || '').toLowerCase();
  const COLUMNS = [{ id: 'name', label: 'Name', width: 176 }, { id: 'folder', label: 'In Folder', width: 196 }, { id: 'type', label: 'Type', width: 104 }, { id: 'size', label: 'Size', width: 50, align: 'right' }];

  function launch(args = {}) {
    let win = null, job = 0, timer = 0;
    const st = { running: false, files: 0, works: 0, scanned: 0 };
    const nameIn = h('input', { class: 'w95-input', type: 'text', spellcheck: 'false', autocomplete: 'off', value: args.query || (args.argv || []).join(' ') || '' });
    const textIn = h('input', { class: 'w95-input', type: 'text', spellcheck: 'false', autocomplete: 'off', value: args.text || '' });
    const places = () => [{ value: '*', label: 'Everywhere (all drives)' }, ...fs.drives().filter((d) => d.type !== 'floppy' || os.floppy?.inserted).map((d) => ({ value: d.letter + '\\', label: kit.driveName(d) })),
      { value: 'C:\\Projects', label: "Chad's Works (C:\\Projects)" }, { value: 'C:\\My Documents', label: 'My Documents' }].filter((o) => o.value === '*' || fs.isDir(o.value));
    const start = (() => { try { return args.dir && fs.isDir(args.dir) ? fs.real(args.dir) : '*'; } catch { return '*'; } })();
    const opts = places(); if (!opts.some((o) => lc(o.value) === lc(start))) opts.push({ value: start, label: start });
    const lookIn = ui.select(opts, opts.find((o) => lc(o.value) === lc(start)).value, null, { class: 'w95-select fn-look' });
    const worksChk = ui.check("Include Chad's works", true);
    const findBtn = ui.button('Find Now', () => run(), { def: true }), stopBtn = ui.button('Stop', () => stop(), { disabled: true }), newBtn = ui.button('New Search', () => reset());
    const lens = h('div', { class: 'fn-lens' }, os.icons.img('find', 32));
    const view = kit.createFileView({
      view: 'details', columns: COLUMNS, multi: true, canDrag: false, mixed: true, sortCol: 'rank',
      emptyText: () => (st.running ? 'Looking...' : st.done ? `Nothing matched. Try fewer letters, or one of these: ${hints().join(', ')}.` : `Type part of a name or some text, then Find Now. For example: ${hints().join(', ')}.`),
      onOpen: (it) => openItem(it), onSelect: () => status(),
      onContext: (e, it) => { if (it) os.menu.fromEvent(e, menuFor(it)); },
    });
    const content = h('div', { class: 'fn-root' },
      h('div', { class: 'fn-top' },
        h('div', { class: 'fn-form' }, h('label', { text: 'Named:' }), nameIn, h('label', { text: 'Containing text:' }), textIn, h('label', { text: 'Look in:' }), lookIn, h('span'), worksChk),
        h('div', { class: 'fn-btns' }, findBtn, stopBtn, newBtn, lens)),
      view.el);
    function hints() { const out = new Set(); for (let i = 0; i < 12 && out.size < 3; i++) { const p = P[Math.floor(Math.random() * P.length)]; if (p) out.add(i % 3 === 2 && p.stack?.[0] ? p.stack[0] : p.name.split(/[\s(/]/)[0]); } out.add('*.url'); return [...out]; }

    const matcher = (q) => { q = q.trim(); if (!q) return null; if (/[*?]/.test(q)) { const re = new RegExp('^' + q.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'); return (s) => re.test(s); } const n = lc(q); return (s) => lc(s).includes(n); };
    function workItem(p, why, rank) {
      const dir = os.works?.dirOf(p) || '';
      return { key: 'work:' + p.id, name: p.name, isDir: false, work: p, path: dir || null, rank, icon: os.icons.project(p, 16), icon32: os.icons.project(p, 32),
        cells: { folder: why || p.category, type: `Work ${p.id}`, size: '' }, sortKeys: { folder: lc(p.category), type: ' work', size: 0 }, tip: `${p.type} · ${p.status}\n${p.desc}` };
    }
    function fileItem(en, why) { const it = kit.entryItem(en); it.rank = 10; it.cells = { ...it.cells, folder: why || fs.dirname(en.path) }; it.sortKeys = { ...it.sortKeys, folder: lc(fs.dirname(en.path)) }; it.dropPath = null; return it; }
    const snippet = (text, i, len) => { const a = Math.max(0, i - 18), b = Math.min(text.length, i + len + 26); return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\s+/g, ' ').trim() + (b < text.length ? '…' : ''); };

    function setRunning(on) { st.running = on; findBtn.disabled = on; stopBtn.disabled = !on; lens.classList.toggle('busy', on); status(); }
    function status(msg) {
      if (!win) return;
      const sel = view.selected();
      win.setStatus([msg || (st.running ? `Searching... ${st.scanned} looked at` : st.done ? `${st.files} file(s) found` + (st.works ? `, ${st.works} work(s)` : '') : 'Ready'), sel.length === 1 ? (sel[0].path || '') : sel.length ? `${sel.length} selected` : '']);
    }
    function stop() { if (!st.running) return; job++; clearTimeout(timer); setRunning(false); st.done = true; view.render(); status(); }
    function reset() { stop(); nameIn.value = ''; textIn.value = ''; st.done = false; st.files = st.works = st.scanned = 0; view.setItems([], { keep: false }); win.setTitle('Find: All Files'); status(); nameIn.focus(); }
    function run() {
      const byName = matcher(nameIn.value), text = textIn.value.trim(), needle = lc(text);
      if (!byName && !text) { os.sound.play('ding'); status('Type something to look for first.'); nameIn.focus(); return; }
      stop(); const my = ++job; const items = [];
      st.files = st.works = st.scanned = 0; st.done = false; setRunning(true);
      win.setTitle(`Find: ${[nameIn.value.trim() && `Files named ${nameIn.value.trim()}`, text && `containing "${text}"`].filter(Boolean).join(' ')}`);
      const where = lookIn.value;
      const nq = nameIn.value.trim(), wild = /[*?]/.test(nq);
      // works first
      if (worksChk.input.checked) {
        for (const p of P) {
          let why = null, rank = null;
          if (byName) {
            if (byName(p.name) || lc(p.id) === lc(nq) || lc(p.dos) === lc(nq)) rank = 0;
            else if (!wild && (p.stack || []).some((s) => byName(s))) { rank = 1; why = `Stack: ${(p.stack || []).find((s) => byName(s))}`; }
            else if (!wild && (byName(p.type) || byName(p.category))) rank = 2;
            else continue;
          }
          if (text) {
            const hay = [p.desc, p.metrics, (p.stack || []).join(', '), p.type, p.status, p.name].join('  ·  '); const i = lc(hay).indexOf(needle);
            if (i < 0) continue; why = snippet(hay, i, needle.length); rank ??= 3;
          }
          if (where !== '*' && os.works?.dirOf(p) && !lc(os.works.dirOf(p) + '\\').startsWith(lc(where.replace(/\\?$/, '\\')))) continue;
          items.push(workItem(p, why, rank)); st.works++;
        }
      }
      // then files, in batches
      const queue = []; const roots = where === '*' ? fs.drives().filter((d) => d.type !== 'floppy' || os.floppy?.inserted).map((d) => d.letter + '\\') : [where];
      for (const r of roots) { try { fs.walk(r, (en) => { queue.push(en); }); } catch { /* unreadable */ } }
      let i = 0;
      const batch = () => {
        if (my !== job || win.closed) return;
        const end = Math.min(queue.length, i + (text ? 60 : 400));
        for (; i < end; i++) {
          const en = queue[i]; st.scanned++;
          if (en.attrs?.hidden) continue;
          if (byName && !byName(en.name)) continue;
          let why = null;
          if (text) {
            if (en.type !== 'file' || en.meta?.url || en.meta?.sound || en.size > 300000) continue;
            let body = ''; try { body = fs.read(en.path) || ''; } catch { body = ''; }
            const k = lc(body).indexOf(needle); if (k < 0) continue; why = `${fs.dirname(en.path)}  ·  ${snippet(body, k, needle.length)}`;
          }
          items.push(fileItem(en, why)); st.files++;
          if (st.files >= 400) { i = queue.length; break; }
        }
        view.setItems(items);
        if (i < queue.length) { status(); timer = setTimeout(batch, 16); return; }
        st.done = true; setRunning(false); view.render();
        status(st.files >= 400 ? 'Stopped at 400 files. Narrow it down a little.' : null);
        os.sound.play(items.length ? 'ding' : 'chord');
      };
      view.setItems(items, { keep: false });
      timer = setTimeout(batch, 30);
    }
    function openItem(it) { if (it.work) { os.openProject(it.work.id); return; } if (it.path) os.open(it.path); }
    function menuFor(it) {
      const sel = view.selected(); const p = it.work || (it.entry?.meta?.projectId ? kit.projectOf(it.entry.meta.projectId) : null);
      return [
        { label: '&Open', action: () => sel.slice(0, 6).forEach(openItem) },
        p && !it.work && { label: 'Open &Project', icon: os.icons.project(p, 16), action: () => os.openProject(p.id) },
        it.path && { label: 'Open Containing &Folder', disabled: !os.apps.has('explorer'), action: () => os.launch('explorer', it.work ? { path: it.path } : { path: fs.dirname(it.path), select: it.path }) },
        { separator: true },
        it.entry && { label: '&Delete', action: async () => { await kit.recycle(sel.filter((x) => x.entry).map((x) => x.path), { parent: win }); view.setItems(view.items.filter((x) => !x.entry || fs.exists(x.path))); } },
        it.path && { label: 'P&roperties', action: () => kit.properties(it.path, win) },
      ].filter(Boolean);
    }
    const menubar = [
      { label: '&File', items: () => { const sel = view.selected(); return [
        { label: '&Open', disabled: !sel.length, action: () => sel.slice(0, 6).forEach(openItem) },
        { label: 'Open Containing &Folder', disabled: sel.length !== 1 || !sel[0].path || !os.apps.has('explorer'), action: () => os.launch('explorer', sel[0].work ? { path: sel[0].path } : { path: fs.dirname(sel[0].path), select: sel[0].path }) },
        { separator: true }, { label: '&Close', action: () => win.close() }]; } },
      { label: '&Edit', items: () => [{ label: 'Select &All', shortcut: 'Ctrl+A', action: () => { view.selectAll(); view.focus(); } }] },
      { label: '&View', items: () => COLUMNS.map((c) => ({ label: `Arrange by ${c.label}`, radio: true, checked: view.sort.col === c.id, action: () => view.sortBy(c.id, 1) })) },
      { label: '&Help', items: () => [
        { label: '&Search tips', action: () => os.dialog.alert({ title: 'Find Help', icon: 'info', parent: win, text: `Named: part of a name, or a pattern like *.md or CK-0??.\nContaining text: looks inside every text file, and inside the description, stack and receipts of all ${P.length} works.\n\nWorks are listed first. Double-click one to open it in the Works Viewer.\n\nGood first searches: python, discord, 152,487.` }) },
        { label: 'Just show me &everything Chad made', action: () => { textIn.value = ''; nameIn.value = 'README.md'; worksChk.input.checked = false; lookIn.value = fs.isDir('C:\\Projects') ? 'C:\\Projects' : '*'; run(); } }] },
    ];
    win = os.wm.create({ title: 'Find: All Files', icon: 'find', appId: 'find', className: 'fn-window', width: 560, height: 400, minWidth: 380, minHeight: 260, menubar, statusbar: ['', ''], content });
    win.search = (q, t) => { if (q != null) nameIn.value = q; if (t != null) textIn.value = t; run(); }; win.view = view;
    win.on('key', (e) => {
      const t = e.target; if (t && (t.tagName === 'INPUT' && t.type === 'text')) { if (e.key === 'Escape' && st.running) { e.preventDefault(); stop(); } return; }
      if (e.key === 'Escape') { if (st.running) { e.preventDefault(); stop(); } return; }
      if (t && t.tagName === 'SELECT') return;
      if (e.key === 'Enter' && view.selected().length && document.activeElement === view.el) { e.preventDefault(); view.selected().slice(0, 6).forEach(openItem); return; }
      if (e.key === 'Delete') { const sel = view.selected().filter((x) => x.entry); if (sel.length) { e.preventDefault(); kit.recycle(sel.map((x) => x.path), { parent: win }).then(() => view.setItems(view.items.filter((x) => !x.entry || fs.exists(x.path)))); } return; }
      if (document.activeElement === view.el && view.handleKey(e)) e.preventDefault();
    });
    win.on('close', () => { job++; clearTimeout(timer); });
    status();
    if (nameIn.value.trim() || textIn.value.trim()) run();
    nameIn.focus({ preventScroll: true }); nameIn.select();
    return win;
  }

  os.registerApp({ id: 'find', name: 'Find', menuLabel: 'Find Files', icon: 'find', exe: 'FIND.EXE', launch });
}
