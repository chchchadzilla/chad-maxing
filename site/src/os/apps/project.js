// Works Viewer — THE presentation of a single work, and the browser for all of them.
//
//   os.launch('project', { id: 'CK-001' })        a work (also what os.openProject and the bus event os:open-project do)
//   os.launch('project', { path: 'C:\\...\\README.md' })   any markdown file; a work's README shows as that work
//   os.launch('project', { category: <name|slug> })  ·  { stack: 'Python' }  ·  {} → the front page
//
// One window (single). Left: tree of categories and works. Right: a document pane that renders the work's README.md
// (headings, bullets, bold, links, code) dressed up with its logo, status lamp, a receipt for the receipts, stack chips
// and link buttons that open Web Wanderer. Back / Forward history, Previous / Next through all works, Show in folder.
import { fileKit } from '../filedialogs.js';

/** Tiny markdown → DOM. Blocks: # headings, paragraphs, - bullets and 1. lists (nested by indent), > quotes, --- rules, ``` code,
 *  | pipe | tables |. Inline: **b**, *i*, `code`, [text](url), ![alt](url) (shown as a link: this viewer has no image loader). */
export function renderMarkdown(os, text, onLink) {
  const h = os.h; const out = h('div', { class: 'pv-md' });
  const inline = (s) => {
    const kids = []; const re = /(\*\*([^*]+)\*\*)|(`([^`]+)`)|(!?\[([^\]]*)\]\(([^)\s]+)\))|(\*([^*\n]+)\*)/g; let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) kids.push(s.slice(last, m.index));
      if (m[1]) kids.push(h('b', { text: m[2] }));
      else if (m[3]) kids.push(h('code', { text: m[4] }));
      else if (m[5]) { const url = m[7]; const a = h('a', { class: 'w95-link', href: /^https?:/i.test(url) ? url : '#', target: '_blank', rel: 'noopener noreferrer', text: m[6] || fileName(url), 'data-tip': url }); a.addEventListener('click', (e) => { e.preventDefault(); onLink?.(url, m[6]); }); kids.push(a); }
      else if (m[8]) kids.push(h('i', { text: m[9] }));
      last = re.lastIndex;
    }
    if (last < s.length) kids.push(s.slice(last));
    return kids;
  };
  const fileName = (u) => String(u).split(/[\\/]/).pop() || 'link';
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let para = [], lists = [], quote = [];   // lists: the open list at each indent level, outermost first
  const flush = () => {
    if (para.length) { out.append(h('p', {}, inline(para.join(' ')))); para = []; }
    if (quote.length) { out.append(h('blockquote', {}, inline(quote.join(' ')))); quote = []; }
    lists = [];
  };
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l || '');
  const cellsOf = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]; let m;
    if (/^```/.test(ln)) { flush(); const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); out.append(h('pre', { text: buf.join('\n') })); continue; }
    if (!ln.trim()) { flush(); continue; }
    if ((m = /^(#{1,4})\s+(.*)$/.exec(ln))) { flush(); out.append(h('h' + m[1].length, {}, inline(m[2].replace(/\s+#+\s*$/, '')))); continue; }
    if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(ln)) { flush(); out.append(h('hr', {})); continue; }
    if (isRow(ln) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1] || '')) {
      flush();
      const head = cellsOf(ln); const align = cellsOf(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : 'left'));
      const rows = []; i += 2; while (i < lines.length && isRow(lines[i])) rows.push(cellsOf(lines[i++])); i--;
      const cell = (tag, c, k) => h(tag, { style: { textAlign: align[k] || 'left' } }, inline(c || ''));
      out.append(h('table', {}, h('thead', {}, h('tr', {}, head.map((c, k) => cell('th', c, k)))), h('tbody', {}, rows.map((r) => h('tr', {}, head.map((_, k) => cell('td', r[k], k)))))));
      continue;
    }
    if ((m = /^>\s?(.*)$/.exec(ln))) { if (para.length || lists.length) flush(); quote.push(m[1]); continue; }
    if ((m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(ln))) {
      const ordered = /\d/.test(m[2]), indent = m[1].replace(/\t/g, '    ').length;
      if (para.length || quote.length) flush();
      while (lists.length > 1 && indent < lists[lists.length - 1].indent) lists.pop();
      let top = lists[lists.length - 1];
      if (top && indent >= top.indent + 2 && top.el.lastChild) { top = { ordered, indent, el: h(ordered ? 'ol' : 'ul', {}) }; lists[lists.length - 1].el.lastChild.append(top.el); lists.push(top); }
      else if (!top || top.ordered !== ordered) { const el = h(ordered ? 'ol' : 'ul', {}); const parent = lists.length > 1 ? lists[lists.length - 2].el.lastChild : out; lists.pop(); top = { ordered, indent: top ? top.indent : indent, el }; parent.append(el); lists.push(top); }
      top.el.append(h('li', {}, inline(m[3]))); continue;
    }
    if (lists.length && /^\s{2,}\S/.test(ln) && lists[lists.length - 1].el.lastChild) { lists[lists.length - 1].el.lastChild.append(' ', ...inline(ln.trim())); continue; }
    if (quote.length || lists.length) flush();
    para.push(ln.trim());
  }
  flush();
  return out;
}

/** Split a README into { title, lead (blocks before the first ##), sections: [{ title, body }] }. */
function sectionsOf(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n'); const doc = { title: '', lead: [], sections: [] }; let cur = null, fence = false;
  for (const ln of lines) {
    if (/^```/.test(ln)) fence = !fence;
    let m;
    if (!fence && !doc.title && !cur && (m = /^#\s+(.*)$/.exec(ln))) { doc.title = m[1].trim(); continue; }
    if (!fence && (m = /^##\s+(.*)$/.exec(ln))) { cur = { title: m[1].trim(), body: [] }; doc.sections.push(cur); continue; }
    (cur ? cur.body : doc.lead).push(ln);
  }
  return doc;
}
const bulletsOf = (body) => body.map((l) => /^\s*[-*+]\s+(.*)$/.exec(l)).filter(Boolean).map((m) => m[1].trim());
const linksOf = (body) => body.map((l) => /\[([^\]]+)\]\(([^)\s]+)\)/.exec(l)).filter(Boolean).map((m) => ({ label: m[1], url: m[2] }));
const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, '') + (new URL(url).pathname.length > 1 ? new URL(url).pathname.replace(/\/$/, '') : ''); } catch { return url; } };

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings;
  const P = ctx.PROJECTS || [], C = ctx.CATEGORIES || [];
  const byId = ctx.byId || Object.fromEntries(P.map((p) => [p.id, p]));
  const lc = (s) => String(s || '').toLowerCase();
  const kindOf = (p) => os.works?.statusKind?.(p.status) || 'live';
  const KIND_LABEL = { live: 'live in production', oss: 'shipped open-source', internal: 'deployed internally', proto: 'prototypes and specs' };
  const inCat = (name) => P.filter((p) => p.category === name);
  const catOf = (key) => C.find((c) => c.name === key || c.slug === key || c.folder === key) || null;
  const generated = ctx.DB?.generated ? new Date(ctx.DB.generated + 'T12:00:00') : new Date();
  const stackCount = (() => { const m = new Map(); for (const p of P) for (const s of p.stack || []) m.set(s, (m.get(s) || 0) + 1); return m; })();
  const tile = (p, size = 32) => os.icons.project(p, size);

  function launch(args = {}) {
    const st = { key: null, hist: [], pos: -1, tree: S.get('project.tree', true) !== false, big: !!S.get('project.big', false), open: new Set(), treeFocus: false };
    let win = null;

    const tree = h('ul', { class: 'w95-tree pv-tree', tabindex: '0' });
    const treePane = h('div', { class: 'pv-treepane' }, tree);
    const splitter = h('div', { class: 'w95-splitter' });
    const doc = h('div', { class: 'pv-doc w95-selectable', tabindex: '0' });
    const T = {
      back: kit.tool('tb-back', 'Back', () => step(-1)), fwd: kit.tool('tb-fwd', 'Forward', () => step(1)),
      home: kit.tool('tb-home', 'All works', () => go('home')),
      prev: kit.tool('tb-back', 'Previous work', () => sibling(-1), { label: 'Previous', id: 'prev' }), next: kit.tool('tb-fwd', 'Next work', () => sibling(1), { label: 'Next', id: 'next' }),
      folder: kit.tool('folder-open', 'Show this work in its folder', () => showInFolder(), { label: 'Show in folder', id: 'folder' }),
      lucky: kit.tool('works', 'Open a work at random', () => lucky(), { label: 'Surprise me', id: 'lucky' }),
      tree: kit.tool('tb-tree', 'Contents pane', () => setTree(!st.tree)),
    };
    const content = h('div', { class: 'pv-root' },
      h('div', { class: 'w95-toolbar' }, T.back, T.fwd, T.home, kit.sep(), T.prev, T.next, kit.sep(), T.folder, T.lucky, h('span', { class: 'w95-grow' }), T.tree),
      h('div', { class: 'w95-hsplit pv-panes' }, treePane, splitter, doc));

    // ---- navigation -------------------------------------------------------------------------------------------------
    const current = () => (st.key?.startsWith('work:') ? byId[st.key.slice(5)] || null : null);
    function go(key, { push = true } = {}) {
      if (!key) key = 'home';
      if (key.startsWith('work:') && !byId[key.slice(5)]) key = 'home';
      if (push && key !== st.key) { st.hist.length = st.pos + 1; st.hist.push(key); if (st.hist.length > 60) st.hist.shift(); st.pos = st.hist.length - 1; }
      st.key = key;
      const p = current(); if (p) st.open.add('cat:' + p.category); if (key.startsWith('cat:')) st.open.add(key);
      render(); renderTree(); chrome();
      doc.scrollTop = 0;
      if (!st.treeFocus) doc.focus({ preventScroll: true });
    }
    function step(d) { const n = st.pos + d; if (n < 0 || n >= st.hist.length) { os.sound.play('ding'); return; } st.pos = n; go(st.hist[n], { push: false }); }
    function sibling(d) { const p = current(); const i = p ? P.indexOf(p) : (d > 0 ? -1 : 0); const q = P[(i + d + P.length) % P.length]; if (q) go('work:' + q.id); }
    function lucky() { const p = current(); let q = p; for (let i = 0; i < 8 && q === p; i++) q = P[Math.floor(Math.random() * P.length)]; if (q) go('work:' + q.id); }
    function showInFolder() {
      if (!os.apps.has('explorer')) return;
      const p = current(); const key = st.key || 'home';
      const path = p ? os.works?.dirOf(p) : key.startsWith('cat:') ? os.works?.catDirOf(key.slice(4)) : key.startsWith('file:') ? key.slice(5) : os.works?.root || 'C:\\Projects';
      os.launch('explorer', { path: path || 'C:\\Projects' });
    }
    function openLink(url, label) {
      if (/^https?:/i.test(url)) { if (os.apps.has('browser')) os.launch('browser', { url }); else { try { window.open(url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ } } return; }
      const q = os.findProject?.(url) || P.find((x) => x.name === label); if (q) { go('work:' + q.id); return; }
      try { const base = st.key?.startsWith('file:') ? fs.dirname(st.key.slice(5)) : 'C:\\Projects'; const p = fs.normalize(url, base); if (fs.exists(p)) { if (/\.md$/i.test(p)) show({ path: p }); else os.open(fs.real(p)); return; } } catch { /* not a path */ }
      os.sound.play('ding');
    }
    function show(a = {}) {
      if (a.id || (a.argv && a.argv.length && !a.path)) { const p = byId[a.id] || os.findProject?.(a.id || a.argv.join(' ')); if (p) { go('work:' + p.id); return; } go('home'); win.setStatus([`No work called "${a.id || a.argv.join(' ')}". Here are all ${P.length}.`]); return; }
      if (a.path) {
        let real = null; try { real = fs.exists(a.path) ? fs.real(a.path) : null; } catch { real = null; }
        if (real && fs.isDir(real)) { const en = fs.stat(real); if (en.meta?.projectId && byId[en.meta.projectId]) { go('work:' + en.meta.projectId); return; } if (en.meta?.category) { go('cat:' + en.meta.category); return; } go('home'); return; }
        if (real) { const en = fs.stat(real); const p = en.meta?.projectId ? byId[en.meta.projectId] : null; if (p && lc(real) === lc((os.works?.dirOf(p) || '') + '\\README.md')) { go('work:' + p.id); return; } go('file:' + real); return; }
        go('home'); win.setStatus([`Cannot find ${a.path}.`]); return;
      }
      if (a.category) { const c = catOf(a.category); go(c ? 'cat:' + c.name : 'home'); return; }
      if (a.stack) { go('stack:' + a.stack); return; }
      go('home');
    }

    // ---- building blocks ------------------------------------------------------------------------------------------------
    const lamp = (p, withText = true) => h('span', { class: `pv-status ${kindOf(p)}` }, h('i'), withText ? h('span', { text: p.status }) : null);
    const link = (text, onclick, tip) => { const a = h('a', { class: 'w95-link', href: '#', text, 'data-tip': tip || null }); a.addEventListener('click', (e) => { e.preventDefault(); os.sound.play('click'); onclick(); }); return a; };
    function workTile(p, note) {
      const b = h('button', { class: 'pv-tile', type: 'button', 'data-work': p.id, 'data-tip': p.desc },
        h('img', { class: 'pv-tile-logo', alt: '', draggable: 'false', src: tile(p, 32) }),
        h('span', { class: 'pv-tile-main' }, h('b', { text: p.name }), h('span', { class: 'pv-tile-sub', text: note || p.type }), h('span', { class: 'pv-tile-st' }, lamp(p, false), h('span', { text: p.status }))));
      b.addEventListener('click', () => { os.sound.play('click'); go('work:' + p.id); });
      return b;
    }
    const band = (color, ...kids) => h('header', { class: 'pv-hero', style: `--pv-accent:${/^#[0-9a-f]{3,8}$/i.test(color || '') ? color : '#3b7de0'}` }, kids);
    function receipt(p, items, title = 'RECEIPTS') {
      const d = generated; const date = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
      return h('aside', { class: 'pv-receipt' },
        h('div', { class: 'pv-rc-head', text: `*** ${title} ***` }),
        h('div', { class: 'pv-rc-row' }, h('span', { text: p ? p.id : 'CHADOWS 95' }), h('span', { text: date })),
        h('div', { class: 'pv-rc-rule' }),
        h('ol', { class: 'pv-rc-items' }, items.map((r) => h('li', { text: r }))),
        h('div', { class: 'pv-rc-rule' }),
        h('div', { class: 'pv-rc-row' }, h('span', { text: 'ITEMS' }), h('span', { text: String(items.length) })),
        h('div', { class: 'pv-rc-row' }, h('span', { text: 'EXAGGERATION' }), h('span', { text: '0.00' })),
        h('div', { class: 'pv-rc-row' }, h('span', { text: 'REFUNDS' }), h('span', { text: 'NONE' })),
        h('div', { class: 'pv-rc-foot', text: 'THANK YOU FOR CHECKING' }));
    }
    function chips(list) {
      return h('div', { class: 'pv-chips' }, list.map((s) => { const n = stackCount.get(s) || 0; const b = h('button', { class: 'pv-chip', type: 'button', 'data-tip': n > 1 ? `${n} works use ${s}. Click to list them.` : `Only this work uses ${s}.`, text: s }); b.addEventListener('click', () => { os.sound.play('click'); go('stack:' + s); }); return b; }));
    }
    function linkButtons(links) {
      return h('div', { class: 'pv-links' }, links.map((l) => {
        const b = h('button', { class: 'w95-btn pv-linkbtn', type: 'button', 'data-tip': `Open ${l.url} in Web Wanderer` }, os.icons.img(/github\.com/i.test(l.url) ? 'git' : 'browser', 16), h('span', {}, h('b', { text: l.label }), h('span', { text: hostOf(l.url) })));
        b.addEventListener('click', () => { os.sound.play('click'); openLink(l.url, l.label); });
        const out = h('a', { class: 'w95-link pv-newtab', href: l.url, target: '_blank', rel: 'noopener noreferrer', text: 'new tab', 'data-tip': 'Open the real site in a new browser tab' });
        return h('div', { class: 'pv-linkrow' }, b, out);
      }));
    }
    const section = (title, ...kids) => h('section', { class: 'pv-sec' }, h('h2', { text: title }), kids);

    // ---- pages ------------------------------------------------------------------------------------------------------------
    function pageWork(p) {
      const dir = os.works?.dirOf(p) || ''; let text = '';
      try { text = fs.read(dir + '\\README.md') || ''; } catch { text = ''; }
      if (!text) text = os.works?.readme?.(p) || `# ${p.name}\n\n${p.desc}\n`;
      const d = sectionsOf(text); const i = P.indexOf(p); const prev = P[(i - 1 + P.length) % P.length], next = P[(i + 1) % P.length];
      const main = h('div', { class: 'pv-main' }); let side = null;
      for (const s of d.sections) {
        const t = lc(s.title);
        if (t === 'receipts') { const items = bulletsOf(s.body); if (items.length) side = receipt(p, items); continue; }
        if (t === 'stack') { const items = bulletsOf(s.body); if (items.length) main.append(section('Stack', chips(items))); continue; }
        if (t === 'links') { const links = linksOf(s.body); main.append(section('Links', links.length ? linkButtons(links) : renderMarkdown(os, s.body.join('\n').replace(/\n---[\s\S]*$/, ''), openLink))); continue; }
        main.append(section(s.title, renderMarkdown(os, s.body.join('\n'), openLink)));
      }
      const cat = catOf(p.category); const sibs = inCat(p.category).filter((q) => q !== p);
      const start = sibs.length ? (inCat(p.category).indexOf(p)) % sibs.length : 0; const more = sibs.length <= 4 ? sibs : [0, 1, 2, 3].map((k) => sibs[(start + k) % sibs.length]);
      const navBtn = (q, dir) => { const b = h('button', { class: 'w95-btn pv-nav ' + (dir < 0 ? 'prev' : 'next'), type: 'button' }, h('img', { alt: '', draggable: 'false', src: tile(q, 16) }), h('span', {}, h('span', { text: dir < 0 ? 'Previous' : 'Next' }), h('b', { text: q.name }))); b.addEventListener('click', () => { os.sound.play('click'); go('work:' + q.id); }); return b; };
      return h('article', { class: 'pv-page pv-work', 'data-work': p.id },
        band(p.color,
          h('img', { class: 'pv-logo', alt: `${p.name} logo`, draggable: 'false', src: tile(p, 32) }),
          h('div', { class: 'pv-hero-main' },
            h('div', { class: 'pv-kicker' }, h('span', { text: p.id }), h('span', { text: '·' }), link(p.category, () => go('cat:' + p.category), `All ${cat?.count ?? inCat(p.category).length} works in this category`)),
            h('h1', { class: 'pv-title', text: d.title || p.name }),
            h('div', { class: 'pv-tagline', text: `${p.type} · ${p.origin}` }),
            h('div', { class: 'pv-hero-row' }, lamp(p)))),
        h('div', { class: 'pv-cols' }, main, side),
        h('footer', { class: 'pv-foot' }, navBtn(prev, -1), h('span', { class: 'pv-count', text: `${i + 1} of ${P.length}` }), navBtn(next, 1)),
        more.length ? h('section', { class: 'pv-sec pv-more' }, h('h2', {}, 'More in ', link(p.category, () => go('cat:' + p.category))), h('div', { class: 'pv-grid' }, more.map((q) => workTile(q)))) : null);
    }
    function pageHome() {
      const kinds = { live: 0, oss: 0, internal: 0, proto: 0 }; for (const p of P) kinds[kindOf(p)]++;
      const so = os.works?.standouts?.(6) || [];
      const catCard = (c) => { const works = inCat(c.name); const b = h('button', { class: 'pv-cat', type: 'button', style: `--pv-accent:${/^#[0-9a-f]{3,8}$/i.test(c.color || '') ? c.color : '#3b7de0'}`, 'data-cat': c.name },
        h('span', { class: 'pv-cat-top' }, h('b', { text: c.name }), h('span', { class: 'pv-cat-n', text: String(works.length) })),
        h('span', { class: 'pv-cat-tiles' }, works.slice(0, 9).map((p) => h('img', { alt: '', draggable: 'false', src: tile(p, 16), 'data-tip': p.name })), works.length > 9 ? h('span', { text: `+${works.length - 9}` }) : null));
        b.addEventListener('click', () => { os.sound.play('click'); go('cat:' + c.name); }); return b; };
      return h('article', { class: 'pv-page pv-home' },
        band('#1f4f8f', h('img', { class: 'pv-logo plain', alt: '', draggable: 'false', src: os.icons.url('works', 32) }),
          h('div', { class: 'pv-hero-main' }, h('div', { class: 'pv-kicker' }, h('span', { text: 'C:\\Projects' })), h('h1', { class: 'pv-title', text: "Chad's Works" }),
            h('div', { class: 'pv-tagline', text: `${P.length} works in ${C.length} categories. One folder each. No filler.` }),
            h('div', { class: 'pv-hero-row' }, Object.entries(kinds).filter(([, n]) => n).map(([k, n]) => h('span', { class: `pv-status ${k}` }, h('i'), h('span', { text: `${n} ${n === 1 && k === 'proto' ? 'prototype or spec' : KIND_LABEL[k]}` })))))),
        h('section', { class: 'pv-sec' }, h('h2', { text: 'Pick a shelf' }), h('div', { class: 'pv-catgrid' }, C.map(catCard))),
        so.length ? h('section', { class: 'pv-sec' }, h('h2', { text: 'Biggest numbers on file' }), h('div', { class: 'pv-grid' }, so.map(({ p, r }) => workTile(p, r)))) : null,
        h('section', { class: 'pv-sec pv-hint' }, h('p', {}, 'Lost? ', link('Surprise me', lucky), ' opens one at random. Previous and Next walk all ', String(P.length), ' in order. Every page has a ', h('b', { text: 'Show in folder' }), ' button, because every work is also a real folder on this PC.')));
    }
    function pageCategory(c) {
      const works = inCat(c.name); const kinds = { live: 0, oss: 0, internal: 0, proto: 0 }; for (const p of works) kinds[kindOf(p)]++;
      const top = [...new Map(works.flatMap((p) => p.stack || []).map((s) => [s, 0])).keys()].map((s) => [s, works.filter((p) => (p.stack || []).includes(s)).length]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]);
      return h('article', { class: 'pv-page pv-category', 'data-cat': c.name },
        band(c.color, h('img', { class: 'pv-logo plain', alt: '', draggable: 'false', src: os.icons.url('category', 32) }),
          h('div', { class: 'pv-hero-main' }, h('div', { class: 'pv-kicker' }, link("Chad's Works", () => go('home')), h('span', { text: '·' }), h('span', { text: 'Category' })), h('h1', { class: 'pv-title', text: c.name }),
            h('div', { class: 'pv-tagline', text: `${works.length} ${works.length === 1 ? 'work' : 'works'} filed here` }),
            h('div', { class: 'pv-hero-row' }, Object.entries(kinds).filter(([, n]) => n).map(([k, n]) => h('span', { class: `pv-status ${k}` }, h('i'), h('span', { text: `${n} ${n === 1 && k === 'proto' ? 'prototype or spec' : KIND_LABEL[k]}` })))))),
        top.length ? section('Mostly built with', chips(top)) : null,
        h('section', { class: 'pv-sec' }, h('h2', { text: 'The works' }), h('div', { class: 'pv-grid' }, works.map((p) => workTile(p)))));
    }
    function pageStack(name) {
      const works = P.filter((p) => (p.stack || []).some((s) => lc(s) === lc(name)));
      return h('article', { class: 'pv-page pv-stack' },
        band('#404040', h('img', { class: 'pv-logo plain', alt: '', draggable: 'false', src: os.icons.url('settings', 32) }),
          h('div', { class: 'pv-hero-main' }, h('div', { class: 'pv-kicker' }, link("Chad's Works", () => go('home')), h('span', { text: '·' }), h('span', { text: 'Stack' })), h('h1', { class: 'pv-title', text: name }),
            h('div', { class: 'pv-tagline', text: works.length ? `${works.length} ${works.length === 1 ? 'work uses' : 'works use'} it` : 'Nothing on file uses that. Yet.' }))),
        works.length ? h('section', { class: 'pv-sec' }, h('h2', { text: 'Built with it' }), h('div', { class: 'pv-grid' }, works.map((p) => workTile(p, p.category)))) : h('section', { class: 'pv-sec pv-hint' }, h('p', {}, 'Try ', link('the front page', () => go('home')), ' instead.')));
    }
    function pageFile(path) {
      let text = null, en = null; try { en = fs.stat(path); text = fs.read(path); } catch { text = null; }
      if (text == null || !en) return h('article', { class: 'pv-page' }, band('#804040', h('div', { class: 'pv-hero-main' }, h('h1', { class: 'pv-title', text: 'File not found' }), h('div', { class: 'pv-tagline', text: path }))), h('section', { class: 'pv-sec pv-hint' }, h('p', {}, 'It moved, or it never existed. ', link('All works', () => go('home')), ' definitely exist.')));
      const p = en.meta?.projectId ? byId[en.meta.projectId] : null;
      return h('article', { class: 'pv-page pv-file' },
        h('div', { class: 'pv-filebar' }, os.icons.img('file-text', 16), h('span', { text: en.path }), p ? link(`Open the work: ${p.name}`, () => go('work:' + p.id)) : null),
        renderMarkdown(os, text || '*This file is empty.*', openLink));
    }
    function render() {
      const key = st.key || 'home'; let page;
      if (key.startsWith('work:')) page = pageWork(byId[key.slice(5)]);
      else if (key.startsWith('cat:')) { const c = catOf(key.slice(4)); page = c ? pageCategory(c) : pageHome(); }
      else if (key.startsWith('stack:')) page = pageStack(key.slice(6));
      else if (key.startsWith('file:')) page = pageFile(key.slice(5));
      else page = pageHome();
      doc.textContent = ''; doc.append(page); doc.classList.toggle('big', st.big);
    }
    function chrome() {
      const p = current(); const key = st.key || 'home';
      T.back.disabled = st.pos <= 0; T.fwd.disabled = st.pos >= st.hist.length - 1; T.home.disabled = key === 'home';
      T.tree.classList.toggle('on', st.tree);
      const name = p ? p.name : key.startsWith('cat:') ? key.slice(4) : key.startsWith('stack:') ? `Built with ${key.slice(6)}` : key.startsWith('file:') ? fs.basename(key.slice(5)) : 'All works';
      win.setTitle(`${name} - Works Viewer`);
      win.setIcon(p ? tile(p, 16) : 'project');
      if (p) win.setStatus([`${p.id} · ${P.indexOf(p) + 1} of ${P.length}`, p.status, os.works?.dirOf(p) || p.category]);
      else if (key.startsWith('cat:')) win.setStatus([`${inCat(key.slice(4)).length} works`, '', os.works?.catDirOf(key.slice(4)) || '']);
      else if (key.startsWith('file:')) win.setStatus(['Markdown document', '', key.slice(5)]);
      else win.setStatus([`${P.length} works`, `${C.length} categories`, os.works?.root || 'C:\\Projects']);
    }

    // ---- tree ---------------------------------------------------------------------------------------------------------------
    function renderTree() {
      if (!st.tree) return;
      const keep = tree.scrollTop; tree.textContent = '';
      const row = (key, label, icon, twist, extra) => h('div', { class: 'w95-row' + (st.key === key ? ' sel' : ''), 'data-key': key, 'data-tip': extra || null },
        twist == null ? h('span', { class: 'ex-notwist' }) : h('span', { class: 'w95-twist' + (twist ? '' : ' closed') }), h('img', { alt: '', draggable: 'false', width: 16, height: 16, src: icon }), h('span', { text: label }));
      const kids = C.map((c) => {
        const key = 'cat:' + c.name, open = st.open.has(key);
        const li = h('li', {}, row(key, `${c.name} (${inCat(c.name).length})`, os.icons.url(open ? 'folder-open' : 'category', 16), open));
        if (open) li.append(h('ul', {}, inCat(c.name).map((p) => h('li', {}, row('work:' + p.id, p.name, tile(p, 16), null, `${p.type}\n${p.status}`)))));
        return li;
      });
      tree.append(h('li', {}, row('home', `Chad's Works (${P.length})`, os.icons.url('works', 16), true), h('ul', {}, kids)));
      tree.scrollTop = keep;
      const cur = tree.querySelector('.w95-row.sel'); if (cur) { const top = cur.offsetTop, bottom = top + cur.offsetHeight; if (top < tree.scrollTop) tree.scrollTop = Math.max(0, top - 30); else if (bottom > tree.scrollTop + tree.clientHeight) tree.scrollTop = bottom - tree.clientHeight + 30; }
    }
    tree.addEventListener('pointerdown', (e) => {
      const r = e.target.closest('.w95-row'); if (!r || e.button !== 0) return;
      st.treeFocus = true; const key = r.dataset.key; os.sound.play('click');
      if (e.target.closest('.w95-twist')) { if (key === 'home') return; if (st.open.has(key)) st.open.delete(key); else st.open.add(key); renderTree(); return; }
      if (key.startsWith('cat:') && st.key === key && st.open.has(key)) { st.open.delete(key); renderTree(); return; }
      go(key);
    });
    doc.addEventListener('pointerdown', () => { st.treeFocus = false; }, true);
    function treeKey(e) {
      const rows = [...tree.querySelectorAll('.w95-row')]; const i = rows.findIndex((r) => r.classList.contains('sel')); const key = rows[i]?.dataset.key;
      if (e.key === 'ArrowDown') { if (rows[i + 1]) go(rows[i + 1].dataset.key); return true; }
      if (e.key === 'ArrowUp') { if (rows[i - 1]) go(rows[i - 1].dataset.key); return true; }
      if (e.key === 'ArrowRight' && key?.startsWith('cat:')) { if (!st.open.has(key)) { st.open.add(key); renderTree(); } else if (rows[i + 1]) go(rows[i + 1].dataset.key); return true; }
      if (e.key === 'ArrowLeft') { if (key?.startsWith('cat:') && st.open.has(key)) { st.open.delete(key); renderTree(); } else if (key?.startsWith('work:')) go('cat:' + byId[key.slice(5)].category); else go('home'); return true; }
      return false;
    }
    function setTree(on) { st.tree = !!on; S.set('project.tree', st.tree); treePane.hidden = splitter.hidden = !st.tree; renderTree(); chrome(); }

    // ---- window -----------------------------------------------------------------------------------------------------------
    const menubar = [
      { label: '&File', items: () => { const p = current(); const dir = p ? os.works?.dirOf(p) : null; return [
        { label: '&Open Markdown File...', action: async () => { const f = await os.dialog.openFile({ title: 'Open', parent: win, dir: dir || 'C:\\Projects', filters: [{ name: 'Markdown', ext: ['md'] }, { name: 'All Files', ext: ['*'] }] }); if (f) show({ path: f }); } },
        { label: 'Show in &Folder', disabled: !os.apps.has('explorer'), action: showInFolder },
        { label: 'Open README in &Notepad', disabled: !(dir && os.apps.has('notepad')), action: () => os.launch('notepad', { path: dir + '\\README.md' }) },
        { label: 'P&roperties', disabled: !dir, action: () => kit.properties(dir, win)?.selectTab?.(1) }, { separator: true }, { label: '&Close', action: () => win.close() }]; } },
      { label: '&Go', items: () => [
        { label: '&Back', shortcut: 'Alt+Left', disabled: st.pos <= 0, action: () => step(-1) }, { label: '&Forward', shortcut: 'Alt+Right', disabled: st.pos >= st.hist.length - 1, action: () => step(1) }, { separator: true },
        { label: '&Previous Work', shortcut: 'Ctrl+Left', action: () => sibling(-1) }, { label: '&Next Work', shortcut: 'Ctrl+Right', action: () => sibling(1) }, { label: '&Surprise Me', shortcut: 'F9', action: lucky }, { separator: true },
        { label: '&All Works', shortcut: 'Alt+Home', action: () => go('home') },
        { label: '&Categories', items: () => C.map((c) => ({ label: `${c.name.replace(/&/g, '&&')} (${inCat(c.name).length})`, icon: 'category', action: () => go('cat:' + c.name) })) }] },
      { label: '&View', items: () => [{ label: '&Contents Pane', checked: st.tree, action: () => setTree(!st.tree) }, { label: '&Large Type', checked: st.big, action: () => { st.big = !st.big; S.set('project.big', st.big); doc.classList.toggle('big', st.big); } }] },
      { label: '&Help', items: () => [
        { label: '&How to read a work', action: () => os.dialog.alert({ title: 'Works Viewer Help', icon: 'info', parent: win, text: 'Each page is one work.\n\nThe lamp says whether it is live, open-source, internal or a prototype. The receipt on the right is the evidence. Stack chips list every other work built with the same thing. Link buttons open the real site in Web Wanderer.\n\nCtrl+Left and Ctrl+Right walk through all of them. F9 picks one for you.' }) },
        { label: '&Find a Work...', action: () => (os.apps.has('find') ? os.launch('find', { works: true }) : os.shell.findWorks()) }, { separator: true },
        { label: '&About Works Viewer', action: () => os.dialog.alert({ title: 'About Works Viewer', icon: 'project', parent: win, text: `Works Viewer\nChadows 95\n\n${P.length} works by Chad Keith, rendered from the README.md in each work's folder under C:\\Projects.\n\nNothing here is a mock-up of a portfolio. It is the portfolio.` }) }] },
    ];
    win = os.wm.create({ title: 'Works Viewer', icon: 'project', appId: 'project', className: 'pv-window', width: 700, height: 500, minWidth: 380, minHeight: 260, menubar, statusbar: ['', '', ''], content });
    treePane.hidden = splitter.hidden = !st.tree;
    win.show = show; win.go = go; Object.defineProperty(win, 'page', { get: () => st.key });
    win.on('key', (e) => {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key;
      if (e.altKey && k === 'ArrowLeft') { e.preventDefault(); step(-1); return; }
      if (e.altKey && k === 'ArrowRight') { e.preventDefault(); step(1); return; }
      if (e.altKey && k === 'Home') { e.preventDefault(); go('home'); return; }
      if (e.ctrlKey && k === 'ArrowLeft') { e.preventDefault(); sibling(-1); return; }
      if (e.ctrlKey && k === 'ArrowRight') { e.preventDefault(); sibling(1); return; }
      if (k === 'F9') { e.preventDefault(); lucky(); return; }
      if (k === 'Backspace') { e.preventDefault(); step(-1); return; }
      if (st.tree && st.treeFocus && treeKey(e)) { e.preventDefault(); return; }
      const page = Math.max(40, doc.clientHeight - 40);
      if (k === 'ArrowDown') { e.preventDefault(); doc.scrollTop += 40; } else if (k === 'ArrowUp') { e.preventDefault(); doc.scrollTop -= 40; }
      else if (k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); doc.scrollTop += page; } else if (k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); doc.scrollTop -= page; }
      else if (k === 'Home') { e.preventDefault(); doc.scrollTop = 0; } else if (k === 'End') { e.preventDefault(); doc.scrollTop = doc.scrollHeight; }
    });
    show(args);
    return win;
  }

  os.registerApp({
    id: 'project', name: 'Works Viewer', icon: 'project', exe: 'WORKS.EXE', startMenu: 'Programs', fileTypes: ['md'], single: true,
    onRelaunch: (args, win) => { if (args && (args.id || args.path || args.category || args.stack || (args.argv && args.argv.length))) win.show?.(args); },
    launch,
  });
}
