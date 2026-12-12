// Web Wanderer — the Chadows 95 web browser (original; no relation to any real one).
//
//   os.launch('browser', { url })        .url shortcuts and every link button in the Works Viewer end up here
//   os.launch('browser', { path })       a .url file (reads meta.href)
//
// What it shows:
//   about:home            Chad's 1996-style home page: under-construction sign (drawn in CSS), visitor counter and
//                         guestbook (both kept in localStorage through os.settings), links into every category
//   about:works[#slug]    directory listing of all works          about:work/<id>   a generated card for one work
//   about:search?<text>   works matching some words
//   real URLs             Chad's own hosts are tried in a sandboxed iframe, with a permanent strip offering the real
//                         site in a new tab (framing refusals cannot be detected across origins) and a card if the
//                         page is slow. Every other URL, github.com included, gets the generated card for the
//                         matching work with one button: "Open the real site in a new tab".
import { fileKit } from '../filedialogs.js';

const OWN_HOSTS = ['chchchadzilla.github.io', 'mynamesucks.com', 'conversatrait.com', 'sharksale.pro', 'app.sharksale.pro', 'fortuityco.com', 'antiqueasy.com'];
const HOME = 'about:home', SLOW_MS = 9000;
const SEED_GUESTS = [
  { name: 'Tuity (the pawn)', text: 'First! Nice page. I am in a film now, it is on the CD.' },
  { name: 'The desk gnome', text: 'I have watched him build all of these. He talks to the monitor. It is fine.' },
  { name: 'The cat', text: 'asdfjkl;;;;;;;;;; (walked on keyboard, stands by statement)' },
];

export default function install(os, ctx = {}) {
  const kit = fileKit(os, ctx);
  const h = os.h, fs = os.fs, S = os.settings, ui = os.ui;
  const P = ctx.PROJECTS || [], C = ctx.CATEGORIES || [];
  const byId = ctx.byId || Object.fromEntries(P.map((p) => [p.id, p]));
  const lc = (s) => String(s || '').toLowerCase();
  const inCat = (name) => P.filter((p) => p.category === name);
  const kindOf = (p) => os.works?.statusKind?.(p.status) || 'live';
  const generated = ctx.DB?.generated || '';
  const norm = (u) => lc(String(u || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[#?].*$/, '').replace(/\/+$/, ''));
  const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./i, '').toLowerCase(); } catch { return ''; } };
  const linked = P.filter((p) => (p.links || []).length);
  /** The work a URL belongs to: exact link first, then the longest link that is a prefix of it, then any work on the same host. */
  function workFor(url) {
    const n = norm(url); if (!n) return null; let best = null, len = -1;
    for (const p of linked) for (const l of p.links) { const m = norm(l.url); if (m === n) return { p, link: l }; if ((n.startsWith(m + '/') || m.startsWith(n + '/')) && m.length > len) { best = { p, link: l }; len = m.length; } }
    if (best) return best;
    const host = hostOf(/^https?:/i.test(url) ? url : 'https://' + url);
    if (host && host !== 'github.com') for (const p of linked) for (const l of p.links) if (hostOf(l.url) === host) return { p, link: l };
    return null;
  }
  let visitCounted = false;

  function launch(args = {}) {
    const st = { url: null, hist: [], pos: -1, busy: false, slowT: 0, frame: null };
    let win = null;
    const addr = h('input', { class: 'w95-input ww-addr', type: 'text', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Address' });
    const view = h('div', { class: 'ww-view' });
    const throb = h('div', { class: 'ww-throb', 'data-tip': 'Web Wanderer' }, os.icons.img('browser', 16));
    const T = {
      back: kit.tool('tb-back', 'Back', () => step(-1), { label: 'Back', id: 'back' }), fwd: kit.tool('tb-fwd', 'Forward', () => step(1), { label: 'Forward', id: 'fwd' }),
      stop: kit.tool('tb-stop', 'Stop', () => stopLoading(true)), refresh: kit.tool('tb-refresh', 'Refresh', () => go(st.url, { push: false })),
      home: kit.tool('tb-home', "Chad's home page", () => go(HOME), { label: 'Home', id: 'home' }),
      works: kit.tool('works', 'All works', () => go('about:works'), { label: 'Works', id: 'works' }),
    };
    const goBtn = ui.button('Go', () => submit(), { cls: 'small' });
    const content = h('div', { class: 'ww-root' },
      h('div', { class: 'w95-toolbar' }, T.back, T.fwd, kit.sep(), T.stop, T.refresh, T.home, kit.sep(), T.works, h('span', { class: 'w95-grow' }), throb),
      h('div', { class: 'ww-addrbar' }, h('span', { text: 'Address' }), addr, goBtn),
      view);

    // ---- helpers for internal pages -----------------------------------------------------------------------------------
    const a = (text, url, attrs = {}) => h('a', { href: '#', 'data-go': url, ...attrs }, text);
    const ext = (text, url, cls = '') => h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer', 'data-ext': url }, text);
    const lamp = (p) => h('span', { class: `pv-status ${kindOf(p)}` }, h('i'), h('span', { text: p.status }));
    const page = (cls, ...kids) => h('div', { class: `ww-doc ${cls}`, tabindex: '0' }, kids);
    function setBusy(on) { st.busy = on; throb.classList.toggle('busy', on); T.stop.disabled = !on; }
    function chrome(title, status) {
      win.setTitle(`${title} - Web Wanderer`);
      win.setStatus([status || 'Done', st.url && /^https?:/i.test(st.url) ? hostOf(st.url) : 'Chadows 95']);
      T.back.disabled = st.pos <= 0; T.fwd.disabled = st.pos >= st.hist.length - 1; T.home.disabled = false;
      if (document.activeElement !== addr) addr.value = st.url || '';
    }
    function stopLoading(byUser) {
      clearTimeout(st.slowT); st.slowT = 0;
      if (st.frame && byUser) { const url = st.url; mount(cardPage(url, 'You stopped it. Fair enough.')); chrome(hostOf(url), 'Stopped'); }
      setBusy(false);
    }
    function mount(el, frame = null) { if (st.frame && st.frame !== frame) { try { st.frame.src = 'about:blank'; } catch { /* gone */ } } st.frame = frame; view.textContent = ''; view.append(el); el.scrollTop = 0; }

    // ---- about:home ---------------------------------------------------------------------------------------------------
    function homePage() {
      let visits = Number(S.get('browser.visits', 2)) || 2;
      if (!visitCounted) { visitCounted = true; visits += 1; S.set('browser.visits', visits); }
      const digits = String(visits).padStart(6, '0').split('').map((d) => h('i', { text: d }));
      const so = (os.works?.standouts?.(3) || []);
      const book = h('div', { class: 'ww-book' });
      const drawBook = () => {
        book.textContent = '';
        const mine = (S.get('browser.guestbook', []) || []).slice(-30);
        for (const g of [...mine].reverse()) book.append(h('div', { class: 'ww-entry mine' }, h('b', { text: g.name }), h('span', { text: ` wrote on ${g.when}:` }), h('p', { text: g.text })));
        for (const g of SEED_GUESTS) book.append(h('div', { class: 'ww-entry' }, h('b', { text: g.name }), h('span', { text: ' wrote:' }), h('p', { text: g.text })));
      };
      drawBook();
      const gName = h('input', { class: 'w95-input', type: 'text', maxlength: '32', placeholder: 'Your name', spellcheck: 'false', autocomplete: 'off' });
      const gText = h('input', { class: 'w95-input', type: 'text', maxlength: '160', placeholder: 'Say something nice. Or true.', spellcheck: 'false', autocomplete: 'off' });
      const note = h('span', { class: 'ww-note' });
      const sign = () => {
        const name = gName.value.trim().slice(0, 32), text = gText.value.trim().slice(0, 160);
        if (!name || !text) { os.sound.play('ding'); note.textContent = 'Name and message, both. The guestbook has standards.'; return; }
        const d = new Date(); const list = [...(S.get('browser.guestbook', []) || []), { name, text, when: `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}` }].slice(-30);
        S.set('browser.guestbook', list); gName.value = ''; gText.value = ''; note.textContent = 'Signed. It stays on this computer; nothing was sent anywhere.'; os.sound.play('tada'); drawBook();
      };
      const signBtn = ui.button('Sign the guestbook', sign);
      for (const el of [gName, gText]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); sign(); } });
      const ring = (d) => { const p = P[Math.floor(Math.random() * P.length)]; return d === 0 ? `about:work/${p.id}` : `about:work/${P[(d > 0 ? 0 : P.length - 1)].id}`; };
      return page('ww-home',
        h('div', { class: 'ww-marquee' }, h('span', { text: `*** Welcome to my home page ***  ${P.length} works and counting  ***  Sign the guestbook  ***  Best viewed at 800x600  ***  This text scrolls because it can  ***` })),
        h('h1', { class: 'ww-h1' }, 'Chad Keith', h('small', { text: "'s Home Page" })),
        h('p', { class: 'ww-sub', text: 'I build software. A lot of it. It is all listed here, like it is 1996 and lists are exciting.' }),
        h('div', { class: 'ww-uc', role: 'img', 'aria-label': 'Under construction' },
          h('div', { class: 'ww-uc-sign' }, h('i', { class: 'ww-uc-man' }), h('i', { class: 'ww-uc-pile' })),
          h('div', { class: 'ww-uc-bar' }), h('div', { class: 'ww-uc-text' }, h('b', { text: 'UNDER CONSTRUCTION' }), h('span', { text: 'Permanently. That is not an apology.' }))),
        h('div', { class: 'ww-counter' }, 'You are visitor number ', h('span', { class: 'ww-odo' }, digits), h('small', { text: ' (two of those were me)' })),
        h('hr', { class: 'ww-rule' }),
        h('h2', { text: 'What is on this site' }),
        h('table', { class: 'ww-cats' }, h('tbody', {}, C.map((c) => h('tr', {}, h('td', {}, h('i', { class: 'ww-ball', style: `background:${/^#[0-9a-f]{3,8}$/i.test(c.color || '') ? c.color : '#3b7de0'}` })), h('td', {}, a(c.name, `about:works#${c.slug || c.name}`)), h('td', { text: `${inCat(c.name).length} ${inCat(c.name).length === 1 ? 'work' : 'works'}` }))))),
        h('p', {}, a(`>> The whole list, all ${P.length} <<`, 'about:works', { class: 'ww-big' })),
        so.length ? h('div', { class: 'ww-new' }, h('h2', {}, h('span', { class: 'ww-blink', text: 'NEW!' }), ' Numbers I am not shy about'),
          h('ul', {}, so.map(({ p, r }) => h('li', {}, a(p.name, `about:work/${p.id}`), ': ', r)))) : null,
        h('hr', { class: 'ww-rule' }),
        h('div', { class: 'ww-ring' }, h('b', { text: "Chad's Works Webring" }), h('span', { text: `${P.length} sites. One guy. Technically a ring.` }),
          h('div', {}, a('<< Previous', ring(-1)), ' | ', a('Random', 'about:random'), ' | ', a('Next >>', ring(1)))),
        h('hr', { class: 'ww-rule' }),
        h('h2', { text: 'Guestbook' }),
        h('div', { class: 'ww-sign' }, gName, gText, signBtn), note, book,
        h('hr', { class: 'ww-rule' }),
        h('p', { class: 'ww-foot' }, `Last updated ${generated || 'recently'}. Made by hand in Notepad. No frames, no cookies, one counter.`, h('br'), 'Best viewed with Web Wanderer. It is the only browser on this computer, so that worked out.'));
    }

    // ---- about:works --------------------------------------------------------------------------------------------------
    function worksPage() {
      const pad = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s).padEnd(n));
      const rows = [];
      for (const c of C) {
        const works = inCat(c.name);
        rows.push(h('div', { class: 'ww-dir', id: 'ww-cat-' + (c.slug || c.name), 'data-anchor': lc(c.slug || c.name) }, h('b', { text: `[DIR]  ${c.name}/` }), `   ${works.length} ${works.length === 1 ? 'entry' : 'entries'}`));
        for (const p of works) rows.push(h('div', { class: 'ww-row' }, `${p.id}  `, a(pad(p.name, 44).trimEnd(), `about:work/${p.id}`), ' '.repeat(Math.max(1, 45 - Math.min(44, p.name.length))), pad(p.type, 30), ' ', p.status));
        rows.push(h('div', { class: 'ww-row', text: ' ' }));
      }
      return page('ww-index',
        h('h1', { text: 'Index of /works' }),
        h('p', {}, a('[ Home ]', HOME), '   ', a('[ Random work ]', 'about:random'), `   ${P.length} works in ${C.length} directories. Click a name.`),
        h('hr', {}), h('pre', { class: 'ww-list' }, h('div', { class: 'ww-row ww-head', text: `${'ID'.padEnd(8)}${'NAME'.padEnd(45)}${'TYPE'.padEnd(31)}STATUS` }), rows), h('hr', {}),
        h('address', { text: `Chadows-HTTPD/0.95 Server at localhost Port 95${generated ? '  ·  listing generated ' + generated : ''}` }));
    }

    // ---- cards ----------------------------------------------------------------------------------------------------------
    function workCard(p, link, why) {
      const receipts = os.works?.receipts?.(p) || String(p.metrics || '').split(';').map((x) => x.trim()).filter(Boolean);
      const links = p.links || []; const main = link || links[0] || null; const others = links.filter((l) => l !== main);
      return h('div', { class: 'ww-card', 'data-work': p.id },
        h('div', { class: 'ww-card-head' }, h('img', { class: 'ww-card-logo', alt: '', draggable: 'false', src: os.icons.project(p, 32) }),
          h('div', {}, h('div', { class: 'ww-card-kicker', text: `${p.id} · ${p.category}` }), h('h1', { text: p.name }), h('div', { class: 'ww-card-sub', text: `${p.type} · ${p.origin}` }), lamp(p))),
        why ? h('p', { class: 'ww-card-why', text: why }) : null,
        h('p', { class: 'ww-card-desc', text: p.desc }),
        receipts.length ? h('ul', { class: 'ww-card-list' }, receipts.map((r) => h('li', { text: r }))) : null,
        h('div', { class: 'ww-card-stack' }, (p.stack || []).map((s) => h('span', { text: s }))),
        main ? h('div', { class: 'ww-card-go' }, ext('Open the real site in a new tab', main.url, 'w95-btn default ww-out'), previewBtn(main.url), h('code', { text: main.url })) : h('p', { class: 'ww-card-why', text: 'This one has no public address. It runs somewhere you cannot browse to, which is rather the point of it.' }),
        others.length ? h('p', { class: 'ww-card-more' }, 'Also: ', others.flatMap((l, i) => [i ? ', ' : '', a(`${l.label} (${hostOf(l.url)})`, l.url)])) : null,
        h('p', { class: 'ww-card-more' }, a('Read the full write-up in the Works Viewer', `works:${p.id}`), ' · ', a('Show its folder', `folder:${p.id}`), ' · ', a('All works', 'about:works')));
    }
    const isOwn = (url) => OWN_HOSTS.includes(hostOf(url));
    // Chad's own hosts can be previewed in a sandboxed frame, but only when the visitor asks: the card is always the first stop.
    const previewBtn = (url) => (isOwn(url) ? ui.button('Preview it in this window', () => preview(url), { cls: 'ww-preview', tip: 'Loads the live site in a sandboxed frame. Some sites sulk in there.' }) : null);
    function cardPage(url, why) {
      const hit = workFor(url);
      if (hit) return page('ww-cardpage', workCard(hit.p, hit.link, why || (hostOf(url) === 'github.com' ? 'github.com does not allow itself to be shown inside another page, so here is what is behind that link.' : isOwn(url) ? 'This one is Chad\'s own site. It opens properly in a new tab, or you can squint at it through this window.' : 'Web Wanderer only leaves the building in a new tab. Here is what is behind that link.')));
      const p = P[Math.floor(Math.random() * P.length)];
      return page('ww-cardpage', h('div', { class: 'ww-card' },
        h('div', { class: 'ww-card-head' }, os.icons.img('browser', 32), h('div', {}, h('div', { class: 'ww-card-kicker', text: 'OFF-SITE' }), h('h1', { text: hostOf(url) || url }), h('div', { class: 'ww-card-sub', text: 'Not one of Chad\'s, as far as this computer knows.' }))),
        h('p', { class: 'ww-card-why', text: why || 'Web Wanderer only shows pages that live on this PC or belong to Chad. The rest of the internet opens in your real browser.' }),
        h('div', { class: 'ww-card-go' }, ext('Open the real site in a new tab', url, 'w95-btn default ww-out'), previewBtn(url), h('code', { text: url })),
        p ? h('p', { class: 'ww-card-more' }, 'Or stay in: ', a(p.name, `about:work/${p.id}`), ' · ', a('all works', 'about:works'), ' · ', a('home', HOME)) : null));
    }
    function searchPage(q) {
      const words = lc(q).split(/\s+/).filter(Boolean);
      const scored = P.map((p) => { const name = lc(p.name), hay = lc([p.desc, p.metrics, (p.stack || []).join(' '), p.type, p.category, p.status].join(' ')); let s = 0; for (const w of words) { if (name.includes(w)) s += 5; else if (hay.includes(w)) s += 1; else { s = 0; break; } } return { p, s }; }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s);
      const top = scored[0]?.s || 1;
      return page('ww-search',
        h('h1', {}, 'WorkCrawler', h('small', { text: ' the search engine that only knows one guy' })),
        h('p', {}, `Your search for "${q}" matched ${scored.length} of ${P.length} works.   `, a('[ Home ]', HOME), '  ', a('[ All works ]', 'about:works')),
        h('hr', {}),
        scored.length ? h('ol', {}, scored.slice(0, 40).map(({ p, s }) => h('li', {}, a(p.name, `about:work/${p.id}`), h('small', { text: `  ${Math.round((s / top) * 100)}% · ${p.type} · ${p.status}` }), h('p', { text: p.desc }))))
          : h('p', {}, 'Nothing. Try a tool (python, react, discord), a kind of thing (bot, dashboard, skill) or just ', a('browse the list', 'about:works'), '.'));
    }
    function errorPage(url, text) {
      return page('ww-cardpage', h('div', { class: 'ww-card' }, h('div', { class: 'ww-card-head' }, os.icons.img('error', 32), h('div', {}, h('div', { class: 'ww-card-kicker', text: 'WEB WANDERER' }), h('h1', { text: 'Cannot open that' }), h('div', { class: 'ww-card-sub', text: url }))),
        h('p', { class: 'ww-card-why', text }), h('p', { class: 'ww-card-more' }, a('Home', HOME), ' · ', a('All works', 'about:works'))));
    }
    function preview(url) {
      const hit = workFor(url), host = hostOf(url), name = hit ? hit.p.name : host;
      os.sound.play('click');
      const strip = h('div', { class: 'ww-strip' }, hit ? h('img', { alt: '', src: os.icons.project(hit.p, 16) }) : os.icons.img('browser', 16),
        h('span', {}, h('b', { text: name }), ' live, in a frame. Blank or broken? The site may refuse to be framed.'),
        a('Back to the card', url), ext('Open the real site in a new tab', url, 'w95-btn small ww-out'));
      const frame = h('iframe', { class: 'ww-frame', title: host, sandbox: 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox', referrerpolicy: 'no-referrer', loading: 'eager' });
      frame.addEventListener('load', () => { if (st.frame !== frame || frame.getAttribute('src') === 'about:blank') return; clearTimeout(st.slowT); setBusy(false); chrome(name, 'Done'); });
      clearTimeout(st.slowT);
      st.slowT = setTimeout(() => { if (st.frame !== frame || !st.busy) return; setBusy(false); chrome(name, `${host} is still loading. The exits are in the strip above.`); }, SLOW_MS);
      mount(h('div', { class: 'ww-framewrap' }, strip, frame), frame);
      setBusy(true); chrome(name, `Contacting ${host}...`);
      frame.src = url;
    }

    /** Where a .url shortcut points: meta.href on the generated ones, the URL= line on one somebody typed in Notepad. */
    const hrefOf = (en) => {
      if (en?.meta?.href) return en.meta.href;
      try { const m = /^\s*URL\s*=\s*(\S+)/im.exec(fs.read(en.path)); return m && /^https?:\/\//i.test(m[1]) ? m[1] : null; } catch { return null; }
    };
    /** A .htm file from this PC: shown in a frame with scripts off and nowhere for its links to go. Write one in Notepad, save it as .htm, open it. */
    function localPage(en) {
      let html = ''; try { html = fs.read(en.path); } catch { html = ''; }
      // the sandbox is what keeps scripts from running; taking them out as well just keeps the console quiet about it
      html = html.replace(/<script\b[\s\S]*?(<\/script\s*>|$)/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/(href|src)\s*=\s*(["']?)\s*javascript:[^"'>\s]*/gi, '$1=$2#');
      const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] || '').trim() || en.name;
      const frame = h('iframe', { class: 'ww-frame ww-local', title, referrerpolicy: 'no-referrer' });
      frame.setAttribute('sandbox', '');
      frame.srcdoc = `<!doctype html><base target="_blank"><style>body{font:16px/1.35 "Times New Roman",Times,serif;margin:10px 12px;background:#fff;color:#000}</style>${html || '<p><i>This page is empty. Somebody saved it before writing it.</i></p>'}`;
      const strip = h('div', { class: 'ww-strip' }, os.icons.img('file-url', 16),
        h('span', {}, h('b', { text: en.name }), ' is a page on this PC. Scripts are switched off in here and its links stay put.'),
        os.apps.has('notepad') ? ui.button('Edit in Notepad', () => os.launch('notepad', { path: en.path }), { cls: 'small' }) : null);
      return { el: h('div', { class: 'ww-framewrap' }, strip, frame), frame, title };
    }

    // ---- navigation -----------------------------------------------------------------------------------------------------
    function resolve(raw) {
      let u = String(raw || '').trim(); if (!u) return HOME;
      if (/^about:/i.test(u)) return u;
      if (/^file:/i.test(u)) return 'file:' + u.slice(5).replace(/^\/+/, '').replace(/\//g, '\\');
      if (/^(works|folder):/i.test(u)) return u;
      if (/^[a-z]:\\/i.test(u) || /^\\/.test(u)) return 'file:' + u;
      if (/^https?:\/\//i.test(u)) return u;
      if (/^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(u)) return 'https://' + u;
      return 'about:search?' + u;
    }
    function go(raw, { push = true } = {}) {
      let url = resolve(raw);
      if (/^works:/i.test(url)) { os.openProject(url.slice(6)); return; }
      if (/^folder:/i.test(url)) { const d = os.works?.dirOf(url.slice(7)); if (d && os.apps.has('explorer')) os.launch('explorer', { path: d }); return; }
      let local = null;
      if (/^file:/i.test(url)) {
        const p = url.slice(5); let en = null; try { en = fs.stat(p); } catch { en = null; }
        if (en?.type === 'dir') { if (os.apps.has('explorer')) os.launch('explorer', { path: en.path }); return; }
        if (en && en.ext === 'url') { const href = hrefOf(en); if (href) { go(href, { push }); return; } url = 'about:error?' + en.path; }
        else if (en && (en.ext === 'htm' || en.ext === 'html')) { local = en; url = 'file:' + en.path; }
        else if (en) { os.open(en.path); return; }   // some other file: its own program gets it (never .url / .htm, so this cannot come back here)
        else url = 'about:error?' + p;
      }
      if (lc(url) === 'about:random') { const p = P[Math.floor(Math.random() * P.length)]; url = p ? `about:work/${p.id}` : HOME; }
      stopLoading(false);
      if (push && url !== st.url) { st.hist.length = st.pos + 1; st.hist.push(url); if (st.hist.length > 50) st.hist.shift(); st.pos = st.hist.length - 1; }
      st.url = url; addr.value = url;
      const low = lc(url);
      if (local) { const pg = localPage(local); mount(pg.el, pg.frame); chrome(pg.title, 'Local page'); }
      else if (low === HOME || low === 'about:') { mount(homePage()); chrome("Chad Keith's Home Page"); }
      else if (low.startsWith('about:works')) { const el = worksPage(); mount(el); chrome('Index of /works'); const anchor = lc(decodeURIComponent(url.split('#')[1] || '')); if (anchor) { const t = [...el.querySelectorAll('[data-anchor]')].find((x) => x.dataset.anchor === anchor); if (t) el.scrollTop = Math.max(0, t.offsetTop - 8); } }
      else if (low.startsWith('about:work/')) { const p = byId[url.slice(11).toUpperCase()] || os.findProject?.(url.slice(11)); if (p) { mount(page('ww-cardpage', workCard(p, null, null))); chrome(p.name); } else { mount(errorPage(url, `There is no work with that ID. There are ${P.length} with other IDs.`)); chrome('Not found', 'Not found'); } }
      else if (low.startsWith('about:search')) { const q = decodeURIComponent(url.slice(url.indexOf('?') + 1)); mount(searchPage(q)); chrome(`WorkCrawler: ${q}`); }
      else if (low === 'about:blank') { mount(page('ww-blank')); chrome('Blank page'); }
      else if (low.startsWith('about:')) { mount(errorPage(url, low.startsWith('about:error') ? 'That file is not there, or it is not something a browser opens. A shortcut needs a line that says URL=https://somewhere; open it in Notepad and have a look.' : 'Web Wanderer knows about:home, about:works, about:work/<id>, about:search?<words> and about:blank. That is the whole internet in here.')); chrome('Not found', 'Not found'); }
      else {
        const host = hostOf(url); const hit = workFor(url);
        mount(cardPage(url)); chrome(hit ? hit.p.name : host || url, hit ? 'Showing the card for this link' : 'Off-site');
      }
      view.firstChild?.focus?.({ preventScroll: true });
    }
    function step(d) { const n = st.pos + d; if (n < 0 || n >= st.hist.length) { os.sound.play('ding'); return; } st.pos = n; go(st.hist[n], { push: false }); }
    function submit() { os.sound.play('click'); go(addr.value); }
    addr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submit(); } else if (e.key === 'Escape') { addr.value = st.url || ''; view.firstChild?.focus?.(); } });
    addr.addEventListener('focus', () => addr.select());
    view.addEventListener('click', (e) => {
      const link = e.target.closest('a'); if (!link || !view.contains(link)) return;
      if (link.dataset.go) { e.preventDefault(); os.sound.play('click'); go(link.dataset.go); }
    });
    view.addEventListener('mouseover', (e) => { const link = e.target.closest?.('a'); if (!win || win.closed) return; if (link && view.contains(link)) win.setStatus([link.dataset.ext ? `${link.dataset.ext}  (opens in a new tab)` : link.dataset.go || '', st.url && /^https?:/i.test(st.url) ? hostOf(st.url) : 'Chadows 95']); });
    view.addEventListener('mouseout', (e) => { if (e.target.closest?.('a') && win && !win.closed) win.setStatus([st.busy ? 'Loading...' : 'Done', st.url && /^https?:/i.test(st.url) ? hostOf(st.url) : 'Chadows 95']); });

    const favorites = () => {
      const out = [{ label: "&Chad's Home Page", icon: 'browser', action: () => go(HOME) }, { label: '&Index of /works', icon: 'works', action: () => go('about:works') }, { separator: true }];
      for (const c of C) { const works = inCat(c.name).filter((p) => (p.links || []).length); if (!works.length) continue;
        out.push({ label: c.name.replace(/&/g, '&&'), icon: 'category', items: works.flatMap((p) => p.links.map((l) => ({ label: `${p.name.replace(/&/g, '&&')}${p.links.length > 1 ? ` (${l.label})` : ''}`, icon: os.icons.project(p, 16), action: () => go(l.url) }))) }); }
      return out;
    };
    const menubar = [
      { label: '&File', items: () => [
        { label: '&Open Location...', shortcut: 'Ctrl+L', action: () => { addr.focus(); addr.select(); } },
        { label: 'Open &File...', disabled: !os.dialog.openFile, action: async () => { const f = await os.dialog.openFile({ title: 'Open', parent: win, filters: [{ name: 'Web Pages and Shortcuts', ext: ['htm', 'html', 'url'] }, { name: 'All Files', ext: ['*'] }] }); if (f) go('file:' + f); } },
        { label: 'Open in a &New Tab (the real one)', disabled: !/^https?:/i.test(st.url || ''), action: () => { try { window.open(st.url, '_blank', 'noopener,noreferrer'); } catch { /* blocked */ } } },
        { label: 'New &Window', action: () => os.launch('browser', { url: st.url }) }, { separator: true }, { label: '&Close', action: () => win.close() }] },
      { label: '&Go', items: () => [
        { label: '&Back', shortcut: 'Alt+Left', disabled: st.pos <= 0, action: () => step(-1) }, { label: '&Forward', shortcut: 'Alt+Right', disabled: st.pos >= st.hist.length - 1, action: () => step(1) },
        { label: '&Home', shortcut: 'Alt+Home', action: () => go(HOME) }, { label: '&Refresh', shortcut: 'F5', action: () => go(st.url, { push: false }) }, { separator: true },
        { label: '&All Works', action: () => go('about:works') }, { label: 'A &Random Work', action: () => go('about:random') }] },
      { label: 'F&avorites', items: favorites },
      { label: '&Help', items: () => [
        { label: '&Why did that open a card?', action: () => os.dialog.alert({ title: 'Web Wanderer Help', icon: 'info', parent: win, text: `Web Wanderer shows three kinds of thing.\n\n1. Pages that live on this PC: Chad's home page, the index of works, a card for each work.\n2. Chad's own sites, loaded for real inside the window.\n3. Everything else (github.com included): a card for the work behind the link, with a button that opens the real site in a new tab of your actual browser.\n\nFavorites lists every work that has somewhere to go: ${linked.length} of ${P.length}.` }) },
        { separator: true },
        { label: '&About Web Wanderer', action: () => os.dialog.alert({ title: 'About Web Wanderer', icon: 'browser', parent: win, text: `Web Wanderer 1.0\nChadows 95\n\nA browser with a very small internet: ${P.length} works, one home page, one guestbook.\n\nNo history is kept. The visitor counter and the guestbook are stored on this computer only.` }) }] },
    ];
    win = os.wm.create({ title: 'Web Wanderer', icon: 'browser', appId: 'browser', className: 'ww-window', width: 660, height: 480, minWidth: 360, minHeight: 260, menubar, statusbar: ['', ''], content });
    win.go = go; Object.defineProperty(win, 'url', { get: () => st.url });
    win.on('key', (e) => {
      const t = e.target; const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); return; }
      if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); step(1); return; }
      if (e.altKey && e.key === 'Home') { e.preventDefault(); go(HOME); return; }
      if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); addr.focus(); addr.select(); return; }
      if (e.key === 'F5') { e.preventDefault(); go(st.url, { push: false }); return; }
      if (e.key === 'Escape' && st.busy) { e.preventDefault(); stopLoading(true); return; }
      if (typing) return;
      if (e.key === 'Backspace') { e.preventDefault(); step(-1); return; }
      const doc = view.querySelector('.ww-doc'); if (!doc) return; const pg = Math.max(40, doc.clientHeight - 40);
      if (e.key === 'ArrowDown') { e.preventDefault(); doc.scrollTop += 40; } else if (e.key === 'ArrowUp') { e.preventDefault(); doc.scrollTop -= 40; }
      else if (e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); doc.scrollTop += pg; } else if (e.key === 'PageUp') { e.preventDefault(); doc.scrollTop -= pg; }
      else if (e.key === 'Home') { e.preventDefault(); doc.scrollTop = 0; } else if (e.key === 'End') { e.preventDefault(); doc.scrollTop = doc.scrollHeight; }
    });
    win.on('close', () => { clearTimeout(st.slowT); if (st.frame) { try { st.frame.src = 'about:blank'; } catch { /* gone */ } st.frame = null; } });

    let first = args.url || null;
    if (!first && args.path) { try { const en = fs.stat(args.path); first = en?.meta?.href || (en ? 'file:' + en.path : null); } catch { first = null; } }
    if (!first && args.argv && args.argv.length) first = args.argv.join(' ');
    setBusy(false);
    go(first || HOME);
    if (!st.url) go(HOME);   // the first address turned out to be another program's file
    return win;
  }

  os.registerApp({ id: 'browser', name: 'Web Wanderer', icon: 'browser', exe: 'WANDERER.EXE', startMenu: 'Programs', fileTypes: ['url', 'htm', 'html'], desktop: { label: 'Web Wanderer', icon: 'browser', order: 60 }, launch });
}
