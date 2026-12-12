// Welcome to Chadows 95 — shown on the first boot (and every boot until the box is unticked).
// Every "Did you know…" is computed from ctx.PROJECTS / ctx.CATEGORIES, and every tip has a button that opens the
// work (or the list of works) it is talking about.
//
//   os.launch('welcome')          settings: welcome.showOnStartup (bool), welcome.tip (index of the next tip)
import { summarize } from './about.js';

export function buildTips(os, ctx) {
  const P = ctx.PROJECTS || [], C = ctx.CATEGORIES || []; const sum = summarize(ctx);
  const find = (q) => () => os.shell.findWorks(q);
  const facts = [];
  if (C.length) {
    const big = [...C].sort((a, b) => b.count - a.count)[0], small = [...C].sort((a, b) => a.count - b.count)[0];
    facts.push({ text: `This PC holds ${sum.total} works in ${C.length} categories. The biggest, "${big.name}", has ${big.count} of them.`, label: `Show All ${big.count}`, action: find(big.name) });
    facts.push({ text: `The smallest category is "${small.name}" with ${small.count} work${small.count === 1 ? '' : 's'}. Small, but they pull their weight.`, label: 'Show Them', action: find(small.name) });
  }
  if (sum.live) facts.push({ text: `${sum.live} of the ${sum.total} works are live or in production right now. Not "coming soon". Now.`, label: 'Show What\'s Live', action: find('Live') });
  if (sum.oss) facts.push({ text: `${sum.oss} works shipped as open source. You can read every line and judge accordingly.`, label: 'Show Open Source', action: find('Open-Source') });
  if (sum.stack[0]) facts.push({ text: `The most-used tool on this machine is ${sum.stack[0][0]}, which shows up in ${sum.stack[0][1]} works.`, label: `Show ${sum.stack[0][0]} Works`, action: find(sum.stack[0][0]) });
  if (sum.stack[1]) facts.push({ text: `Runner-up: ${sum.stack[1][0]}, in ${sum.stack[1][1]} works. ${sum.stack.length} different tools appear across the whole list.`, label: `Show ${sum.stack[1][0]} Works`, action: find(sum.stack[1][0]) });
  if (sum.linked) facts.push({ text: `${sum.linked} works have a link you can follow out to the real thing. Start > Documents keeps a few handy.`, label: 'Find a Work...', action: find('') });

  const works = P.filter((p) => p.metrics).concat(P.filter((p) => !p.metrics)).map((p) => ({
    title: p.name, text: p.desc, receipt: p.metrics || '', meta: [p.type, p.status].filter(Boolean).join(' · '), project: p,
    label: 'Open This Work', action: () => os.openProject(p.id),
  }));
  // one house fact for every five works, so the tour keeps changing register
  const out = []; let f = 0;
  works.forEach((w, i) => { if (i % 5 === 0 && f < facts.length) out.push(facts[f++]); out.push(w); });
  while (f < facts.length) out.push(facts[f++]);
  return out;
}

export default function install(os, ctx) {
  const h = os.h, ui = os.ui, S = os.settings;

  function launch() {
    const tips = buildTips(os, ctx); let win = null;
    let idx = tips.length ? Math.abs(Number(S.get('welcome.tip')) || 0) % tips.length : 0;
    const title = h('h3'), body = h('p'), receipt = h('p', { class: 'wl-receipt' }), meta = h('p', { class: 'wl-meta' });
    const tile = h('img', { class: 'wl-tile', alt: '', draggable: 'false', width: 32, height: 32 });
    const openBtn = ui.button('Open This Work', () => { const t = tips[idx]; if (t?.action) { os.sound.play('open'); t.action(); } }, { def: true });
    const paint = () => {
      const t = tips[idx] || { text: 'Drive C: is empty, which is not supposed to be possible.', label: 'Find a Work...', action: () => os.shell.findWorks() };
      title.textContent = t.title ? `Did you know… ${t.title}` : 'Did you know…';
      body.textContent = t.text; receipt.textContent = t.receipt ? `Receipts: ${t.receipt}` : ''; receipt.hidden = !t.receipt; meta.textContent = t.meta || ''; meta.hidden = !t.meta;
      tile.src = t.project ? os.icons.project(t.project, 32) : os.icons.url('tip', 32);
      openBtn.textContent = t.label || 'Open This Work';
      counter.textContent = tips.length ? `Tip ${idx + 1} of ${tips.length}` : '';
    };
    const counter = h('span', { class: 'wl-count' });
    const next = (d = 1) => { if (!tips.length) return; idx = (idx + d + tips.length) % tips.length; S.set('welcome.tip', idx + 1); paint(); os.sound.play('click'); };
    S.set('welcome.tip', idx + 1); // the next boot starts on a fresh one
    const show = ui.check('Show this Welcome Screen next time you start Chadows', !!S.get('welcome.showOnStartup'), (b) => S.set('welcome.showOnStartup', b));
    const content = h('div', { class: 'wl-root' },
      h('div', { class: 'wl-head' }, 'Welcome to ', h('b', { text: 'Chadows' }), h('i', { text: '95' })),
      h('div', { class: 'wl-main' },
        h('div', { class: 'wl-tip' }, tile, h('div', { class: 'wl-text w95-selectable' }, title, body, receipt, meta)),
        h('div', { class: 'wl-buttons' },
          openBtn, ui.button('Next Tip', () => next(1)),
          ui.button('Find a Work...', () => os.shell.findWorks()),
          os.apps.has('explorer') && os.fs.isDir('C:\\Projects') ? ui.button('Browse Projects', () => os.open('C:\\Projects')) : null,
          os.apps.has('about') ? ui.button('About Chad', () => os.launch('about', { tab: 'chad' })) : null,
          h('div', { class: 'w95-grow' }), h('hr', { class: 'w95-hr', style: { width: '100%' } }),
          ui.button('Close', () => win.close()))),
      h('div', { class: 'w95-field-row', style: { justifyContent: 'space-between' } }, show, counter));
    win = os.wm.create({
      title: 'Welcome', icon: null, appId: 'welcome', className: 'wl-window', resizable: false, minimizable: false, maximizable: false, taskbar: false, escClose: true, center: true,
      width: 486, height: 'auto', content,
    });
    win.on('key', (e) => { if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N') { e.preventDefault(); next(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); next(-1); } });
    paint();
    return win;
  }

  os.registerApp({ id: 'welcome', name: 'Welcome', menuLabel: 'Welcome to Chadows', icon: 'tip', exe: 'WELCOME.EXE', startMenu: 'Programs/Accessories', single: true, launch });
}
